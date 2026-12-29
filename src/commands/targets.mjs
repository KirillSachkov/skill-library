// status, add, drop, sync, settle, variant, resolve, set, forget, agents: what stands in the global folder and in the projects.
import fs from 'node:fs';
import path from 'node:path';
import * as act from '../actions.mjs';
import { movedSince, sync, titleOf, wants } from '../apply.mjs';
import { ask, canAsk, title, ALL, folderOf } from '../clients.mjs';
import { AGENTS, config, device, LIB, saveDevice, short } from '../config.mjs';
import { usage } from '../context.mjs';
import { checkAgents, findAgents, unknownHere } from '../device.mjs';
import { fail } from '../errors.mjs';
import { bare, skillAt, temporaryDir } from '../files.mjs';
import { aftermath } from '../flow.mjs';
import * as foreign from '../foreign.mjs';
import { PAST } from '../inspect.mjs';
import { decide, exclusive, record } from '../journal.mjs';
import { L } from '../lang.mjs';
import { isAddress, isMinus, packItem, targetId, targets } from '../packs.mjs';
import { gitNote, label, plan } from '../plan.mjs';
import { advise, sayRepository, table } from '../print.mjs';
import { cures, standing } from '../publish.mjs';
import { report } from '../report.mjs';
import { found, sayFound } from './found.mjs';
import { named } from '../safe.mjs';
import { sayCures, sayStanding } from './publish.mjs';
import { setSeen } from '../seen.mjs';
import { details } from '../skill-file.mjs';
import { clashes, nameOf, noted, PUBLIC } from '../store.mjs';
import { msg } from '../texts.mjs';

export function status([only], on) {
  const places = plan(only);
  const clean = places.every(p => !p.todo.length && !p.stop.length && !p.warn.length);
  const here = only ? null : unknownHere();
  return {
    code: on.check && !clean ? 1 : 0,
    get data() {
      return { library: LIB, ...report(only), clean, found: found(), ...(!only && { published: standing(), passwords: cures() }), ...(here && { notInLibrary: here }) };
    },
    say() {
      for (const { target: t, exists, rows } of places) {
        console.log(`\n${label(t)}${label(t) === t.id ? '' : ` (${t.id})`}  ${t.items.join(', ') || (rows.length ? '' : msg.empty())}`);
        if (!exists) {
          console.log(`  ${msg.projectAbsent()}`);
          continue;
        }
        const from = r => r.owners?.map(o => o.label).join(' + ') || (r.skill?.label ? r.skill.ref : '');
        table(rows.map(r => [r.name, from(r), r.state]));
        advise(rows);
        const over = (t.flat ? [] : AGENTS).map(id => usage(id, visible(places, t, rows))).filter(u => u.limit && u.chars > u.limit);
        for (const u of over)
          console.log(`  ${L(`${title(u.agent)}: descriptions take ${u.chars} characters of ${u.limit}`, `${title(u.agent)}: описания занимают ${u.chars} знаков из ${u.limit}`)}`);
        if (over.length) console.log(`  ${L('Which skills are not used', 'Какие скиллы не используются')}: skl usage`);
        const note = gitNote(t);
        if (note) console.log(`  Git: ${note}`);
      }
      const absent = places.filter(p => !p.exists).map(p => label(p.target));
      const rest = absent.length ? L(` Not on this computer: ${absent.join(', ')}.`, ` Нет на этом компьютере: ${absent.join(', ')}.`) : '';
      console.log(`\n${clean ? L('Everything matches the library.', 'Всё совпадает с библиотекой.') + rest : places.some(p => p.todo.length || p.stop.length) ? L('There are differences. Plan: skl sync', 'Есть расхождения. План: skl sync') : L('Nothing to install, but something needs attention: see above', 'Ставить нечего, но есть на что посмотреть: смотри выше')}`);
      if (!only) sayStanding(standing());
      if (!only) sayCures(cures());
      const past = only && only !== 'global' ? [] : found();
      if (past.length) sayFound(past);
      if (here) console.log(L(`This project is not in the library: ${short(here)}. Add it: skl add ${short(here)} [pack or skill]`, `Этого проекта нет в библиотеке: ${short(here)}. Добавить: skl add ${short(here)} [пак или скилл]`));
    },
  };
}

const installed = rows =>
  rows
    .map(r => [r.at, ...(r.links ?? []).map(l => l.at)].filter(Boolean).find(skillAt))
    .map((at, i) => at && { name: rows[i].name, spared: rows[i].meant && AGENTS.filter(id => !rows[i].meant(id)), ...details(at) })
    .filter(Boolean);
