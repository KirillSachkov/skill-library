// find, get, new, adopt, rename, remove, restore, mode, check: the skills of the library.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as act from '../actions.mjs';
import { titleOf } from '../apply.mjs';
import * as catalog from '../catalog.mjs';
import { lock, rootOf, saveLock, short, USER } from '../config.mjs';
import { fail } from '../errors.mjs';
import { hash, skillAt, stat } from '../files.mjs';
import { ownDir } from '../folders.mjs';
import * as install from '../install.mjs';
import { decide, exclusive } from '../journal.mjs';
import { count, L } from '../lang.mjs';
import { isRef, parse, targetId } from '../packs.mjs';
import { table } from '../print.mjs';
import * as scan from '../scan.mjs';
import { withNotices } from '../sources.mjs';
import { msg, states } from '../texts.mjs';
import * as trash from '../trash.mjs';
import { change } from './targets.mjs';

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
  if (!on.apply) return preview({ name }, L(`own/${name}/SKILL.md will be created`, `Появится own/${name}/SKILL.md`));
  const { result } = exclusive(() => decide({ what: name, detail: L('new skill', 'новый скилл'), undo: false }, () => act.newSkill(name, on.when)));
  return { data: { name, path: result }, say: () => console.log(`${short(result)}/SKILL.md\n${L(`Write the skill, then: skl add <target> own/${name}`, `Напиши скилл, затем: skl add <цель> own/${name}`)}`) };
}

// The skill of one project: it lives in that project's Git and is not in own/.
function createIn(name, on) {
  if (on.in === 'global')
    fail(L(`A skill for every project lives in the library: skl new ${name} --when "…", then skl add global own/${name}`, `Скилл для всех проектов живёт в библиотеке: skl new ${name} --when "…", затем skl add global own/${name}`));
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
    return { data, say: () => (console.log(L(`${short(from)} → own/${name}, the project keeps a copy`, `${short(from)} → own/${name}, в проекте останется копия`)), say(), console.log(again())) };
  const answer = change({ on, what: name, detail: L(`from ${titleOf(id)} to the library`, `из ${titleOf(id)} в библиотеку`), undo: false }, () => act.adopt(id, name));
  return { ...answer, data: { ...data, ...answer.data }, say: () => (answer.say(), say()) };
}

export function rename([from, to], on) {
  if (!from || !to) fail(L('Name both: skl rename <old> <new>', 'Назови оба: skl rename <старое> <новое>'));
  if (!skillAt(ownDir(from))) fail(msg.noOwn(from));
  if (!act.goodName(to)) fail(`${to}: ${msg.badName()}`);
  if (!on.apply) return preview({ from, to }, L(`own/${from} → own/${to} in packs, needs and projects`, `own/${from} → own/${to} в паках, связях и проектах`));
  const answer = change({ on, what: from, detail: `→ ${to}`, undo: false }, () => act.rename(from, to));
  return {
    ...answer,
    data: { ...answer.data, mentions: answer.result },
    say() {
      answer.say();
      if (answer.result.length) console.log(`${L('The old name is still mentioned:', 'Старое имя ещё упомянуто:')}\n${answer.result.map(m => `  ${m}`).join('\n')}`);
    },
  };
}

export function remove([item], on) {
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
    return { data: list, say: () => (table(list.map(e => [e.name, e.copy ? L(`copy from ${titleOf(e.target)}`, `копия из ${titleOf(e.target)}`) : (e.ref ?? ''), e.at.slice(0, 10)]), ''), list.length || console.log(L('The trash is empty', 'Корзина пуста'))) };
  }
  const entry = trash.find(item);
  if (!on.apply) return preview(entry, L(`${entry.name} will return with its projects and packs`, `${entry.name} вернётся вместе с проектами и паками`));
  return change({ on, what: entry.name, detail: L('from the trash', 'из корзины'), undo: false }, () => act.restoreSkill(entry.id));
}

export function mode(args, on) {
  const to = args.at(-1);
  if (args.length < 2 || !['auto', 'name'].includes(to)) fail(L('skl mode <skill>... auto | name', 'skl mode <скилл>... auto | name'));
  const refs = args.slice(0, -1).map(act.skillRef);
  const text = to === 'name' ? L('by name only', 'только по имени') : L('the agent chooses it', 'агент выбирает сам');
  if (!on.apply) {
    const needed = refs.filter(ref => to === 'name' && act.neededBy(ref).length);
    return preview({ refs, mode: to }, `${refs.join(', ')}: ${text}${needed.length ? `\n${L(`Other skills call ${needed.join(', ')}, and an agent may not find it`, `Другие скиллы вызывают ${needed.join(', ')}, и агент может его не найти`)}` : ''}`);
  }
  // A changed mode changes the copies everywhere, also where the row stays the same.
  const names = new Set(refs.map(ref => parse(ref).name));
  return change({ on, what: [...names].join(', '), detail: text, goal: undefined, names }, () => refs.forEach(ref => act.setMode(ref, to === 'name')));
}

export function check(items, on) {
  const refs = items.length ? items.map(i => (isRef(i) ? i : act.skillRef(i))) : act.known();
  const results = [];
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
