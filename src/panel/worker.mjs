// One action of the panel: a request comes to stdin, the answer goes to stdout.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as act from '../actions.mjs';
import { movedSince, sync, titleOf, wants } from '../apply.mjs';
import * as catalog from '../catalog.mjs';
import { ALL } from '../clients.mjs';
import * as cfg from '../config.mjs';
import { look as askAgents } from '../commands/targets.mjs';
import { checkAgents, leave, nearby, refreshOwnSkill } from '../device.mjs';
import { fail } from '../errors.mjs';
import { files, onPath, real } from '../files.mjs';
import * as install from '../install.mjs';
import { decide, exclusive, record, undo } from '../journal.mjs';
import { count, L, setLang } from '../lang.mjs';
import * as locals from '../locals.mjs';
import { search } from '../search.mjs';
import { filesMode } from '../commands/found.mjs';
import { lastOpened } from '../last-opened.mjs';
import * as repo from '../library-git.mjs';
import { isRef, parse, targetId, validate } from '../packs.mjs';
import { plan, print } from '../plan.mjs';
import { accept as acceptFindings, scan } from '../scan.mjs';
import { read } from '../skill-file.mjs';
import { msg } from '../texts.mjs';
import * as updates from '../updates.mjs';
import { openOutside } from './server.mjs';
import { folderOfSkill, state } from './state.mjs';

const by = 'panel';
const skillsText = n => count(n, ['skill', 'skills'], ['скилл', 'скилла', 'скиллов']);
const quoted = ids => ids.map(id => `«${titleOf(id)}»`).join(', ');
const target = id => (id === 'global' || cfg.config.projects[id] ? id : fail(`? ${id}`));
const pack = id => (cfg.config.packs[id] ? id : fail(`? ${id}`));
// "project:skill" is a skill that lives in a project.
const isHome = id => /^[^/@:]+:[^/@:]+$/.test(id);
const home = id => (isHome(id) ? locals.find(id) : null);
const names = ids => (ids.length === 1 ? (isHome(ids[0]) ? ids[0].split(':')[1] : parse(ids[0]).name) : skillsText(ids.length));

// The decision is written at once; folders wait for sync.
function write(about, mutate, agree) {
  return exclusive(() => {
    const had = act.strangers();
    const { result } = decide({ by, ...about }, () => {
      const value = mutate();
      act.checkNew(had, agree);
      return value;
    });
    if (cfg.device.projects || cfg.device.kept) cfg.saveDevice();
    return result ?? {};
  });
}