function visible(places, target, rows) {
  const global = places.find(p => p.target.id === 'global');
  const list = [...(target.id !== 'global' && global ? installed(global.rows) : []), ...installed(rows)];
  return [...new Map(list.map(s => [s.name, s])).values()];
}

// The plan and the record go together: without --apply nothing is written.
// names: skills whose copies change although the rows stay the same. concerns: a narrower choice of what sync touches.
// mutate may return work in other folders as a function, or as { after }: it runs once the decision is written.
export function change({ on, what, detail, goal, undo, names, concerns, empty }, mutate) {
  const work = () => {
    const before = wants();
    const { changes, result } = decide({ what, detail, undo, write: Boolean(on.apply) }, mutate);
    if (on.apply) (typeof result === 'function' ? result : result?.after)?.();
    const moved = movedSince(before);
    const plan = sync(undefined, { apply: on.apply, empty: empty ?? (changes.length ? (on.apply ? L('Written', 'Записано') : L('No folder changes. Write it: the same command with --apply', 'Папки не изменятся. Записать: та же команда с --apply')) : undefined), concerns: concerns ?? ((t, name) => t.id === (typeof goal === 'function' ? goal() : goal) || names?.has(name) || moved(t, name)), quiet: true });
    if (on.apply && device.projects) saveDevice();
    return { changes, result, plan };
  };
  const { changes, result, plan } = on.apply ? exclusive(work) : work();
  const away = result?.away ?? [];
  return {
    code: plan.code,
    result,
    data: { ...(away.length && { away }), decision: changes.map(c => ({ key: c.key, before: c.before && JSON.parse(c.before), after: c.after && JSON.parse(c.after) })), ...plan.data },
    say() {
      for (const c of changes) if (c.key.startsWith('config/')) console.log(spoken(c));
      // The files of a pack that stays are changed here only by follow() and welcome() of src/flow.mjs.
      for (const { key, before, after } of changes) if (key.startsWith('pack/') && before && after) console.log(L(`packs/${key.slice(5)}/flow.json: the order of work follows the change`, `packs/${key.slice(5)}/flow.json: порядок работы меняется вслед`));
      // An order that names a skill that has left or got another name, and that the program does not touch.
      for (const { key, before, after } of changes) {
        const [, pack] = key.match(/^config\/packs\/(.+)$/) ?? [];
        if (!pack || !before || !after) continue;
        const [was, now] = [before, after].map(text => new Set(JSON.parse(text).skills.map(nameOf)));
        const told = aftermath(pack, [...was].filter(name => !now.has(name)));
        if (told?.text) console.log(told.text);
      }
      sayHidden(changes.filter(c => c.key.startsWith('lock/hidden/') && c.after).flatMap(({ key, before, after }) => {
        const had = before ? JSON.parse(before) : [];
        return JSON.parse(after).filter(f => !had.includes(f)).map(noted).map(({ sign, file }) => ({ sign, file: `${key.slice('lock/hidden/'.length)}/${file}` }));
      }));
      if (away.length) console.log(L(`Leave their places, copies go to the trash: ${away.map(short).join(', ')}`, `Уйдут с места, копии в корзину: ${away.map(short).join(', ')}`));
      plan.say();
    },
  };
}

export function sayHidden(list) {
  const [files, doubted] = ['', '?'].map(sign => list.filter(n => n.sign === sign).map(n => n.file));
  if (files.length) console.log(L(`Git hides these files where the skill comes from. The library remembers that and does not publish them: ${named(files)}`, `Эти файлы скрыты от Git там, откуда пришёл скилл. Библиотека это запомнит и не опубликует их: ${named(files)}`));
  if (doubted.length) console.log(L(`Git hides the new text of these files, and the library held them openly. You are asked before it is published: ${named(doubted)}`, `Новый текст этих файлов скрыт от Git, а в библиотеке они были открыты. Перед публикацией программа спросит о нём: ${named(doubted)}`));
}

// A new project is told in words, other changes of skills.json as they are written there.
function spoken({ key, before, after }) {
  const [, group, ...rest] = key.split('/');
  const from = group === 'packs' && before === undefined && JSON.parse(after).from;
  if (from) return L(`New pack: ${rest.join('/')}, it follows ${from}`, `Новый пак: ${rest.join('/')}, он следует за ${from}`);
  if (group !== 'projects' || before !== undefined) return `${[group, ...rest].join('/')}: ${before ?? '–'} → ${after ?? '–'}`;
  const { skills = [] } = JSON.parse(after);
  const name = rest.join('/');
  return [L(`New project: ${name}`, `Новый проект: ${name}`), ...(skills.length ? [`  ${skills.join(', ')}`] : [])].join('\n');
}

