// Skills that live in one project or were put into a global folder past the library.
// The files stay where they are, in the project's Git. The library records them (projects.<id>.own) and manages them.
import fs from 'node:fs';
import path from 'node:path';
import { managed, takeName } from './actions.mjs';
import { config, device, lock } from './config.mjs';
import { fail } from './errors.mjs';
import { files, hash, move, real, skillAt, stat } from './files.mjs';
import { connect, copied, dirsOf, ownDir, unlinkAll } from './folders.mjs';
import { inspect } from './inspect.mjs';
import { L } from './lang.mjs';
import { targetId, targets } from './packs.mjs';
import { rename as renameFile, setManual } from './skill-file.mjs';
import { authored } from './sources.mjs';
import * as trash from './trash.mjs';

const target = id => targets(id)[0];
const rows = t => (t.root && stat(t.root) ? inspect(t).filter(r => r.local) : []);
export const localsOf = id => rows(target(id));
export const foundIn = id => localsOf(id).filter(r => r.found).map(r => r.name);
export const refOf = ({ id, name }) => `${id}:${name}`;

// "project:skill", or a bare name when only one place has it. Returns null for everything else.
export function find(item) {
  const cut = item.indexOf(':');
  const id = cut > 0 ? targetId(item.slice(0, cut)) : undefined;
  const name = id ? item.slice(cut + 1) : item;
  if (!id && /[/@:\\]/.test(item)) return null;
  const same = targets(id).flatMap(t => {
    if (rows(t).some(r => r.name === name)) return [{ id: t.id, name }];
    return config.projects[t.id]?.own?.includes(name) ? [{ id: t.id, name, lost: true }] : [];
  });
  if (same.length > 1)
    fail(L(`${name} lives in several places: ${same.map(refOf).join(', ')}`, `${name} живёт в нескольких местах: ${same.map(refOf).join(', ')}`));
  if (id && !same.length) fail(L(`${id} has no skill ${name} of its own`, `В ${id} нет своего скилла ${name}`));
  return same[0] ?? null;
}

const placesOf = ({ id, name }) => dirsOf(target(id)).map(dir => path.join(dir, name));
export function dirOf(it) {
  const all = placesOf(it).filter(skillAt);
  return all.find(p => !stat(p).isSymbolicLink()) ?? all[0] ?? fail(L(`${refOf(it)}: its files are gone`, `${refOf(it)}: файлов нет на месте`));
}

// --- The record

export function keep(id, names) {
  if (id === 'global') device.kept = [...new Set([...(device.kept ?? []), ...names])].sort();
  else if (names.length) config.projects[id].own = [...new Set([...(config.projects[id].own ?? []), ...names])].sort();
}
export function forget({ id, name }) {
  const left = (id === 'global' ? device.kept : config.projects[id].own)?.filter(n => n !== name);
  if (id === 'global') device.kept = left;
  else if (left?.length) config.projects[id].own = left;
  else delete config.projects[id].own;
  copied(id, name, null);
}

// --- Changes: these functions move folders

// Frees every place of the skill except the one that is moved. A different version goes to the trash, equal copies just go.
function clear(it, from) {
  const value = hash(from);
  unlinkAll(target(it.id), it.name);
  for (const p of placesOf(it)) {
    if (p === from || !stat(p)) continue;
    if (stat(p).isDirectory() && hash(p) === value) fs.rmSync(p, { recursive: true });
    else trash.put({ name: it.name, copy: true, target: it.id }, p);
  }
}

// Other projects may take the skill from this one: then its name and place belong to them too.
function onlyHere(it) {
  managed(it.id);
  if (it.id !== 'global' && authored(target(it.id).root, it.name))
    fail(L(`${it.name} is an original: other projects take it from ${it.id}. Change it there by hand`, `${it.name} – оригинал, его берут другие проекты из ${it.id}. Меняй его там вручную`));
}
// A link to a folder of another program: its files are not ours to move.
function realDir(it) {
  const at = dirOf(it);
  if (stat(at).isSymbolicLink()) fail(L(`${it.name} is a link to ${real(at)}: change it there`, `${it.name} – ссылка на ${real(at)}: меняй его там`));
  return at;
}

