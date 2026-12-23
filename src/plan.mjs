// The plan as data: what sync will change, what needs a decision. The command and the panel use the same functions.
import fs from 'node:fs';
import path from 'node:path';
import { config, lock, saveLock, short } from './config.mjs';
import { digest, hash, link, real, skillAt, stat } from './files.mjs';
import { copy, linkFolders, mainFolder, remove } from './folders.mjs';
import { inspect } from './inspect.mjs';
import { targets } from './packs.mjs';
import { flaws } from './skill-file.mjs';
import { current, git, plainUrl, remember, remoteOf, sourceDir } from './sources.mjs';
import { fail } from './errors.mjs';
import { L } from './lang.mjs';
import { msg } from './texts.mjs';

export const label = target => (target.id === 'global' ? msg.global() : target.id);

// concerns(target, name) narrows the work to a part of the skills. at works in another checkout of the project.
export function plan(only, { concerns = () => true, at } = {}) {
  return targets(only).map(found => {
    const target = at ? { ...found, root: checkout(found, at) } : found;
    const exists = Boolean(target.root) && fs.existsSync(target.root);
    const rows = exists ? inspect(target).filter(r => concerns(target, r.name)) : [];
    return {
      target,
      exists,
      rows,
      todo: rows.filter(r => r.todo),
      stop: rows.filter(r => r.stop),
      warn: rows.filter(r => r.warn && !r.todo && !r.stop),
    };
  });
}

function checkout(target, at) {
  const root = real(path.resolve(at));
  if (target.id === 'global' || !root) fail(L(`No folder ${at}`, `Нет папки ${at}`));
  const [mine, theirs] = [config.projects[target.id].remote ?? remoteOf(target.root ?? ''), remoteOf(root)];
  const full = u => plainUrl(/[:]/.test(u) ? u : `https://github.com/${u}`);
  if (!mine || !theirs || full(mine) !== full(theirs))
    fail(L(`${at} is not a checkout of ${target.id}`, `${at} – не копия проекта ${target.id}`));
  return root;
}

// What the person saw. When files change afterwards the print differs, and the panel shows a fresh list instead of writing.
export function print({ target }, row) {
  const place = p => (stat(p) ? (real(p) && skillAt(p) ? hash(real(p)) : 'other') : '-');
  const now = [row.at, ...(row.links ?? []).map(l => l.at)].filter(Boolean).map(place);
  const next = row.todo === 'install' && row.skill ? safely(() => current(row.skill)) : row.todo;
  return digest([target.id, row.name, row.code, row.todo, next, ...now].join('\0'));
}
const safely = f => {
  try {
    return f();
  } catch {
    return '?';
  }
};

// Everything that will be installed must be at hand before the first write.
export function prepare(todo) {
  return todo
    .filter(r => r.todo === 'install' && !r.write)
    .map(r => ({ name: r.name, what: flaws(sourceDir(r.skill), r.name), advice: msg.fixFlaws() }))
    .filter(r => r.what);
}

// What already stands and matches is taken under control too.
export function adopt({ target, rows }) {
  const placed = lock.placed[target.id] ?? [];
  const matched = rows.filter(r => r.skill && ['ok', 'flawed'].includes(r.code) && !placed.includes(r.name));
  if (!matched.length) return;
  for (const r of matched) remember(r.skill, current(r.skill));
  lock.placed[target.id] = [...placed, ...matched.map(r => r.name)].sort();
  saveLock();
}

// The record is saved after every skill: an interrupted sync can simply be repeated.
export function carryOut(target, row) {
  if (row.write) return row.write();
  const placed = new Set(lock.placed[target.id] ?? []);
  if (row.todo === 'install') {
    install(row);
    placed.add(row.name);
  } else {
    for (const p of [...row.links.map(l => l.at), row.at]) remove(p, row.name);
    // Another computer still has the global copy: the name stays so that it is removed there too.
    // Copies in projects travel through the project's own Git.
    if (target.id !== 'global') placed.delete(row.name);
  }
  lock.placed[target.id] = [...placed].sort();
  saveLock();
}

function install({ name, skill, at, links, isLink, copies, shared }) {
  const from = sourceDir(skill);
  const value = hash(from);
  remember(skill, value);
  const connect = (to, place) => {
    if (real(place) === real(to)) return;
    remove(place, name);
    link(to, place);
  };
  if (!shared) return installApart({ name, at, links, isLink, from, value }, connect);
  if (isLink) connect(from, at);
  else if (!stat(at)?.isDirectory() || hash(at) !== value) copy(from, at, name);
  for (const l of links) {
    if (l.off) remove(l.at, name);
    if (!l.use) continue;
    if (!copies) connect(at, l.at);
    else {
      if (stat(l.dir)?.isSymbolicLink()) fs.unlinkSync(l.dir);
      if (stat(l.at)?.isSymbolicLink() || !stat(l.at) || hash(l.at) !== value) copy(from, l.at, name);
    }
  }
}

// Only for agents with folders of their own: the skill stands in those folders, the shared one stays free.
// The shared one is cleared first: an agent's link may lead through it, and then it has to be made anew.
function installApart({ name, at, links, isLink, from, value }, connect) {
  remove(at, name);
  for (const l of links) {
    if (l.off) remove(l.at, name);
    if (!l.use) continue;
    if (isLink) connect(from, l.at);
    else if (stat(l.at)?.isSymbolicLink() || !stat(l.at) || hash(l.at) !== value) copy(from, l.at, name);
  }
}

// What is not committed in the skill folders and which branch the project is on: sync writes to someone's repository.
export function gitState(target) {
  if (target.id === 'global' || !target.root) return null;
  const top = target.parent ? undefined : path.join(target.root, '.git');
  if (top && !fs.existsSync(top)) return null;
  try {
    const folders = [mainFolder(target.root), ...linkFolders(target).map(f => f.dir)].filter(p => stat(p));
    const [first, ...dirty] = git(['status', '--porcelain', '--branch', '--', ...(folders.length ? folders : ['.agents/skills'])], target.root)
      .split('\n')
      .filter(Boolean);
    const branch = first.replace(/^## (No commits yet on )?/, '').split('...')[0];
    return { branch: branch.startsWith('HEAD ') ? null : branch, dirty: dirty.map(l => l.slice(3)) };
  } catch {
    return null;
  }
}

export function gitNote(target) {
  const state = gitState(target);
  if (!state) return null;
  const notes = [];
  if (state.dirty.length) notes.push(msg.uncommitted());
  if (!state.branch) notes.push(msg.noBranch());
  else if (!['main', 'master'].includes(state.branch)) notes.push(msg.branch(state.branch));
  return notes.join(', ') || null;
}

export const pathOf = target => (target.root ? short(target.root) : null);
