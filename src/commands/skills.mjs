// find, get, new, adopt, rename, remove, restore, mode, only, check: the skills of the library.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as act from '../actions.mjs';
import { titleOf } from '../apply.mjs';
import { sourceAt } from '../authors.mjs';
import * as catalog from '../catalog.mjs';
import { title } from '../clients.mjs';
import { config, lock, saveLock, short } from '../config.mjs';
import { checkAgents } from '../device.mjs';
import { fail } from '../errors.mjs';
import { hash, stat } from '../files.mjs';
import { aftermath } from '../flow.mjs';
import { ownFolder, readers, SHARED } from '../folders.mjs';
import * as install from '../install.mjs';
import { decide, exclusive } from '../journal.mjs';
import { count, L } from '../lang.mjs';
import { address, isAddress, nameIn, parse, targetId } from '../packs.mjs';
import { sayFindings, sayRepository, table } from '../print.mjs';
import * as scan from '../scan.mjs';
import { withNotices } from '../sources.mjs';
import { visible } from '../safe.mjs';
import { hiddenIn, ownDir, publicKey } from '../store.mjs';
import { msg } from '../texts.mjs';
import * as trash from '../trash.mjs';
import { change, sayHidden } from './targets.mjs';

const skillsText = n => count(n, ['skill', 'skills'], ['скилл', 'скилла', 'скиллов']);
const again = () => L('Repeat with --apply', 'Повтори с --apply');
const preview = (data, text) => ({ data, say: () => console.log(`${text}\n${again()}`) });

export async function find(words) {
  if (!words.length) fail(L('What to find: skl find <words>', 'Что искать: skl find <слова>'));
  const list = await catalog.find(words.join(' '));
  return {
    data: list,
    say() {
      table(list.map(s => [s.ref, L(`${s.installs} installs`, `${s.installs} установок`)]), '');
      console.log(list.length ? `\n${L('Read before installing: skl get <skill>', 'Прочитать до установки: skl get <скилл>')}` : L('Nothing found', 'Ничего не нашлось'));
    },
  };
}

// Downloads skills to read them before installing and records the version of the source.
export function get(refs, on) {
  if (!refs.length) fail(msg.nameSkills());
  return exclusive(() => {
    const found = refs.map(ref => install.look(ref));
    // This folder stays: it is read after the command.
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'skl-read-'));
    for (const f of found) {
      if (f.source) lock.sources[f.source] ??= f.commit;
      for (const s of f.skills) fs.cpSync(s.dir, path.join(out, s.name), { recursive: true });
      if (on.accept) acceptAll(f.skills);
    }
    saveLock();
    const skills = found.flatMap(f => f.skills.map(s => ({ ...s, source: f.source, commit: f.commit })));
    return {
      data: { folder: out, skills: skills.map(({ dir, ...s }) => s), packs: found.filter(f => f.pack).map(({ source, commit, pack }) => ({ source, commit, ...pack })) },
      say() {
        for (const f of found) {
          sayRepository(f);
          if (f.pack) console.log(`  ${L('Install the whole pack', 'Поставить пак целиком')}: skl add <${L('target', 'цель')}> ${f.source}`);
        }
        console.log(`\n${L('Read before installing', 'Прочитай до установки')}: ${out}`);
        console.log(L('The check looks only for known tricks and does not make a skill safe', 'Проверка ищет только известные приёмы и не делает скилл безопасным'));
      },
    };
  });
}
const acceptAll = skills => skills.forEach(s => scan.accept(s.ref, s.findings));

