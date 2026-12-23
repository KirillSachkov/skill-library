// sync: показывает план и с --apply приводит папки к тому, что записано в skills.json.
import fs from 'node:fs';
import { lock, saveLock } from '../config.mjs';
import { hash, link, real, stat } from '../files.mjs';
import { copy, remove } from '../folders.mjs';
import { inspect } from '../inspect.mjs';
import { targets } from '../packs.mjs';
import { advise, gitNote, label, table, untouched } from '../print.mjs';
import { flaws } from '../skill-file.mjs';
import { current, remember, sourceDir } from '../sources.mjs';
import { msg, states } from '../texts.mjs';

// concerns(цель, имя) сужает работу до части скиллов, без него – все.
export function sync(only, apply, concerns = () => true) {
  let planned = 0;
  let stopped = 0;
  for (const target of targets(only)) {
    if (untouched(target)) continue;
    if (!fs.existsSync(target.root)) {
      console.log(`\n${label(target)}: ${msg.projectSkipped()}`);
      continue;
    }
    const rows = inspect(target).filter(r => concerns(target, r.name));
    const todo = rows.filter(r => r.todo);
    const stop = rows.filter(r => r.stop);
    const warn = rows.filter(r => r.warn && !r.todo && !r.stop);
    planned += todo.length;
    stopped += stop.length;
    if (apply) adopt(target, rows);
    if (!todo.length && !stop.length && !warn.length) continue;
    showPlan(target, todo, stop, warn);
    if (apply) todo.forEach(row => carryOut(target, row));
  }

  if (!planned) console.log(`\n${msg.nothingToChange()}`);
  else console.log(`\n${apply ? msg.done(planned) : msg.thisIsPlan()}`);
  if (stopped) {
    console.log(msg.needDecision(stopped));
    process.exitCode = 1;
  }
}

// То, что уже стоит и совпадает, тоже принимаем под управление.
function adopt(target, rows) {
  const placed = lock.placed[target.id] ?? [];
  const matched = rows.filter(r => r.skill && ['ok', 'flawed'].includes(r.code) && !placed.includes(r.name));
  if (!matched.length) return;
  for (const r of matched) remember(r.skill.ref, current(r.skill));
  lock.placed[target.id] = [...placed, ...matched.map(r => r.name)].sort();
  saveLock();
}

function showPlan(target, todo, stop, warn) {
  const verbs = { install: msg.install(), remove: msg.remove() };
  console.log(`\n${label(target)}`);
  table([
    ...todo.map(r => [verbs[r.todo], r.name, r.state]),
    ...stop.map(r => [msg.leaveAlone(), r.name, r.state]),
    ...warn.map(r => [msg.attention(), r.name, r.state]),
  ]);
  advise([...stop, ...warn]);
  const note = todo.length && gitNote(target);
  if (note) console.log(`  ${msg.gitBefore()}: ${note}`);

  // Заодно до первой записи проверяем, что все источники на месте: sourceDir остановит программу.
  const flawed = todo
    .filter(r => r.todo === 'install' && !r.write)
    .map(r => ({ name: r.name, what: flaws(sourceDir(r.skill), r.name), advice: msg.fixFlaws() }))
    .filter(r => r.what);
  table(flawed.map(r => [msg.attention(), r.name, states.flawed(r.what)]));
  advise(flawed);
}

// После каждого скилла сохраняем учёт: прерванный sync можно просто повторить.
function carryOut(target, row) {
  if (row.write) return row.write();
  const placed = new Set(lock.placed[target.id] ?? []);
  if (row.todo === 'install') {
    install(row);
    placed.add(row.name);
  } else {
    for (const p of [...row.links.map(l => l.at), row.at]) remove(p, row.name);
    placed.delete(row.name);
  }
  lock.placed[target.id] = [...placed].sort();
  saveLock();
}

function install({ name, skill, at, links, isLink }) {
  const from = sourceDir(skill);
  const value = hash(from);
  remember(skill.ref, value);
  const connect = (to, place) => {
    if (real(place) === real(to)) return;
    remove(place, name);
    link(to, place);
  };
  if (isLink) connect(from, at);
  else if (!stat(at)?.isDirectory() || hash(at) !== value) copy(from, at, name);
  for (const l of links) if (l.use) connect(at, l.at);
}
