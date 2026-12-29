// The plan as data: what sync will change, what needs a decision. The command and the panel use the same functions.
import fs from 'node:fs';
import path from 'node:path';
import { config, short } from './config.mjs';
import { digest, hash, link, real, skillAt, stat } from './files.mjs';
import { copy, remove } from './folders.mjs';
import { inspect } from './inspect.mjs';
import * as marks from './marks.mjs';
import { targets } from './packs.mjs';
import { flaws } from './skill-file.mjs';
import { plainUrl, remoteOf } from './sources.mjs';
import { current, draft, has, isCurrent, layFiles, ownDir, sameVersion, sourceDir } from './store.mjs';
import { fail } from './errors.mjs';
import { L } from './lang.mjs';
import { msg } from './texts.mjs';

export { gitNote, gitState } from './project-git.mjs';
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
  const next = row.todo === 'install' && row.skill && has(row.skill.ref) ? current(row.skill.ref) : row.take ? hash(row.take.dir) : row.todo;
  return digest([target.id, row.name, row.code, row.todo, next, ...now].join('\0'));
}

// Everything that will be installed must be at hand before the first write.
export function prepare(todo) {
  return todo
    .filter(r => r.todo === 'install' && !r.write)
    .map(r => ({ name: r.name, what: flaws(sourceDir(r.skill.ref), r.name), advice: msg.fixFlaws() }))
    .filter(r => r.what);
}

// What stands and matches gets its mark too, so that a later edit of it is noticed.
export function unmarked({ target, rows }) {
  const known = target.root ? marks.read(target.root) : new Map();
  return rows.filter(r => {
    if (!r.skill || r.isLink || !['ok', 'flawed'].includes(r.code)) return false;
    const m = known.get(r.name);
    return m?.key !== r.skill.ref || !sameVersion(m.version, current(r.skill.ref));
  });
}
export function markAll(place) {
  const list = unmarked(place);
  if (!list.length) return;
  const all = marks.read(place.target.root);
  for (const r of list) all.set(r.name, { key: r.skill.ref, version: current(r.skill.ref) });
  marks.write(place.target.root, all);
}

// The mark is written after every skill: an interrupted sync can simply be repeated.
export function carryOut(target, row) {
  if (row.write) return row.write();
  for (const { missing, from, at } of row.fill ?? []) layFiles(missing, from, at);
  if (row.todo === 'install') install(row);
  else for (const p of [...row.links.map(l => l.at), row.at]) remove(p, row.name);
  if (row.isLink) return;
  const stands = row.todo === 'install';
  if (stands || marks.read(target.root).has(row.name)) marks.set(target.root, row.name, stands ? { key: row.skill.ref, version: current(row.skill.ref) } : null);
}

function install({ name, skill, at, links, isLink, copies, shared, keep: only = [] }) {
  // One of these copies may go before another is written.
  const keep = only.map(k => ({ ...k, from: draft(name, k.from) }));
  const from = isLink ? ownDir(skill.ref) : sourceDir(skill.ref);
  const fresh = p => isCurrent(skill.ref, hash(p));
  const connect = (to, place) => {
    if (stat(place)?.isSymbolicLink() && real(place) === real(to)) return;
    remove(place, name);
    link(to, place);
  };
  if (!shared) return installApart({ name, at, links, isLink, from, fresh, keep }, connect);
  if (isLink) connect(from, at);
  else if (!stat(at)?.isDirectory() || !fresh(at)) copy(from, at, name, keep);
  for (const l of links) {
    if (l.off) remove(l.at, name);
    if (!l.use) continue;
    if (!copies) {
      if (real(l.at) !== real(at)) connect(at, l.at);
    } else {
      if (stat(l.dir)?.isSymbolicLink()) fs.unlinkSync(l.dir);
      if (stat(l.at)?.isSymbolicLink() || !stat(l.at) || !fresh(l.at)) copy(from, l.at, name, keep);
    }
  }
}

// Only for agents with folders of their own: the skill stands in those folders, the shared one stays free.
// The shared one is cleared first: an agent's link may lead through it, and then it has to be made anew.
function installApart({ name, at, links, isLink, from, fresh, keep }, connect) {
  remove(at, name);
  for (const l of links) {
    if (l.off) remove(l.at, name);
    if (!l.use) continue;
    if (isLink) connect(from, l.at);
    else if (stat(l.at)?.isSymbolicLink() || !stat(l.at) || !fresh(l.at)) copy(from, l.at, name, keep);
  }
}

export const pathOf = target => (target.root ? short(target.root) : null);
