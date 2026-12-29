// One action of the panel: a request comes to stdin, the answer goes to stdout.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as act from '../actions.mjs';
import { sync, titleOf } from '../apply.mjs';
import { ALL, title } from '../clients.mjs';
import * as cfg from '../config.mjs';
import { look as askAgents } from '../commands/targets.mjs';
import { PAST } from '../inspect.mjs';
import { checkAgents, leave, nearby, refreshOwnSkill } from '../device.mjs';
import { fail } from '../errors.mjs';
import { files, onPath, real, temporaryDir } from '../files.mjs';
import { flowFile, flowOf, problemText } from '../flow.mjs';
import { drawFlow } from '../flow-picture.mjs';
import { readers as groups } from '../folders.mjs';
import { decide, exclusive, record, undo } from '../journal.mjs';
import { count, L, lang, setLang } from '../lang.mjs';
import * as repo from '../library-git.mjs';
import { ruleText } from '../pack-build.mjs';
import { unshown } from '../pack-files.mjs';
import { isPack, nameIn, PACK, packItem, parse, targetId, validate } from '../packs.mjs';
import { markAll, plan, print } from '../plan.mjs';
import * as pub from '../publish.mjs';
import { look as lookBeforeSave, save, sendPack } from '../save.mjs';
import { json } from '../safe.mjs';
import { accept as acceptFindings, scan } from '../scan.mjs';
import { search } from '../search.mjs';
import { pastStand } from '../stand.mjs';
import { read } from '../skill-file.mjs';
import { clashes, has, ownDir, sourceDir } from '../store.mjs';
import * as updates from '../updates.mjs';
import * as used from '../usage.mjs';
import { openOutside } from './server.mjs';
import { aboutClash, state } from './state.mjs';

const by = 'panel';
const skillsText = n => count(n, ['skill', 'skills'], ['скилл', 'скилла', 'скиллов']);
const quoted = ids => ids.map(id => `«${titleOf(id)}»`).join(', ');
const target = id => (id === 'global' || (typeof id === 'string' && Object.hasOwn(cfg.config.projects, id)) ? id : fail(`? ${id}`));
const pack = id => (typeof id === 'string' && Object.hasOwn(cfg.config.packs, id) ? id : fail(`? ${id}`));
const skill = id => (has(parse(id).ref) ? id : fail(L(`No skill ${id} in the library`, `Скилла ${id} нет в библиотеке`)));
const packName = id => L(`Pack «${id}»`, `Пак «${id}»`);
const names = ids => (ids.length === 1 ? ids[0] : skillsText(ids.length));
const itemName = item => (isPack(item) ? packName(item.slice(PACK.length)) : item.replace(/^-/, ''));

// The decision is written at once; folders of projects wait for sync.
// What has to happen outside the library comes back as a function and runs after the writing.
function write(about, mutate) {
  return exclusive(() => {
    const { result } = decide({ by, ...about }, mutate);
    (typeof result === 'function' ? result : result?.after)?.();
    cfg.saveDevice();
    return result;
  });
}
// The answer about one skill is carried out at once, in every place it concerns.
const carry = (name, only) => sync(undefined, { apply: true, by, quiet: true, concerns: (t, n) => n === name && (!only || t.id === only) });
// The plan of a pack as plain data, with what was found in words. git is for the sending only.
const planOf = ({ git, ...job }) => ({ ...job, readers: pub.visibilityOf(job), signed: pub.signedFor(job), findings: job.findings.map(f => ({ ...f, title: ruleText(f.rule) })) });
const outcome = p => ({ ...p, job: p.job && planOf(p.job) });
const publishedPack = id => (cfg.config.packs[pack(id)].publish ? id : fail(L(`The pack ${id} is not published`, `Пак ${id} не опубликован`)));
const openOf = key => clashes().filter(c => c.key === key).map(aboutClash)[0] ?? null;