// The new skill is a folder of the library. --in puts it on the list of a project at once.
export function create([name], on) {
  if (!name || !on.when) fail(L('Name the skill and say when to take it: skl new <name> --when "…"', 'Назови скилл и скажи, когда его брать: skl new <имя> --when "…"'));
  const known = on.in && targetId(on.in);
  if (on.in && !known && !stat(on.in)?.isDirectory()) fail(L(`No project ${on.in}. Name it or the path to its folder`, `Нет проекта ${on.in}. Назови его или путь к его папке`));
  const place = known ? titleOf(known) : on.in && path.basename(path.resolve(on.in));
  if (!on.apply) return preview({ name, ...(place && { project: known ?? place }) }, L(`skills/${name}/SKILL.md will be created in the library${place ? ` and listed for ${place}` : ''}`, `Появится skills/${name}/SKILL.md в библиотеке${place ? `, скилл запишется в «${place}»` : ''}`));
  let id;
  const answer = change({ on, what: name, detail: place ? L(`new skill for ${place}`, `новый скилл для ${place}`) : L('new skill', 'новый скилл'), goal: () => id }, () => {
    id = on.in && (known ?? act.newProject(on.in));
    return { at: act.newSkill(name, on.when, id) };
  });
  const { at } = answer.result;
  return {
    ...answer,
    data: { name, project: id ?? null, path: at, ...answer.data },
    say: () => console.log(`${short(at)}/SKILL.md\n${id ? L(`Write the skill there, then: skl sync ${id} --apply`, `Напиши скилл там, затем: skl sync ${id} --apply`) : L(`Write the skill there, then: skl add <target> ${name}`, `Напиши скилл там, затем: skl add <цель> ${name}`)}`),
  };
}

// The skill is taken with such a link: an agent that opens it finds nothing, here and in the project alike.
const sayDead = list => list.length && console.log(`${L('Links that lead nowhere, correct them or delete them:', 'Ссылки, которые никуда не ведут, исправь их или удали:')}\n${list.map(d => `  ${visible(d.file)} → ${visible(d.to)}`).join('\n')}`);
const sayAuthor = source => source && console.log(L(`It came from ${source}. To follow the author instead: skl get ${source}`, `Он пришёл от ${source}. Чтобы следить за автором: skl get ${source}`));

// sync takes the skills of a project by itself. Here the person names one: it is taken now, committed or not.
export function adopt([only, name], on) {
  if (only && !name) return adoptFolder(only, on);
  const id = only && targetId(only);
  if (!id || !name) fail(L('Name a project and its skill: skl adopt <project> <skill>', 'Назови проект и его скилл: skl adopt <проект> <скилл>'));
  const from = act.local(id, name, on.from);
  const lines = act.outward(from);
  const dead = act.deadLinks(from);
  const source = sourceAt(from, name);
  const say = () => {
    if (lines.length) {
      console.log(L('These lines lead outside the skill folder, they will not work in other places:', 'Эти строки ведут за пределы папки скилла, в других местах они не сработают:'));
      lines.forEach(l => console.log(`  ${l}`));
    }
    sayDead(dead);
    sayAuthor(source);
  };
  const data = { project: id, name, from, outward: lines, dead, source };
  const answer = change({ on, what: name, detail: L(`from ${titleOf(id)} to the library`, `из ${titleOf(id)} в библиотеку`), undo: false, concerns: (t, n) => t.id === id && n === name }, () => act.adopt(id, name, on.from));
  const { key } = answer.result;
  return { ...answer, data: { ...data, key, ...answer.data }, say: () => (console.log(`${short(from)} → skills/${key}`), say(), answer.say()) };
}

// A skill found anywhere on the computer. Its folder stays as it was.
function adoptFolder(folder, on) {
  const { from, name } = act.outside(folder);
  const left = act.leftBehind(from, name);
  const findings = scan.open(name, from);
  const source = sourceAt(from, name);
  const [dead, stays] = [act.deadLinks(from), hiddenIn(from)];
  const about = () => {
    sayAuthor(source);
    sayDead(dead);
    sayHidden(stays.map(f => ({ sign: '', file: `skills/${name}/${f}` })));
    if (left.length) console.log(L(`Other files of the folder are not taken: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}`, `Остальные файлы папки не берутся: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` и ещё ${left.length - 5}` : ''}`));
    sayFindings(findings);
  };
  const data = { name, from, left, findings, source, dead, hidden: stays };
  if (!on.apply) return { data, say: () => (console.log(L(`${short(from)} → skills/${name}, the folder stays`, `${short(from)} → skills/${name}, папка останется`)), about(), console.log(again())) };
  exclusive(() => decide({ what: name, detail: L('to the library', 'в библиотеку') }, () => act.takeFolder(from, name)));
  return { data, say: () => (about(), console.log(L(`In the library. Install it: skl add <target> ${name}`, `В библиотеке. Поставить: skl add <цель> ${name}`))) };
}