const ACTIONS = {
  state,
  opened: () => ({ dates: lastOpened() }),
  skill({ id }) {
    const dir = folderOfSkill(id) ?? fail(L('This skill is not on this computer', 'Этого скилла нет на компьютере'));
    return { id, text: read(dir).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, ''), files: files(dir), path: cfg.short(dir) };
  },
  async agents({ only }) {
    const { places, rows } = await askAgents(only);
    return { places: places.map(p => ({ id: p.id, expected: p.skills.length })), rows };
  },

  // --- Rows
  toggle({ target: id, item, on }) {
    const to = target(id);
    const name = cfg.config.packs[item] ? L(`Pack «${cfg.config.packs[item].title ?? item}»`, `Пак «${cfg.config.packs[item].title ?? item}»`) : isRef(item.replace(/^-/, '')) ? parse(item.replace(/^-/, '')).name : item.replace(/^-/, '');
    write({ what: name, detail: on ? L(`to ${quoted([to])}`, `в ${quoted([to])}`) : L(`from ${quoted([to])}`, `убран из ${quoted([to])}`) }, () => (on ? act.addItem(to, item) : act.dropItem(to, item)));
  },
  place({ ids, targets }) {
    write({ what: names(ids), detail: L(`to ${quoted(targets)}`, `в ${quoted(targets)}`) }, () => targets.forEach(t => ids.forEach(id => act.addItem(target(t), id))));
  },
  dropAll({ id }) {
    write({ what: parse(id).name, detail: L('taken away everywhere', 'убран отовсюду') }, () => act.where(id).forEach(t => act.dropItem(t, id)));
  },
  mode({ ids, byName }) {
    write({ what: names(ids), detail: byName ? L('by name only', 'только по имени') : L('the agent chooses it', 'агент выбирает сам') }, () => ids.forEach(id => (home(id) ? locals.setMode(home(id), byName) : act.setMode(act.skillRef(id), byName))));
  },
  settle({ target: id, name, keep }) {
    write({ what: name, detail: L(`settled in ${quoted([id])}`, `выбор в ${quoted([id])}`), undo: false }, () => act.settle(target(id), name, keep));
    const answer = sync(id, { apply: true, by, concerns: (_, n) => n === name, quiet: true });
    return { left: answer.data.decisions };
  },

  // --- Packs
  packSave({ id, title, when, skills, targets = [] }) {
    if (id) return write({ what: L(`Pack «${title}»`, `Пак «${title}»`), detail: L('described', 'описание') }, () => act.packEdit(pack(id), { title, when }));
    const latin = title.toLowerCase().replace(/[а-яё]/g, c => 'a b v g d e zh z i y k l m n o p r s t u f h c ch sh sch _ y _ e yu ya'.split(' ')['абвгдежзийклмнопрстуфхцчшщъыьэюя'.indexOf(c === 'ё' ? 'е' : c)]).replace(/_/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pack';
    let name = latin;
    for (let i = 2; cfg.config.packs[name]; i++) name = `${latin}-${i}`;
    write({ what: L(`Pack «${title}»`, `Пак «${title}»`), detail: L('created', 'создан') }, () => {
      act.newPack(name, { title, when, skills });
      targets.forEach(t => act.addItem(target(t), name));
    });
    return { id: name };
  },
  packSkills({ id, add = [], drop = [] }) {
    const title = cfg.config.packs[pack(id)].title ?? id;
    write({ what: names([...add, ...drop]), detail: add.length ? L(`to the pack «${title}»`, `в пак «${title}»`) : L(`from the pack «${title}»`, `убран из пака «${title}»`) }, () => {
      if (add.length) act.packAdd(id, add);
      if (drop.length) act.packDrop(id, drop);
    });
  },
  packDelete({ id, unpack }) {
    const title = cfg.config.packs[pack(id)].title ?? id;
    write({ what: L(`Pack «${title}»`, `Пак «${title}»`), detail: L('deleted', 'удалён') }, () => act.packDelete(id, unpack));
  },

  // --- Skills
  create({ name, when }) {
    write({ what: name, detail: L('new skill', 'новый скилл'), undo: false }, () => void act.newSkill(name, when));
    return { id: `own/${name}` };
  },
  adopt({ target: id, name }) {
    const lines = act.outward(act.local(target(id), name));
    write({ what: name, detail: L(`from ${quoted([id])} to the library`, `из ${quoted([id])} в библиотеку`), undo: false }, () => void act.adopt(id, name));
    return { id: `own/${name}`, outward: lines };
  },
  rename({ from, to }) {
    const it = home(from);
    if (it) {
      if (!act.goodName(to)) fail(`${to}: ${msg.badName()}`);
      const mentions = write({ what: it.name, detail: `→ ${to}`, undo: false }, () => locals.rename(it, to));
      return { id: locals.refOf({ ...it, name: to }), mentions };
    }
    const mentions = write({ what: from, detail: `→ ${to}`, undo: false }, () => act.rename(from, to));
    return { id: `own/${to}`, mentions };
  },
  // Skills that live in a project
  keep({ target: id, names: list }) {
    write({ what: names(list.map(n => `own/${n}`)), detail: L(`stay in ${quoted([id])}`, `остаются в ${quoted([id])}`), undo: id !== 'global' }, () => locals.keep(target(id), list.filter(n => locals.foundIn(id).includes(n))));
  },
  move({ id, to }) {
    const it = home(id) ?? fail(`? ${id}`);
    write({ what: it.name, detail: L(`from ${quoted([it.id])} to ${quoted([to])}`, `из ${quoted([it.id])} в ${quoted([to])}`), undo: false }, () => locals.moveTo(it, target(to)));
    return { id: locals.refOf({ id: to, name: it.name }) };
  },
  files({ target: id, copies }) {
    write({ what: titleOf(target(id)), detail: copies ? L('files in every agent folder', 'файлы в папке каждого агента') : L('links to .agents/skills', 'ссылки на .agents/skills') }, () => filesMode(id, copies));
  },
  // A skill found on the disk: its folder stays as it was
  take({ path: at }) {
    const { from, name } = act.outside(at);
    write({ what: name, detail: L('to the library', 'в библиотеку'), undo: false }, () => void act.takeFolder(from, name));
    return { id: `own/${name}` };
  },
  search: ({ folder }) => search(folder?.trim() || cfg.USER),
  remove({ id }) {
    const it = home(id);
    if (it) return write({ what: it.name, detail: it.lost ? L('forgotten', 'забыт') : L(`from ${quoted([it.id])} to the trash`, `из ${quoted([it.id])} в корзину`), undo: false }, () => locals.remove(it));
    const ref = act.skillRef(id);
    write({ what: parse(ref).name, detail: L('to the trash', 'в корзину'), undo: false, gone: [ref] }, () => void act.removeSkill(ref));
  },
  restore({ id }) {
    let entry;
    write({ what: L('Trash', 'Корзина'), detail: L('restored', 'возвращено'), undo: false }, () => void (entry = act.restoreSkill(id)));
    return { name: entry.name, to: entry.to ? cfg.short(entry.to) : null };
  },
  accept({ id }) {
    const dir = folderOfSkill(id);
    write({ what: L('Check', 'Проверка'), detail: L(`${id} accepted`, `${id} принято`) }, () => acceptFindings(id, scan(id, dir)));
  },

  // --- From outside
  find: async ({ words }) => ({ skills: await catalog.find(words) }),
  look({ address, only }) {
    const { source, folder, commit, skills, broken = [] } = install.look(address, only);
    return { source: source ?? null, folder: folder ?? null, commit: commit?.slice(0, 7), broken, skills: skills.map(({ dir, ...s }) => s) };
  },
  install({ picks, targets = [], packs = [], now, agree }) {
    // picks: [{ address, names }], several repositories may come from one search.
    const found = picks.map(p => install.look(p.address, p.names));
    const total = found.reduce((n, f) => n + f.skills.length, 0);
    const before = wants();
    const from = found.map(f => f.source ?? path.basename(f.folder)).join(', ');
    const refs = write({ what: L(`Installed: ${skillsText(total)}`, `Установка: ${skillsText(total)}`), detail: from }, () =>
      found.flatMap(f => install.take(f, { targets: targets.map(target), packs: packs.map(pack), agree })), agree);
    const answer = now && (targets.length || packs.length) ? sync(undefined, { apply: true, by, concerns: movedSince(before), quiet: true }) : null;
    return { refs, placed: answer?.data.changes ?? 0, decisions: answer?.data.decisions ?? 0 };
  },

  // --- Versions
  updates({ source, back }) {
    const { list, failed } = updates.look(source, back);
    return { updates: Object.keys(list), failed };
  },
  update: ({ source }) => write({ what: L('Update', 'Обновление'), detail: source }, () => ({ accepted: updates.accept(source) })),
  skip: ({ source }) => write({ what: source, detail: L('version skipped', 'версия пропущена') }, () => updates.skip(source)),

  // --- Sync: only the rows the person saw, and only while the files are the same
  sync({ rows }) {
    return exclusive(() => {
      refreshOwnSkill();
      const chosen = new Map(rows.map(r => [`${r.target}\0${r.name}`, r.fp]));
      const seen = new Map();
      for (const p of plan()) for (const r of p.todo) seen.set(`${p.target.id}\0${r.name}`, print(p, r));
      const stale = [...chosen].filter(([key, fp]) => seen.get(key) !== fp).map(([key]) => key.split('\0').at(1));
      if (stale.length) return { stale };
      const upper = new Set(rows.filter(r => r.target === 'global').map(r => r.name));
      const concerns = (t, name) => chosen.has(`${t.id}\0${name}`);
      const answer = sync(undefined, { apply: true, by, concerns });
      // A copy in a project goes together with the arrival of its global twin.
      const twins = upper.size ? sync(undefined, { apply: true, by, quiet: true, concerns: (t, name) => t.id !== 'global' && upper.has(name) && !t.want.has(name) && t.above.has(name) }) : null;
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
      packs.forEach(p => act.addItem(name, pack(p)));
      return name;
    });
    return { id };
  },
  projectForget: ({ id }) => write({ what: titleOf(target(id)), detail: L('left the library', 'снят с управления') }, () => act.forgetProject(id)),
  agent({ id, on }) {
    if (!ALL.includes(id) && !cfg.config.folders?.[id]) checkAgents([id]);
    const next = on ? [...new Set([...cfg.AGENTS, id])] : cfg.AGENTS.filter(a => a !== id);
    if (!next.length) fail(L('At least one agent must stay', 'Хотя бы один агент должен остаться'));
    cfg.saveDevice({ agents: next });
    record({ by, what: id, detail: on ? L('connected', 'подключён') : L('disconnected', 'отключён'), undo: false });
  },

  // --- This computer
  undo({ id }) {
    exclusive(() => undo(id, by));
  },
  settings({ lang, window }) {
    if (lang) setLang(lang);
    cfg.saveDevice({ ...(lang && { lang }), ...(window && { window: [200000, 1000000].includes(window) ? window : undefined }) });
  },
  save: ({ message }) => void repo.save(message || 'Update the skill library'),
  pull: () => void repo.pull(),
  leave: () => ({ links: leave().length }),
  // Opens only folders the program already knows.
  open({ skill, target: id }) {
    const dir = skill ? folderOfSkill(skill) : id === 'library' ? cfg.LIB : id === 'global' ? path.join(cfg.USER, '.agents', 'skills') : cfg.rootOf(target(id));
    if (!dir || !real(dir)) fail(L('The folder is not on this computer', 'Папки нет на этом компьютере'));
    const editor = skill && ['code', 'cursor', 'zed', 'windsurf'].find(onPath);
    const windows = process.platform === 'win32';
    if (editor) spawn(editor, [windows ? `"${real(dir)}"` : real(dir)], { stdio: 'ignore', detached: true, shell: windows }).unref();
    else openOutside(real(dir));
  },
};

try {
  const { action, ...data } = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (!Object.hasOwn(ACTIONS, action)) fail(`? ${action}`);
  cfg.open(process.env.SKL_LIBRARY);
  validate();
  process.stdout.write(JSON.stringify((await ACTIONS[action](data)) ?? {}));
} catch (e) {
  process.stdout.write(JSON.stringify({ error: String(e.stderr || e.message).trim(), reason: e.reason }));
}