const ACTIONS = {
  state,
  // Reads the logs that changed; state shows what was found.
  async usage() {
    const { saved } = await used.scan();
    if (!saved) fail(L(`The count was not saved: no access to ${cfg.short(cfg.CACHE_DIR)}`, `Подсчёт не сохранился: нет доступа к ${cfg.short(cfg.CACHE_DIR)}`));
  },
  skill({ id }) {
    const dir = ownDir(skill(id));
    return { id, text: read(dir).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, ''), files: files(dir), path: cfg.short(dir) };
  },
  // How the skills of a pack work together: a picture for every route, '' – for all of them together.
  flow({ id }) {
    const flow = flowOf(pack(id));
    const draw = route => Object.fromEntries(['light', 'dark'].map(theme => [theme, drawFlow(flow, { lang: lang(), theme, route: route || null })]));
    return {
      order: flow.order,
      file: cfg.short(flowFile(id)),
      problems: flow.problems.map(problemText),
      unseen: flow.order && !flow.problems.length ? unshown(id) : null,
      routes: flow.routes.map(r => ({ id: r.id, name: r.name[lang()] })),
      pictures: flow.problems.length ? null : Object.fromEntries(['', ...flow.routes.map(r => r.id)].map(route => [route, draw(route)])),
    };
  },
  // What a place has changed in a skill, compared with the library.
  diff({ target: id, name }) {
    const row = plan(target(id))[0].rows.find(r => r.name === name);
    const key = row?.skill?.ref ?? (has(name) ? name : null);
    const mine = row?.mine ?? (row ? act.local(id, name) : fail(`? ${name}`));
    return { patch: updates.patch(key && has(key) ? sourceDir(key) : temporaryDir('skl-'), mine) };
  },
  async agents({ only }) {
    const { places, rows } = await askAgents(only);
    return { places: places.map(p => ({ id: p.id, expected: p.skills.length })), rows };
  },

  // --- What stands where
  toggle({ target: id, item, on }) {
    const to = target(id);
    write({ what: itemName(item), detail: on ? L(`to ${quoted([to])}`, `в ${quoted([to])}`) : L(`from ${quoted([to])}`, `убран из ${quoted([to])}`) }, () => (on ? act.addItem(to, act.entry(item)) : act.dropItem(to, item)));
  },
  place({ ids, targets }) {
    write({ what: names(ids), detail: L(`to ${quoted(targets)}`, `в ${quoted(targets)}`) }, () => targets.forEach(t => ids.forEach(id => act.addItem(target(t), skill(id)))));
  },
  dropAll({ id }) {
    write({ what: id, detail: L('taken away everywhere', 'убран отовсюду') }, () => act.where(skill(id)).forEach(t => act.dropItem(t, id)));
  },
  mode({ ids, byName }) {
    write({ what: names(ids), detail: byName ? L('only you start it', 'запускаешь только ты') : L('the agent and you start it', 'запускает агент и ты') }, () => ids.forEach(id => act.setMode(skill(id), byName)));
  },
  // Empty: every agent gets the skill
  only({ id, readers = [] }) {
    const titles = groups().filter(g => readers.includes(g.id)).flatMap(g => g.agents).map(title).join(', ');
    write({ what: skill(id), detail: titles ? L(`for ${titles}`, `для ${titles}`) : L('for all agents', 'для всех агентов') }, () => act.setOnly(id, readers));
  },

  // --- A place has changed a skill: all, here, library, or a key when two versions compete
  // from: the folder of the right text, when agents have different ones.
  settle({ target: id, name, keep, from }) {
    return exclusive(() => {
      try {
        write({ what: name, detail: L(`settled in ${quoted([id])}`, `выбор в ${quoted([id])}`), undo: false }, () => act.settle(target(id), name, keep, from));
      } catch (e) {
        // The same lines were changed on both sides: both texts wait in a folder.
        const open = e.reason === 'clash' && clashes().filter(c => nameIn(c.key) === name).at(-1);
        if (!open) throw e;
        return { clash: aboutClash(open) };
      }
      return { left: carry(name, ['all', 'mine'].includes(keep) ? null : id).data.decisions };
    });
  },
  resolve({ key }) {
    return exclusive(() => {
      const open = clashes().find(c => c.key === key) ?? fail(`? ${key}`);
      write({ what: key, detail: L('merged by hand', 'слит вручную') }, () => act.resolve(open));
      return { left: carry(nameIn(key)).data.decisions };
    });
  },
  variant({ id, target: to }) {
    return { id: write({ what: skill(id), detail: L(`a version for ${quoted([to])}`, `версия для ${quoted([to])}`) }, () => act.variant(id, target(to))) };
  },
  set({ target: id, option, value }) {
    write({ what: titleOf(target(id)), detail: `${option}: ${value}`, undo: id !== 'global' }, () => act.setOption(id, option, value));
  },

  // --- Packs
  packSave({ id, name, when, skills, targets = [] }) {
    if (id)
      write({ what: packName(pack(id)), detail: name === id ? L('described', 'описание') : `→ ${name}` }, () => {
        if (name !== id) act.packRename(id, name);
        act.packEdit(name, { when });
      });
    else
      write({ what: packName(name), detail: L('created', 'создан') }, () => {
        act.newPack(name, { when, skills });
        targets.forEach(t => act.addItem(target(t), packItem(name)));
      });
    return { id: name };
  },
  packSkills({ id, add = [], drop = [] }) {
    pack(id);
    write({ what: names([...add, ...drop]), detail: add.length ? L(`to the pack «${id}»`, `в пак «${id}»`) : L(`from the pack «${id}»`, `убран из пака «${id}»`) }, () => {
      if (add.length) act.packAdd(id, add);
      if (drop.length) act.packDrop(id, drop);
    });
  },
  packDelete({ id, unpack }) {
    write({ what: packName(pack(id)), detail: L('deleted', 'удалён') }, () => act.packDelete(id, unpack));
  },

  // --- A pack for everybody
  // to: owner/repo for the first time, later the pack knows its address. hidden: the program creates the repository closed.
  packPlan: ({ id, to, hidden }) => planOf(pub.publication(pack(id), { to, hidden })),
  // print: the plan the person has seen; when it is another one by now, nothing goes and the new plan comes back.
  // accept: the keys of the findings the person lets out.
  packSend({ id, to, hidden, print, accept }) {
    if (typeof print !== 'string') fail(L('Look at the plan first', 'Сначала посмотри план'));
    return planOf(pub.publication(pack(id), { by, to, hidden, seen: print, consent: Array.isArray(accept) ? accept : [], apply: true }));
  },
  // What the public copy lacks goes by the consent given with the publication. Whatever stops it comes back.
  packUpdate: ({ id }) => outcome(sendPack(publishedPack(id))),
  packOff: ({ id }) => void pub.unmark(publishedPack(id), { by }),

  // --- Skills
  rename({ from, to }) {
    const { mentions, along, copied } = write({ what: skill(from), detail: `→ ${to}` }, () => act.rename(from, to));
    const { label } = parse(from);
    return { id: label ? `${to}@${label}` : to, mentions, along, copied };
  },
  // A skill past the library: it comes in, goes away or stays as it is.
  adopt({ target: id = 'global', name, from }) {
    const lines = act.outward(act.local(target(id), name, from));
    const { key } = write({ what: name, detail: L('to the library', 'в библиотеку'), undo: false }, () => act.adopt(id, name, from));
    carry(name, id);
    return { id: key, outward: lines };
  },
  away({ target: id = 'global', name }) {
    const row = plan(target(id))[0].rows.find(r => r.name === name && PAST.includes(r.code)) ?? fail(`? ${name}`);
    exclusive(() => {
      act.toTrash(id, name, act.pastCopies(id, row));
      record({ by, what: name, detail: L(`from ${quoted([id])}, past the library`, `из ${quoted([id])}, мимо библиотеки`), undo: false });
    });
  },
  keep({ names: list }) {
    const there = plan('global')[0].rows.filter(r => r.found).map(r => r.name);
    exclusive(() => cfg.saveDevice({ kept: [...new Set([...(cfg.device.kept ?? []), ...list.filter(n => there.includes(n))])].sort() }));
  },
  // A skill found on the disk: its folder stays as it was
  take({ path: at }) {
    const { from, name } = act.outside(at);
    write({ what: name, detail: L('to the library', 'в библиотеку') }, () => void act.takeFolder(from, name));
    return { id: name };
  },
  async search({ folder }) {
    const { copies, ...found } = await search(folder?.trim() || cfg.USER);
    return found;
  },
  remove({ id }) {
    write({ what: skill(id), detail: L('to the trash', 'в корзину'), undo: false }, () => act.removeSkill(id));
  },
  restore({ id }) {
    const entry = write({ what: L('Trash', 'Корзина'), detail: L('restored', 'возвращено'), undo: false }, () => act.restoreSkill(id));
    return { name: entry.name, to: entry.to ? cfg.short(entry.to) : null };
  },
  accept({ id }) {
    const dir = ownDir(skill(id));
    write({ what: L('Check', 'Проверка'), detail: L(`${id} accepted`, `${id} принято`) }, () => acceptFindings(id, scan(id, dir)));
  },

  // --- News from authors and from common skills
  updates({ source, back }) {
    const { list, failed } = updates.look(source, back);
    return { updates: Object.keys(list), failed };
  },
  // take: addresses of the new skills the person has chosen in somebody's pack.
  update({ source, take = [] }) {
    const { ids, clash, packs } = write({ what: L('Update', 'Обновление'), detail: source }, () => updates.accept(source, take.length ? take : false));
    return { accepted: ids, clash: clash.map(c => openOf(c.key)).filter(Boolean), pack: packs[0] ?? null };
  },
  skip: ({ source }) => void write({ what: source, detail: L('version skipped', 'версия пропущена') }, () => void updates.skip(source)),

  // --- Sync: only the rows the person saw, and only while the files are the same
  sync({ rows }) {
    return exclusive(() => {
      refreshOwnSkill();
      const chosen = new Map(rows.map(r => [`${r.target}\0${r.name}`, r.fp]));
      const seen = new Map();
      const taken = new Set();
      for (const p of plan())
        for (const r of p.todo) {
          seen.set(`${p.target.id}\0${r.name}`, print(p, r));
          if (r.todo === 'take' && chosen.has(`${p.target.id}\0${r.name}`)) taken.add(r.name);
        }
      const stale = [...chosen].filter(([key, fp]) => seen.get(key) !== fp).map(([key]) => key.split('\0').at(1));
      if (stale.length) return { stale };
      const upper = new Set(rows.filter(r => r.target === 'global').map(r => r.name));
      // An edit that goes to the library goes to the other places with the skill in the same step.
      const concerns = (t, name) => chosen.has(`${t.id}\0${name}`) || taken.has(name);
      const answer = sync(undefined, { apply: true, by, concerns });
      // A copy in a project goes together with the arrival of its global twin.
      const wanted = (t, name) => [...t.want.values()].some(s => s.name === name);
      const twins = upper.size ? sync(undefined, { apply: true, by, quiet: true, concerns: (t, name) => t.id !== 'global' && upper.has(name) && !wanted(t, name) && t.above.has(name) }) : null;
      plan().filter(p => p.exists).forEach(markAll);
      return { done: answer.data.changes + (twins?.data.changes ?? 0), projects: [...new Set(rows.map(r => r.target))].filter(id => id !== 'global') };
    });
  },

  // --- Projects and agents
  near: () => ({ folders: nearby().map(at => ({ path: at, short: cfg.short(at) })) }),
  projectAdd({ path: at, packs = [] }) {
    const folder = at.trim().replace(/^~(?=\/)/, cfg.USER);
    if (!path.isAbsolute(folder)) fail(L('Name the full path to the folder', 'Укажи полный путь к папке'));
    if (targetId(folder)) fail(L('This project is already here', 'Этот проект уже есть'));
    const id = write({ what: path.basename(folder), detail: L('new project', 'новый проект') }, () => {
      const name = act.newProject(folder);
      packs.forEach(p => act.addItem(name, packItem(pack(p))));
      return name;
    });
    return { id };
  },
  projectForget: ({ id }) => void write({ what: titleOf(target(id)), detail: L('left the library', 'снят с управления') }, () => act.forgetProject(id)),
  agent({ id, on }) {
    if (!ALL.includes(id) && !cfg.config.folders?.[id]) checkAgents([id]);
    const next = on ? [...new Set([...cfg.AGENTS, id])] : cfg.AGENTS.filter(a => a !== id);
    if (!next.length) fail(L('At least one agent must stay', 'Хотя бы один агент должен остаться'));
    cfg.saveDevice({ agents: next });
    record({ by, what: id, detail: on ? L('connected', 'подключён') : L('disconnected', 'отключён'), undo: false });
  },

  // --- This computer
  // remains: published packs, whose sent text a step back does not take away.
  undo({ id }) {
    return exclusive(() => ({ remains: pub.remains(undo(id, by)) }));
  },
  settings({ lang, window }) {
    if (lang) setLang(lang);
    cfg.saveDevice({ ...(lang && { lang }), ...(window && { window: [200000, 1000000].includes(window) ? window : undefined }) });
  },
  // Published packs go after the library. What happened to each comes back: one that was stopped is not an error of the saving.
  savePlan() {
    const { packs, ...git } = lookBeforeSave();
    return { ...git, packs: packs.map(outcome) };
  },
  // accept: the keys of the files with keys that the person has ticked.
  save({ message, accept = [] }) {
    const { packs, ...git } = save(message, accept);
    return { ...git, packs: packs.map(outcome) };
  },
  pull: () => void repo.pull(),
  leave: () => ({ links: leave().length }),
  // Opens only folders the program already knows.
  open({ skill: key, clash, target: id }) {
    const dir = key ? ownDir(skill(key)) : clash ? clashes().find(c => c.key === clash)?.dir : id === 'library' ? cfg.LIB : id === 'global' ? path.join(cfg.USER, '.agents', 'skills') : cfg.rootOf(target(id));
    if (!dir || !real(dir)) fail(L('The folder is not on this computer', 'Папки нет на этом компьютере'));
    const editor = (key || clash) && ['code', 'cursor', 'zed', 'windsurf'].find(onPath);
    const windows = process.platform === 'win32';
    if (editor) spawn(editor, [windows ? `"${real(dir)}"` : real(dir)], { stdio: 'ignore', detached: true, shell: windows }).unref();
    else openOutside(real(dir));
  },
};

export function run(action, data) {
  if (!Object.hasOwn(ACTIONS, action)) fail(`? ${action}`);
  cfg.open();
  validate();
  return ACTIONS[action](data);
}
// Whoever asks gets the refusal as an answer, in the person's words.
export async function answer(work) {
  let result;
  try {
    result = (await work()) ?? {};
  } catch (e) {
    result = { error: String(e.stderr || e.message).trim(), reason: e.reason, lang: cfg.languageHere() };
  }
  process.stdout.write(json(result));
}

// The tab in Herdr takes the actions from here and has a way in of its own: src/herdr/ask.mjs.
if (real(process.argv[1] ?? '') === fileURLToPath(import.meta.url))
  await answer(() => {
    pastStand();
    const { action, ...data } = JSON.parse(fs.readFileSync(0, 'utf8'));
    return run(action, data);
  });