// In the journal: names of skills and packs without their sources, projects by their names.
const shortNames = items => items.map(i => (isAddress(i) && !isMinus(i) ? i.slice(i.lastIndexOf('@') + 1) : i)).join(', ');
const placeName = (known, folder) => (known ? titleOf(known) : path.basename(path.resolve(folder)));

export function add([only, ...items], on) {
  if (!only) fail(msg.nameTarget('add'));
  const known = targetId(only);
  // A new project may join without skills: the library takes those it already has.
  if (known && !items.length) fail(msg.nameTarget('add'));
  if (!known && !fs.existsSync(only))
    fail(L(`No target ${only}. Name a new project by the path to its folder`, `Нет цели ${only}. Новый проект назови путём к его папке`));
  const before = structuredClone(device);
  const work = () => {
    // A pack the library does not have yet: what will come is read before anything is decided.
    const packs = foreign.arriving(items, on);
    const stopped = packs.filter(p => p.skills.some(foreign.dangerous));
    const waits = stopped.length > 0 && !on.accept;
    // Only when the packs are taken there is nothing to remember any more.
    const remember = done => packs.forEach(p => setSeen(p.source, done ? undefined : p.commit));
    if (waits || !on.apply) remember(false);
    if (waits) return notYet(packs, stopped);
    let id = known;
    const mutate = () => {
      const taken = packs.map(p => foreign.take(p, { as: on.as, agree: on.accept }));
      id = known ?? act.newProject(only, on.name, on.flat);
      for (const item of items) act.addItem(id, act.entry(item, on.accept));
      return { taken };
    };
    const names = items.map(i => {
      const source = foreign.repository(i);
      const pack = source && (packs.find(p => p.source === source)?.as ?? foreign.packFrom(source));
      return pack ? packItem(pack) : i;
    });
    const answer = change({ on, what: shortNames(names) || placeName(known, only), detail: items.length ? L(`to ${placeName(known, only)}`, `в ${placeName(known, only)}`) : L('new project', 'новый проект'), goal: () => id }, mutate);
    if (!packs.length) return answer;
    if (on.apply) remember(true);
    const keys = answer.result.taken.map(t => bare(Object.fromEntries(t.skills.map(s => [s.name, s.key]))));
    return { ...answer, data: { packs: packs.map((p, i) => foreign.aboutPack(p, keys[i])), ...answer.data }, say: () => (packs.forEach((p, i) => sayArriving(p, keys[i])), answer.say()) };
  };
  const answer = on.apply ? exclusive(work) : work();
  if (!on.apply) Object.assign(device, before);
  return answer;
}

function sayArriving(p, keys) {
  sayRepository(p, keys);
  if (p.as !== p.pack.name) console.log(`  ${L(`Here it is called ${p.as}`, `Здесь он называется ${p.as}`)}`);
}
const notYet = (packs, stopped) => ({
  code: 1,
  data: { blocked: true, packs: packs.map(p => foreign.aboutPack(p)) },
  say() {
    packs.forEach(p => sayArriving(p));
    console.log(`\n${L('Nothing is written: the check has stopped the pack. Read these places', 'Ничего не записано: пак остановлен проверкой. Прочитай эти места')}: ${stopped.map(p => `skl get ${p.source}`).join(', ')}\n${L('To install it anyway: the same command with --accept', 'Поставить всё равно: та же команда с --accept')}`);
  },
});

export function drop([only, ...items], on) {
  if (!only || !items.length) fail(msg.nameTarget('drop'));
  const id = targetId(only) ?? fail(msg.noTarget(only, ['global', ...Object.keys(config.projects)].join(', ')));
  const to = (on.to ?? '').split(',').filter(Boolean).map(t => targetId(t) ?? fail(msg.noTarget(t, Object.keys(config.projects).join(', '))));
  const past = plan(id)[0].rows.filter(r => PAST.includes(r.code) && items.includes(r.name));
  if (past.length) return dropPast(id, past, items, to, on);
  return change({ on, what: shortNames(items), detail: L(`from ${titleOf(id)}`, `из ${titleOf(id)}`), goal: id }, () => {
    const entries = items.map(item => (isMinus(item) ? item : act.entry(item)));
    for (const item of entries) act.dropItem(id, item);
    for (const target of to) for (const item of entries) act.addItem(target, item);
  });
}