const sayMentions = list => list.length && console.log(`${L('The old name is still mentioned:', 'Старое имя ещё упомянуто:')}\n${list.map(m => `  ${m}`).join('\n')}`);
export function rename([from, to], on) {
  if (!from || !to) fail(L('Name both: skl rename <old> <new>', 'Назови оба: skl rename <старое> <новое>'));
  const key = act.skillRef(from);
  if (!act.goodName(to)) fail(`${to}: ${msg.badName()}`);
  const answer = change({ on, what: key, detail: `→ ${to}` }, () => act.rename(key, to));
  const { mentions, along, copied } = answer.result;
  const way = `skills/${publicKey(key)} → skills/${along}`;
  const goes = () => along && console.log(copied ? L(`The text for everybody is copied: ${way}. The other versions of ${key.split('@')[0]} keep theirs`, `Текст для всех скопируется: ${way}. У остальных версий ${key.split('@')[0]} он останется`) : L(`The text for everybody goes along: ${way}`, `Текст для всех переименуется вместе с ним: ${way}`));
  return { ...answer, data: { ...answer.data, mentions, along, copied }, say: () => (goes(), answer.say(), sayMentions(mentions)) };
}

export function remove([item], on) {
  const ref = act.skillRef(item ?? fail(L('Name a skill: skl remove <skill>', 'Назови скилл: skl remove <скилл>')));
  const places = act.where(ref);
  const needed = act.neededBy(ref);
  const packs = Object.keys(config.packs).filter(k => config.packs[k].skills.includes(ref));
  // Another version of the skill may stay in the pack, and then the order names it still.
  const orders = packs.filter(k => !config.packs[k].skills.some(r => r !== ref && nameIn(r) === nameIn(ref))).map(k => aftermath(k, [nameIn(ref)])).filter(Boolean);
  const follow = orders.filter(o => o.follows).map(o => o.file);
  const about = [
    places.length ? L(`It stands in: ${places.map(titleOf).join(', ')}`, `Стоит: ${places.map(titleOf).join(', ')}`) : L('It stands nowhere', 'Нигде не стоит'),
    needed.length && L(`Needed by: ${needed.join(', ')}`, `Нужен для: ${needed.join(', ')}`),
    packs.length && L(`Leaves the packs: ${packs.join(', ')}`, `Уйдёт из паков: ${packs.join(', ')}`),
    follow.length && L(`The order of work follows the change: ${follow.join(', ')}`, `Порядок работы меняется вслед: ${follow.join(', ')}`),
    ...orders.map(o => o.text),
    L(`It waits in the trash for ${trash.DAYS} days`, `В корзине он лежит ${trash.DAYS} дней`),
  ].filter(Boolean).join('\n');
  if (!on.apply) return preview({ ref, places, neededBy: needed }, about);
  return change({ on, what: parse(ref).name, detail: L('to the trash', 'в корзину'), undo: false }, () => act.removeSkill(ref));
}

export function restore([item], on) {
  if (!item) {
    const list = trash.list();
    return { data: list, say: () => (table(list.map(e => [e.name, e.copy || e.local ? L(`from ${titleOf(e.target)}`, `из ${titleOf(e.target)}`) : (e.ref ?? ''), e.at.slice(0, 10)]), ''), list.length || console.log(L('The trash is empty', 'Корзина пуста'))) };
  }
  const entry = trash.find(item);
  if (entry.copy || entry.local) {
    if (!on.apply) return preview(entry, L(`${entry.name} will lie in ${short(act.returnsTo(entry))}`, `${entry.name} ляжет в ${short(act.returnsTo(entry))}`));
    const back = act.restoreSkill(entry.id);
    back.after();
    return { data: back, say: () => console.log(short(back.to)) };
  }
  if (!on.apply) return preview(entry, L(`${entry.name} will return with its projects and packs`, `${entry.name} вернётся вместе с проектами и паками`));
  return change({ on, what: entry.name, detail: L('from the trash', 'из корзины'), undo: false }, () => act.restoreSkill(entry.id));
}

