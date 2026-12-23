// add и drop: меняют строку цели в памяти, показывают план и только с --apply записывают skills.json.
import fs from 'node:fs';
import path from 'node:path';
import { config, HOME, lock, saveConfig } from '../config.mjs';
import { fail } from '../errors.mjs';
import { real } from '../files.mjs';
import { expand, isRef, parse, targetId, targets } from '../packs.mjs';
import { msg } from '../texts.mjs';
import { workspaceSkills } from '../workspaces.mjs';
import { L } from '../lang.mjs';
import { sync } from './sync.mjs';

export const add = (args, apply) => edit('add', args, apply);
export const drop = (args, apply) => edit('drop', args, apply);

function edit(command, [only, ...items], apply) {
  if (!only || !items.length) fail(msg.nameTarget(command));
  config.projects ??= {};
  const id = targetId(only) ?? newProject(command, only);
  if (config.untouched?.includes(id)) fail(msg.untouchedProject(only));

  const isGlobal = id === 'global';
  const before = (isGlobal ? config.global : config.projects[id]) ?? [];
  const change = command === 'add' ? withItem : (row, item) => withoutItem(row, item, only);
  const after = items.reduce(change, before);
  if (isGlobal) config.global = after;
  else config.projects[id] = after;
  console.log(`${id}: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);

  // Глобальный набор убирает и возвращает копии в проектах, поэтому тогда смотрим все цели.
  const goal = isGlobal ? undefined : id;
  checkRead(goal);
  for (const target of targets(goal)) {
    if (!config.workspaces?.[target.id] || !fs.existsSync(target.root)) continue;
    const entries = workspaceSkills(target);
    for (const skill of [...target.want.values(), ...target.everywhere.values()])
      if (entries.has(skill.name))
        fail(L('Already supplied by a workspace', 'Уже подключено через составной проект') + ': ' + skill.name);
  }
  if (apply) saveConfig();
  // В проектах трогаем только то, что сменило уровень: остальные изменения ждут своего sync.
  const moved = movedNames(before, after);
  sync(goal, apply, isGlobal ? (target, name) => target.id === 'global' || moved.has(name) : undefined);
}

// Новый проект называют путём к его репозиторию.
function newProject(command, only) {
  const root = real(path.resolve(only)) ?? path.resolve(only);
  if (command !== 'add' || !fs.existsSync(path.join(root, '.git'))) fail(msg.newProjectByPath(only));
  const id = path.relative(HOME, root).replaceAll(path.sep, '/') || '.';
  if (path.isAbsolute(id)) fail(msg.differentDrives());
  return id;
}

function withItem(row, item) {
  const isMinus = item.startsWith('-');
  if (!isMinus && !isRef(item) && !(item in (config.packs ?? {}))) fail(msg.noPackNameSkill(item));
  // Скилл и минус на него вместе не живут: новое решение отменяет прежнее.
  const opposite = isMinus ? [item.slice(1)] : [`-${item}`];
  if (!isMinus && isRef(item)) opposite.push(`-${parse(item).name}`);
  const rest = row.filter(a => !opposite.includes(a));
  return rest.includes(item) ? rest : [...rest, item];
}

function withoutItem(row, item, only) {
  const same = a => a === item || (isRef(a) && !a.startsWith('-') && parse(a).name === item);
  const left = row.filter(a => !same(a));
  const name = isRef(item) ? parse(item).name : item;
  // Скилл приходит из пака: пак оставляем, скилл исключаем.
  const still = [...expand(left).skills.values()].some(s => s.name === name);
  if (still) return [...left, `-${name}`];
  if (left.length === row.length) fail(msg.notFromLibrary(only, item));
  return left;
}

// Чужой скилл сначала читают, потом ставят.
function checkRead(goal) {
  const skills = targets(goal).flatMap(t => [...t.want.values(), ...[...t.rivals.values()].flat()]);
  const unread = skills.find(s => s.source && !lock.sources[s.source]);
  if (unread) fail(msg.readSourceFirst(unread.source, unread.ref));
}

function movedNames(before, after) {
  const had = expand(before).skills;
  const has = expand(after).skills;
  const moved = [...had.values(), ...has.values()].filter(s => had.has(s.ref) !== has.has(s.ref));
  return new Set(moved.map(s => s.name));
}