// Skills the library does not have: their copies wait in the trash, a dead link just goes. With --to the library takes them first.
function dropPast(id, rows, items, to, on) {
  const odd = items.find(i => !rows.some(r => r.name === i));
  if (odd) fail(L(`${odd} is in the library, name it separately`, `${odd} есть в библиотеке, назови его отдельно`));
  const names = rows.map(r => r.name);
  const what = names.join(', ');
  if (to.length) {
    const dead = rows.find(r => r.code === 'dead-link');
    if (dead) fail(`${dead.name}: ${dead.state}`);
    return change({ on, what, detail: L(`from ${titleOf(id)} to ${to.map(titleOf).join(', ')}`, `из ${titleOf(id)} в ${to.map(titleOf).join(', ')}`), undo: false, concerns: (t, name) => names.includes(name) && (t.id === id || to.includes(t.id)) }, () => {
      const after = names.map(name => act.moveOut(id, name, to, on.from));
      return Object.assign(() => after.forEach(run => run()), { away: after.flatMap(run => run.away) });
    });
  }
  if (on.from) fail(L('--from goes with --to: without it every copy goes', '--from нужен вместе с --to: без него уходят все копии'));
  const goes = rows.map(r => [r.name, act.pastCopies(id, r)]);
  const places = goes.flatMap(([, list]) => list);
  if (on.apply)
    exclusive(() => {
      goes.forEach(([name, list]) => act.toTrash(id, name, list));
      record({ what, detail: L(`from ${titleOf(id)}, past the library`, `из ${titleOf(id)}, мимо библиотеки`), undo: false });
    });
  return { data: { places }, say: () => console.log(`${places.map(short).join('\n')}\n${on.apply ? L('Taken away. Copies wait in the trash: skl restore', 'Убрано. Копии ждут в корзине: skl restore') : L('Will go: copies to the trash, links for good. Repeat with --apply', 'Уйдут: копии в корзину, ссылки совсем. Повтори с --apply')}`) };
}

export function runSync([only], on) {
  const names = on.only?.split(',');
  return sync(only, { apply: on.apply, at: on.at, concerns: names && ((_, name) => names.includes(name)) });
}

const KEEP = {
  all: () => L('This text goes to the library and to every project with the skill', 'Этот текст уйдёт в библиотеку и во все проекты с этим скиллом'),
  mine: () => L('This text replaces the one in the library, without a merge, and goes to every project with the skill', 'Этот текст встанет в библиотеку вместо прежнего, без слияния, и уйдёт во все проекты с этим скиллом'),
  here: () => L('The library keeps this text as a version of this project only', 'Библиотека сохранит этот текст как версию только для этого проекта'),
  library: () => L("The library's text takes the place, the replaced one waits in the trash", 'Встанет текст библиотеки, прежний подождёт в корзине'),
};
export function settle([only, name], on) {
  const id = only && targetId(only);
  const { keep } = on;
  if (!id || !name || !keep)
    fail(L('Name a place, a skill and the choice: skl settle <target> <skill> --keep all | here | library', 'Назови место, скилл и выбор: skl settle <цель> <скилл> --keep all | here | library'));
  // Two versions of one skill meet in a place: then the choice is one of their keys.
  const rivals = targets(id)[0].rivals.get(name)?.map(s => s.ref) ?? [];
  if (!(rivals.length ? rivals : Object.keys(KEEP)).includes(keep)) fail(rivals.length ? L(`Choose one: ${rivals.join(', ')}`, `Выбери одну: ${rivals.join(', ')}`) : L('Choose: library, all, here or mine', 'Выбери: library, all, here или mine'));
  const everywhere = ['all', 'mine'].includes(keep);
  // The folders are as they were before the choice, so a plan tells about the other places only. What happens here KEEP says.
  const answer = change({ on, what: name, detail: L(`settled in ${titleOf(id)}`, `выбор в ${titleOf(id)}`), empty: on.apply ? undefined : msg.thisIsPlan(), concerns: (t, n) => n === name && (on.apply ? everywhere || t.id === id : everywhere && t.id !== id) }, () => act.settle(id, name, keep, on.from, !on.apply));
  if (on.apply) return answer;
  const bring = answer.result?.bring ?? [];
  return { ...answer, data: { target: id, name, keep, ...(bring.length && { bring }), ...answer.data }, say: () => (console.log(KEEP[keep]?.() ?? L(`${keep} stays here`, `Здесь останется ${keep}`)), bring.length && console.log(L(`Files with keys come along: ${named(bring)}. They stay on this computer until you let them out: skl save asks`, `Вместе с ним придут файлы с ключами: ${named(bring)}. С этого компьютера они не уйдут без твоего слова: skl save спросит`)), answer.say()) };
}

