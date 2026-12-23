// find, get, new, adopt, rename, remove, restore, mode, check: the skills of the library.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as act from '../actions.mjs';
import { titleOf } from '../apply.mjs';
import * as catalog from '../catalog.mjs';
import { title } from '../clients.mjs';
import { config, lock, rootOf, saveLock, short, USER } from '../config.mjs';
import { checkAgents } from '../device.mjs';
import { fail } from '../errors.mjs';
import { hash, skillAt, stat } from '../files.mjs';
import { ownDir, ownFolder, readers, SHARED } from '../folders.mjs';
import * as install from '../install.mjs';
import * as locals from '../locals.mjs';
import { decide, exclusive } from '../journal.mjs';
import { count, L } from '../lang.mjs';
import { isRef, parse, targetId, targets } from '../packs.mjs';
import { table } from '../print.mjs';
import * as scan from '../scan.mjs';
import { withNotices } from '../sources.mjs';
import { msg, states } from '../texts.mjs';
import * as trash from '../trash.mjs';
import { change } from './targets.mjs';

const skillsText = n => count(n, ['skill', 'skills'], ['скилл', 'скилла', 'скиллов']);
const again = () => L('Repeat with --apply', 'Повтори с --apply');
// A skill that lives in a project: "project:skill", or its name when the library has none like it.
const inProject = item => (item && !act.known().some(ref => ref === item || parse(ref).name === item) ? locals.find(item) : null);
const alone = (on, it, detail, work) => change({ on: { ...on, now: false }, what: it.name, detail, undo: false }, work);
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

export function sayFindings(findings, indent = '  ') {
  for (const f of findings) {
    const mark = f.level === 'stop' ? L('STOP', 'СТОП') : L('look', 'посмотри');
    console.log(`${indent}${mark}: ${scan.RULES[f.rule][1]()} – ${f.file}${f.line ? `:${f.line}` : ''}\n${indent}    ${f.text}`);
  }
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
      data: { folder: out, skills: skills.map(({ dir, ...s }) => s) },
      say() {
        for (const f of found) {
          if (f.source) console.log(`${f.source}  ${f.commit.slice(0, 8)}  ${skillsText(f.skills.length)}`);
          for (const s of f.skills) {
            console.log(`  ${s.name}${s.have ? L('  (in the library)', '  (уже в библиотеке)') : ''}  ${s.description.slice(0, 100)}`);
            if (s.flaws) console.log(`    ${states.flawed(s.flaws)}`);
            sayFindings(s.findings, '    ');
          }
          for (const b of f.broken ?? []) console.log(`  ${b.name}: ${b.why}`);
        }
        console.log(`\n${L('Read before installing', 'Прочитай до установки')}: ${out}`);
        console.log(L('The check looks only for known tricks and does not make a skill safe', 'Проверка ищет только известные приёмы и не делает скилл безопасным'));
      },
    };
  });
}
const acceptAll = skills => skills.forEach(s => scan.accept(s.ref, s.findings));

export function create([name], on) {
  if (!name || !on.when) fail(L('Name the skill and say when to take it: skl new <name> --when "…"', 'Назови скилл и скажи, когда его брать: skl new <имя> --when "…"'));
  if (on.in) return createIn(name, on);
  if (!on.apply) return preview({ name }, L(`skills/${name}/SKILL.md will be created`, `Появится skills/${name}/SKILL.md`));
  const { result } = exclusive(() => decide({ what: name, detail: L('new skill', 'новый скилл'), undo: false }, () => act.newSkill(name, on.when)));
  return { data: { name, path: result }, say: () => console.log(`${short(result)}/SKILL.md\n${L(`Write the skill, then: skl add <target> skills/${name}`, `Напиши скилл, затем: skl add <цель> skills/${name}`)}`) };
}

// The skill of one project: it lives in that project's Git and is not in skills/.
function createIn(name, on) {
  if (on.in === 'global')
    fail(L(`A skill for every project lives in the library: skl new ${name} --when "…", then skl add global skills/${name}`, `Скилл для всех проектов живёт в библиотеке: skl new ${name} --when "…", затем skl add global skills/${name}`));
  const known = targetId(on.in);
  if (!known && !stat(on.in)?.isDirectory()) fail(L(`No project ${on.in}. Name it or the path to its folder`, `Нет проекта ${on.in}. Назови его или путь к его папке`));
  const root = path.resolve(known ? (rootOf(known) ?? fail(msg.projectAbsent())) : on.in);
  const place = path.join(root, '.agents', 'skills', name);
  if (!on.apply) return preview({ name, project: known ?? root, path: place }, L(`${short(place)}/SKILL.md will be created, all connected agents will see it`, `Появится ${short(place)}/SKILL.md, его увидят все подключённые агенты`));
  const answer = change({ on: { ...on, now: false }, what: name, detail: L(`new skill in ${path.basename(root)}`, `новый скилл в ${path.basename(root)}`), undo: false }, () => {
    const project = known ?? act.newProject(on.in);
    return { project, at: act.newSkill(name, on.when, project) };
  });
  const { project, at } = answer.result;
  return { data: { name, project, path: at }, say: () => console.log(`${short(at)}/SKILL.md\n${L('Write the skill and commit it with the project', 'Напиши скилл и закоммить его вместе с проектом')}`) };
}