export function mode(args, on) {
  const to = args.at(-1);
  if (args.length < 2 || !['auto', 'name'].includes(to)) fail(L('skl mode <skill>... auto | name', 'skl mode <скилл>... auto | name'));
  const refs = args.slice(0, -1).map(act.skillRef);
  const text = to === 'name' ? L('only you start it', 'запускаешь только ты') : L('the agent and you start it', 'запускает агент и ты');
  const needed = refs.filter(ref => to === 'name' && act.neededBy(ref).length);
  // A changed mode is a changed text: the copies follow it everywhere.
  const names = new Set(refs.map(nameIn));
  const answer = change({ on, what: refs.join(', '), detail: text, names }, () => refs.forEach(ref => act.setMode(ref, to === 'name')));
  return {
    ...answer,
    data: { refs, mode: to, ...answer.data },
    say() {
      console.log(`${refs.join(', ')}: ${text}`);
      if (needed.length) console.log(L(`Other skills call ${needed.join(', ')}, and an agent may not find it`, `Другие скиллы вызывают ${needed.join(', ')}, и агент может его не найти`));
      answer.say();
    },
  };
}

// Agents that read one folder get the skill together, so the answer names them.
export function only([item, ...agents], on) {
  const groups = readers();
  if (!item || !agents.length) fail(L('skl only <skill> <agent>... | all', 'skl only <скилл> <агент>... | all'));
  const ref = act.skillRef(item);
  const list = agents.includes('all') ? null : agents.map(id => {
    if (id !== SHARED) checkAgents([id]);
    return id === SHARED || groups.find(g => g.agents.includes(id) && g.id === SHARED) || !(ownFolder(id, 'project') || ownFolder(id, 'global')) ? SHARED : id;
  });
  const chosen = groups.filter(g => !list || list.includes(g.id));
  const together = groups.find(g => g.id === SHARED);
  const text = list ? L(`for ${chosen.flatMap(g => g.agents).map(title).join(', ') || list.join(', ')}`, `для ${chosen.flatMap(g => g.agents).map(title).join(', ') || list.join(', ')}`) : L('for all agents', 'для всех агентов');
  const answer = change({ on, what: parse(ref).name, detail: text, names: new Set([parse(ref).name]) }, () => act.setOnly(ref, list));
  const note = list && together?.agents.length > 1 && !together.agents.every(id => agents.includes(id)) && agents.some(id => together.agents.includes(id)) ? msg.sharedAgents(together.agents.map(title).join(', ')) : null;
  return { ...answer, data: { ref, only: list && [...new Set(list)], ...answer.data }, say: () => (console.log(`${ref}: ${text}`), note && console.log(note), answer.say()) };
}

export function check(items, on) {
  const refs = items.length ? items.map(i => (isAddress(i) ? i : act.skillRef(i))) : act.known();
  const results = [];
  for (const ref of refs) {
    try {
      const { source, name } = isAddress(ref) ? address(ref) : {};
      const dir = source ? withNotices(source, lock.sources[source] ?? fail(msg.readSourceFirst(source, ref)), name) : ownDir(ref);
      results.push({ ref, hash: hash(dir), findings: scan.scan(ref, dir).map(f => ({ ...f, accepted: scan.isAccepted(f) })) });
    } catch (e) {
      results.push({ ref, error: e.message, findings: [] });
    }
  }
  const open = results.map(r => ({ ...r, findings: r.findings.filter(f => !f.accepted) })).filter(r => r.findings.length || r.error);
  if (on.accept) exclusive(() => decide({ what: L('Check', 'Проверка'), detail: L('accepted', 'принято') }, () => open.forEach(r => scan.accept(r.ref, r.findings))));
  const stop = open.some(r => r.findings.some(f => f.level === 'stop'));
  return {
    code: stop && !on.accept ? 1 : 0,
    data: results,
    say() {
      for (const r of open) {
        console.log(`\n${r.ref}`);
        if (r.error) console.log(`  ${r.error}`);
        sayFindings(r.findings);
      }
      console.log(`\n${skillsText(results.length)}: ${open.length ? L(`${open.length} to read`, `прочитать ${open.length}`) : L('nothing suspicious found', 'подозрительного не найдено')}`);
      if (on.accept && open.length) console.log(L('Accepted until the files change', 'Принято, пока файлы не изменятся'));
    },
  };
}