// One project gets its own version of a common skill.
export function variant([item, only], on) {
  if (item && only === PUBLIC) return variantForAll(act.skillRef(item), on);
  const id = only && targetId(only);
  if (!item || !id) fail(L('Name a skill and a project: skl variant <skill> <project>', 'Назови скилл и проект: skl variant <скилл> <проект>'));
  const key = act.skillRef(item);
  const answer = change({ on, what: key, detail: L(`a version for ${id}`, `версия для ${id}`), goal: id }, () => act.variant(key, id));
  return { ...answer, data: { key: answer.result, from: key, project: id, ...answer.data }, say: () => (answer.say(), on.apply && console.log(L(`Edit it in the library: skills/${answer.result}, then: skl sync ${id} --apply`, `Правь в библиотеке: skills/${answer.result}, затем: skl sync ${id} --apply`))) };
}

function variantForAll(key, on) {
  const answer = change({ on, what: key, detail: L('a version for published packs', 'версия для опубликованных паков') }, () => act.publicVersion(key));
  return { ...answer, data: { key: answer.result, from: key, project: null, ...answer.data }, say: () => (answer.say(), console.log(L(`Published packs will give out skills/${answer.result} under the name ${nameOf(key)}. Your projects keep ${key}`, `Опубликованные паки отдадут skills/${answer.result} под именем ${nameOf(key)}. В твоих проектах останется ${key}`))) };
}

// A clash of two texts that a person or an agent has finished by hand.
export function resolve([key], on) {
  const open = clashes();
  if (!key)
    return { data: open, say: () => (open.length ? table(open.map(c => [c.key, c.clash.join(', '), short(c.dir)])) : console.log(L('Nothing waits for you', 'Ничего не ждёт'))) };
  const found = open.find(c => c.key === key) ?? fail(L(`${key} has no open clash`, `У ${key} нет незаконченного слияния`));
  return change({ on, what: key, detail: L('merged by hand', 'слит вручную'), names: new Set([key.split('@')[0]]) }, () => act.resolve(found));
}

export function set([only, option, value], on) {
  const id = only && targetId(only);
  const about = Object.entries(act.OPTIONS).map(([k, list]) => `${k} ${list.join('|')}`).join(', ');
  if (!id || !option || !value) fail(L(`skl set <project|global> <option> <value>: ${about}`, `skl set <проект|global> <настройка> <значение>: ${about}`));
  const before = structuredClone(device);
  const answer = change({ on, what: titleOf(id), detail: `${option}: ${value}`, goal: id, undo: id === 'global' ? false : undefined }, () => act.setOption(id, option, value));
  if (on.apply) saveDevice();
  else Object.assign(device, before);
  return answer;
}

export function forget([only, name], on) {
  const id = only && targetId(only);
  if (!id || id === 'global') fail(L('Name a project: skl forget <project>', 'Назови проект: skl forget <проект>'));
  const rows = plan(id)[0].rows.filter(r => r.skill || r.todo);
  if (!on.apply)
    return {
      data: { project: id, copies: rows.map(r => r.name) },
      say: () => console.log(on.remove ? L(`${rows.length} copies will be removed and the project leaves the library. Repeat with --apply`, `Копии (${rows.length}) уйдут, проект снимется с управления. Повтори с --apply`) : L(`The project leaves the library, its copies (${rows.length}) stay. Repeat with --apply`, `Проект снимется с управления, копии (${rows.length}) останутся. Повтори с --apply`)),
    };
  return exclusive(() => {
    if (on.remove) {
      config.projects[id].skills = [];
      sync(id, { apply: true, quiet: true });
    }
    const { result: after } = decide({ what: titleOf(id), detail: L('left the library', 'снят с управления') }, () => act.forgetProject(id));
    after();
    saveDevice();
    return { data: { project: id }, say: () => console.log(L(`${id} is no longer managed`, `${id} больше не под управлением`)) };
  });
}

// --- The agents themselves