export function adopt([only, name], on) {
  if (only && !name) return adoptFolder(only, on);
  const id = only && targetId(only);
  if (!id || !name) fail(L('Name a project and its skill: skl adopt <project> <skill>', 'Назови проект и его скилл: skl adopt <проект> <скилл>'));
  const from = act.local(id, name);
  const lines = act.outward(from);
  const source = act.knownSource(rootOf(id) ?? USER, name);
  const say = () => {
    if (lines.length) {
      console.log(L('These lines lead outside the skill folder, check them after the move:', 'Эти строки ведут за пределы папки скилла, проверь их после переноса:'));
      lines.forEach(l => console.log(`  ${l}`));
    }
    if (source) console.log(L(`It came from ${source}. To follow the author instead: skl get ${source}@${name}`, `Он пришёл из ${source}. Чтобы следить за автором: skl get ${source}@${name}`));
  };
  const data = { project: id, name, from, outward: lines, source };
  if (!on.apply)
    return { data, say: () => (console.log(id === 'global' ? L(`${short(from)} → skills/${name}, a link to it takes its place`, `${short(from)} → skills/${name}, на его месте будет ссылка`) : L(`${short(from)} → skills/${name}, the project keeps a copy`, `${short(from)} → skills/${name}, в проекте останется копия`)), say(), console.log(again())) };
  const answer = change({ on, what: name, detail: L(`from ${titleOf(id)} to the library`, `из ${titleOf(id)} в библиотеку`), undo: false }, () => act.adopt(id, name));
  return { ...answer, data: { ...data, ...answer.data }, say: () => (answer.say(), say()) };
}

// A skill found anywhere on the computer. Its folder stays as it was.
function adoptFolder(folder, on) {
  const { from, name } = act.outside(folder);
  const left = act.leftBehind(from, name);
  const findings = scan.open(`skills/${name}`, from);
  const about = () => {
    if (left.length) console.log(L(`Other files of the folder are not taken: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}`, `Остальные файлы папки не берутся: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` и ещё ${left.length - 5}` : ''}`));
    sayFindings(findings);
  };
  const data = { name, from, left, findings };
  if (!on.apply) return { data, say: () => (console.log(L(`${short(from)} → skills/${name}, the folder stays`, `${short(from)} → skills/${name}, папка останется`)), about(), console.log(again())) };
  exclusive(() => decide({ what: name, detail: L('to the library', 'в библиотеку'), undo: false }, () => act.takeFolder(from, name)));
  return { data, say: () => (about(), console.log(L(`In the library. Install it: skl add <target> skills/${name}`, `В библиотеке. Поставить: skl add <цель> skills/${name}`))) };
}

const sayMentions = list => list.length && console.log(`${L('The old name is still mentioned:', 'Старое имя ещё упомянуто:')}\n${list.map(m => `  ${m}`).join('\n')}`);
export function rename([from, to], on) {
  const it = to && inProject(from);
  if (it) {
    if (!act.goodName(to)) fail(`${to}: ${msg.badName()}`);
    if (!on.apply) return preview({ ...it, to }, L(`${locals.refOf(it)} → ${to} in the project`, `${locals.refOf(it)} → ${to} в проекте`));
    const answer = alone(on, it, `→ ${to}`, () => locals.rename(it, to));
    return { data: { ...it, to, mentions: answer.result }, say: () => (console.log(`${titleOf(it.id)}: ${it.name} → ${to}`), sayMentions(answer.result)) };
  }
  if (!from || !to) fail(L('Name both: skl rename <old> <new>', 'Назови оба: skl rename <старое> <новое>'));
  if (!skillAt(ownDir(from))) fail(msg.noOwn(from));
  if (!act.goodName(to)) fail(`${to}: ${msg.badName()}`);
  if (!on.apply) return preview({ from, to }, L(`skills/${from} → skills/${to} in packs, needs and projects`, `skills/${from} → skills/${to} в паках, связях и проектах`));
  const answer = change({ on, what: from, detail: `→ ${to}`, undo: false }, () => act.rename(from, to));
  return {
    ...answer,
    data: { ...answer.data, mentions: answer.result },
    say() {
      answer.say();
      sayMentions(answer.result);
    },
  };
}