export function rename(it, to) {
  onlyHere(it);
  takeName(it.id, to);
  const from = realDir(it);
  const recorded = it.id === 'global' ? device.kept?.includes(it.name) : config.projects[it.id].own?.includes(it.name);
  clear(it, from);
  const at = path.join(path.dirname(from), to);
  move(from, at);
  renameFile(at, to);
  forget(it);
  if (recorded || it.id !== 'global') keep(it.id, [to]);
  connect(target(it.id), to);
  const word = new RegExp(`(^|[^\\w-])${it.name}([^\\w-]|$)`);
  return localsOf(it.id).flatMap(r => {
    const dir = dirOf({ id: it.id, name: r.name });
    return files(dir).flatMap(f => {
      const body = fs.readFileSync(path.join(dir, f));
      return body.includes(0) ? [] : body.toString('utf8').split('\n').flatMap((l, i) => (word.test(l) ? [`${r.name}/${f}:${i + 1}`] : []));
    });
  });
}

export function setMode(it, byName) {
  managed(it.id);
  const dir = realDir(it);
  // The agents' copies that match now follow the change.
  if (config.projects[it.id]?.copies) copied(it.id, it.name, hash(dir));
  setManual(dir, byName);
  if (config.projects[it.id]?.copies) connect(target(it.id), it.name);
}

export function remove(it) {
  managed(it.id);
  if (it.lost) return forget(it);
  onlyHere(it);
  const at = dirOf(it);
  const recorded = it.id === 'global' ? device.kept?.includes(it.name) : config.projects[it.id].own?.includes(it.name);
  const about = { name: it.name, local: true, target: it.id, recorded };
  if (stat(at).isSymbolicLink()) {
    const to = real(at);
    unlinkAll(target(it.id), it.name);
    trash.put({ ...about, link: to });
  } else {
    clear(it, at);
    trash.put(about, at);
  }
  forget(it);
}
export function restore(entry) {
  const t = target(entry.target);
  if (!t.root || !stat(t.root)) fail(L('The project is not on this computer', 'Проекта нет на этом компьютере'));
  takeName(entry.target, entry.name);
  const at = path.join(dirsOf(t)[0], entry.name);
  if (entry.link) {
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.symlinkSync(entry.link, at, 'junction');
  } else move(trash.folderOf(entry), at);
  if (entry.recorded) keep(entry.target, [entry.name]);
  connect(target(entry.target), entry.name);
  trash.drop(entry.id);
  return entry;
}

// The skill leaves one project and lives in another.
export function moveTo(it, id) {
  onlyHere(it);
  if (it.id === id) fail(L(`${it.name} already lives in ${id}`, `${it.name} уже живёт в ${id}`));
  takeName(id, it.name);
  const from = realDir(it);
  clear(it, from);
  move(from, path.join(dirsOf(target(id))[0], it.name));
  forget(it);
  keep(id, [it.name]);
  connect(target(id), it.name);
}
// Your own skill leaves the library: the only project that uses it becomes its home.
export function settleIn(name, id) {
  const at = path.join(dirsOf(target(managed(id)))[0], name);
  const from = ownDir(name);
  if (stat(at)?.isSymbolicLink()) fs.unlinkSync(at);
  if (!stat(at)) fs.cpSync(from, at, { recursive: true, verbatimSymlinks: true });
  else if (hash(at) !== hash(from)) fail(L(`${id} has an edited copy of ${name}: skl settle ${id} ${name}`, `В ${id} лежит изменённая копия ${name}: skl settle ${id} ${name}`));
  lock.placed[id] = (lock.placed[id] ?? []).filter(n => n !== name);
}