export async function look(only) {
  const chosen = new Set(plan(only).map(p => p.target.id));
  const present = report().targets.filter(t => t.exists);
  const global = present.find(t => t.id === 'global');
  // Global skills are checked in an empty folder, so that no project skills mix in.
  const empty = temporaryDir('skl-empty-');
  // A skill in a folder of one agent is not expected from the others.
  const seen = t => t.skills.filter(s => s.code !== 'aside' && s.path && skillAt(s.path)).map(s => {
    const { claude, codex } = details(s.path).manual;
    return { name: s.name, manual: claude || codex, seen: s.seen, spared: s.spared };
  });
  const places = present
    // The agent of a flat folder lives elsewhere: nobody here reads it.
    .filter(t => chosen.has(t.id) && !t.flat)
    .map(t => ({ id: t.id, label: t.label, root: t === global ? empty : t.root, skills: [...new Map([...seen(global), ...seen(t)].map(s => [s.name, s])).values()] }));
  const mine = new Set(present.flatMap(t => t.skills.filter(s => s.path).map(s => s.name)));
  return { places, rows: await ask(AGENTS, places, mine) };
}

const answerText = row => {
  if (row.absent) return msg.agentAbsent();
  if (row.error) return msg.agentError(row.error);
  const parts = [msg.sees(row.seen) + (row.folders ? msg.byFolders() : '')];
  if (row.manual.length) parts.push(msg.byNameOnly(row.manual.length));
  if (row.missing.length) parts.push(msg.doesNotSee(row.missing.join(', ')));
  if (row.anyway.length) parts.push(msg.seesAnyway(row.anyway.join(', ')));
  if (row.twice.length) parts.push(msg.seesTwice(row.twice.join(', ')));
  if (row.extra.length) parts.push(msg.ofItsOwn(row.extra.length));
  return parts.join('; ');
};

// The same built-in skills are seen from every place, so each agent is named once.
function sayExtra(rows) {
  const by = AGENTS.map(id => [title(id), [...new Set(rows.filter(r => r.agent === id).flatMap(r => r.extra))].sort().join(', ')]).filter(([, list]) => list);
  if (!by.length) return;
  console.log(`\n${L('Built into the agents or from their plugins, not managed here', 'Встроены в агентов или пришли с плагинами, здесь не управляются')}`);
  table(by);
}

export async function agents([only, ...rest], on) {
  if (on.all) {
    const found = findAgents();
    const list = ALL.map(id => ({ id, title: title(id), connected: AGENTS.includes(id), found: found.includes(id), asked: canAsk(id), global: folderOf(id, 'global') ?? '.agents/skills', project: folderOf(id, 'project') ?? '.agents/skills' }));
    return { data: list, say: () => table(list.map(a => [a.id, a.title, a.connected ? L('connected', 'подключён') : a.found ? L('found here', 'есть на компьютере') : ''])) };
  }
  if (only === 'add' || only === 'drop') {
    if (!rest.length) fail(L('Name an agent: skl agents add cursor. List: skl agents --all', 'Назови агента: skl agents add cursor. Список: skl agents --all'));
    const next = only === 'add' ? [...new Set([...AGENTS, ...checkAgents(rest)])] : AGENTS.filter(id => !rest.includes(id));
    if (!next.length) fail(L('At least one agent must stay', 'Хотя бы один агент должен остаться'));
    const before = AGENTS;
    saveDeviceAgents(next, on.apply);
    const answer = sync(undefined, { apply: on.apply });
    if (!on.apply) device.agents = before;
    return answer;
  }
  const { places, rows } = await look(only);
  const clean = !places.some(p => rows.some(r => r.place === p.id && (r.error || r.missing.length || r.twice.length)));
  const nobody = rows.every(r => r.absent);
  return {
    code: clean && !nobody ? 0 : 1,
    data: { clean, places: places.map(({ id, skills }) => ({ id, expected: skills.length })), answers: rows },
    say() {
      for (const place of places) {
        console.log(`\n${place.label}  ${msg.expectedVisible()}: ${place.skills.length}`);
        table(rows.filter(r => r.place === place.id).map(r => [title(r.agent), answerText(r)]));
      }
      if (nobody) return console.log(msg.noAgents());
      sayExtra(rows);
      const skipped = [...new Set(rows.filter(r => r.absent).map(r => title(r.agent)))];
      console.log(`\n${clean ? msg.agentsSeeAll() + (skipped.length ? msg.notCheckedAgents(skipped.join(', ')) : '') : msg.agentsDiffer()}`);
    },
  };
}
export function saveDeviceAgents(list, write) {
  if (write) saveDevice({ agents: list });
  else AGENTS.splice(0, 99, ...list);
}