export function remove([item], on) {
  const it = inProject(item);
  if (it) {
    const text = it.lost ? L('Its record leaves the library, there are no files', 'Уйдёт запись о нём, файлов нет') : L(`It leaves ${titleOf(it.id)}: ${short(locals.dirOf(it))}\nIt waits in the trash for ${trash.DAYS} days`, `Уйдёт из «${titleOf(it.id)}»: ${short(locals.dirOf(it))}\nВ корзине он лежит ${trash.DAYS} дней`);
    if (!on.apply) return preview(it, text);
    alone(on, it, it.lost ? L('forgotten', 'забыт') : L(`from ${titleOf(it.id)} to the trash`, `из ${titleOf(it.id)} в корзину`), () => locals.remove(it));
    return { data: it, say: () => console.log(it.lost ? L('Forgotten', 'Забыт') : L(`In the trash. Back: skl restore ${it.name}`, `В корзине. Вернуть: skl restore ${it.name}`)) };
  }
  const ref = act.skillRef(item ?? fail(L('Name a skill: skl remove <skill>', 'Назови скилл: skl remove <скилл>')));
  const places = act.where(ref);
  const needed = act.neededBy(ref);
  const about = [
    places.length ? L(`It stands in: ${places.map(titleOf).join(', ')}`, `Стоит: ${places.map(titleOf).join(', ')}`) : L('It stands nowhere', 'Нигде не стоит'),
    needed.length && L(`Needed by: ${needed.join(', ')}`, `Нужен для: ${needed.join(', ')}`),
    L(`It waits in the trash for ${trash.DAYS} days`, `В корзине он лежит ${trash.DAYS} дней`),
  ].filter(Boolean).join('\n');
  if (!on.apply) return preview({ ref, places, neededBy: needed }, about);
  return change({ on, what: parse(ref).name, detail: L('to the trash', 'в корзину'), gone: [ref], undo: false }, () => act.removeSkill(ref));
}

export function restore([item], on) {
  if (!item) {
    const list = trash.list();
    return { data: list, say: () => (table(list.map(e => [e.name, e.copy ? L(`copy from ${titleOf(e.target)}`, `копия из ${titleOf(e.target)}`) : e.local ? titleOf(e.target) : (e.ref ?? ''), e.at.slice(0, 10)]), ''), list.length || console.log(L('The trash is empty', 'Корзина пуста'))) };
  }
  const entry = trash.find(item);
  if (entry.local) {
    if (!on.apply) return preview(entry, L(`${entry.name} will return to ${titleOf(entry.target)}`, `${entry.name} вернётся в «${titleOf(entry.target)}»`));
    alone(on, entry, L('from the trash', 'из корзины'), () => act.restoreSkill(entry.id));
    return { data: entry, say: () => console.log(L(`Back in ${titleOf(entry.target)}`, `Снова в «${titleOf(entry.target)}»`)) };
  }
  if (!on.apply) return preview(entry, L(`${entry.name} will return with its projects and packs`, `${entry.name} вернётся вместе с проектами и паками`));
  return change({ on, what: entry.name, detail: L('from the trash', 'из корзины'), undo: false }, () => act.restoreSkill(entry.id));
}

export function mode(args, on) {
  const to = args.at(-1);
  if (args.length < 2 || !['auto', 'name'].includes(to)) fail(L('skl mode <skill>... auto | name', 'skl mode <скилл>... auto | name'));
  const mine = args.slice(0, -1).map(inProject);
  const refs = args.slice(0, -1).filter((_, i) => !mine[i]).map(act.skillRef);
  const own = mine.filter(Boolean);
  const all = [...refs, ...own.map(locals.refOf)];
  const text = to === 'name' ? L('by name only', 'только по имени') : L('the agent chooses it', 'агент выбирает сам');
  if (!on.apply) {
    const needed = refs.filter(ref => to === 'name' && act.neededBy(ref).length);
    return preview({ refs: all, mode: to }, `${all.join(', ')}: ${text}${needed.length ? `\n${L(`Other skills call ${needed.join(', ')}, and an agent may not find it`, `Другие скиллы вызывают ${needed.join(', ')}, и агент может его не найти`)}` : ''}`);
  }
  // A changed mode changes the copies everywhere, also where the row stays the same.
  const names = new Set(refs.map(ref => parse(ref).name));
  return change({ on, what: [...names, ...own.map(i => i.name)].join(', '), detail: text, goal: undefined, names, undo: own.length ? false : undefined }, () => {
    refs.forEach(ref => act.setMode(ref, to === 'name'));
    own.forEach(i => locals.setMode(i, to === 'name'));
  });
}

// Agents that read one folder get the skill together, so the answer names them.
export function only([item, ...agents], on) {
  const groups = readers();
  if (!item || !agents.length) fail(L('skl only <skill> <agent>... | all', 'skl only <скилл> <агент>... | all'));
  if (inProject(item)) fail(L('Only a skill of the library can be given to some agents. A skill of a project is seen by all of them', 'Выбрать агентов можно только для скилла библиотеки. Скилл проекта видят все'));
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
  const own = items.length ? items.map(inProject).filter(Boolean) : allLocals();
  const refs = items.length ? items.filter(i => !inProject(i)).map(i => (isRef(i) ? i : act.skillRef(i))) : act.known();
  const results = [];
  for (const it of own.filter(i => !i.lost)) {
    const ref = locals.refOf(it);
    const dir = locals.dirOf(it);
    results.push({ ref, hash: hash(dir), findings: scan.scan(ref, dir).map(f => ({ ...f, accepted: scan.isAccepted(f) })) });
  }
  for (const ref of refs) {
    const skill = parse(ref);
    try {
      const dir = skill.own ? ownDir(skill.name) : withNotices(skill.source, lock.sources[skill.source] ?? fail(msg.readFirst(ref)), skill.name);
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
const allLocals = () => targets().flatMap(t => locals.localsOf(t.id).map(r => ({ id: t.id, name: r.name })));

// project:skill → another project, skills/skill → the project that becomes its home, project:skill → library.
export function moveSkill([item, to], on) {
  if (!item || !to) fail(L('skl move <project:skill> <project>, skl move skills/<skill> <project>', 'skl move <проект:скилл> <проект>, skl move skills/<скилл> <проект>'));
  const it = inProject(item);
  if (to === 'library') {
    if (!it) fail(L(`${item} is already in the library`, `${item} уже в библиотеке`));
    return adopt([it.id, it.name], on);
  }
  const id = targetId(to) ?? fail(msg.noTarget(to, targets().map(t => t.id).join(', ')));
  if (id === 'global') fail(L('For every project the skill goes through the library: skl adopt, then skl add global', 'Для всех проектов скилл идёт через библиотеку: skl adopt, затем skl add global'));
  if (it) {
    if (!on.apply) return preview({ ...it, to: id }, L(`${it.name} leaves ${titleOf(it.id)} and will live in ${titleOf(id)}`, `${it.name} уйдёт из «${titleOf(it.id)}» и будет жить в «${titleOf(id)}»`));
    alone(on, it, L(`from ${titleOf(it.id)} to ${titleOf(id)}`, `из ${titleOf(it.id)} в ${titleOf(id)}`), () => locals.moveTo(it, id));
    return { data: { ...it, to: id }, say: () => console.log(L(`Now lives in ${titleOf(id)}. Commit both projects`, `Теперь живёт в «${titleOf(id)}». Закоммить оба проекта`)) };
  }
  const ref = act.skillRef(item);
  const { own, name } = parse(ref);
  if (!own) fail(L(`${ref} belongs to its author. To change it for one project, edit the copy there: skl settle ${id} ${name} --keep-mine`, `${ref} ведёт его автор. Чтобы изменить для одного проекта, правь копию там: skl settle ${id} ${name} --keep-mine`));
  const others = act.where(ref).filter(t => t !== id);
  const packs = Object.keys(config.packs).filter(p => config.packs[p].skills.includes(ref));
  if (others.length || packs.length)
    fail(L(`${name} is also used in: ${[...others.map(titleOf), ...packs].join(', ')}. Take it away there first`, `${name} нужен ещё в: ${[...others.map(titleOf), ...packs].join(', ')}. Сначала убери его оттуда`));
  if (!on.apply) return preview({ ref, to: id }, L(`${ref} leaves the library and will live in ${titleOf(id)}`, `${ref} уйдёт из библиотеки и будет жить в «${titleOf(id)}»`));
  alone(on, { name }, L(`from the library to ${titleOf(id)}`, `из библиотеки в ${titleOf(id)}`), () => act.settleIn(ref, id));
  return { data: { ref, to: id }, say: () => console.log(L(`Now lives in ${titleOf(id)}`, `Теперь живёт в «${titleOf(id)}»`)) };
}
