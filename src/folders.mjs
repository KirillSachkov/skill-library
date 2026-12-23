// Skill folders of a project and of the home folder: where agents expect skills and what may change there.
import fs from 'node:fs';
import path from 'node:path';
import { folderOf } from './clients.mjs';
import { AGENTS, config, LIB, lock } from './config.mjs';
import { fail } from './errors.mjs';
import { brokenLink, hash, inside, real, stat } from './files.mjs';
import { parse } from './packs.mjs';
import { msg } from './texts.mjs';

export const mainFolder = root => path.join(root, '.agents', 'skills');
export const ownDir = name => path.join(LIB, 'own', name);

// Folders where an agent needs links: its own from agents.json or "folders" in skills.json.
// The other agents read .agents/skills themselves.
export function linkFolders(target) {
  const level = target.id === 'global' ? 'global' : 'project';
  const relative = id => {
    const custom = config.folders?.[id];
    if (!custom) return folderOf(id, level);
    return typeof custom === 'string' ? custom : custom[level];
  };
  const folders = AGENTS.map(agent => ({ agent, rel: relative(agent), use: true })).filter(f => f.rel);
  // .claude/skills is always looked at: people put skills there by hand.
  if (!AGENTS.includes('claude-code')) {
    folders.push({ agent: 'claude-code', rel: folderOf('claude-code', level), use: false });
  }
  return folders
    .map(f => ({ ...f, dir: path.resolve(target.root, f.rel) }))
    .filter(f => {
      if (!inside(f.dir, target.root)) fail(msg.folderOutside(f.agent));
      return f.dir !== mainFolder(target.root);
    });
}

// A link into the own/ folder of a library, also of the previous one after a move: the original stays there.
export function leadsToLibrary(p, name) {
  const own = path.dirname(real(p));
  return path.basename(real(p)) === name && path.basename(own) === 'own' && Boolean(stat(path.join(own, '..', 'skills.json')));
}

// What can go without a loss: a link or a copy of a version that the library or the author has.
export function removable(p, name) {
  const s = stat(p);
  if (!s || brokenLink(p)) return true;
  const isLink = s.isSymbolicLink();
  if (!isLink && (!s.isDirectory() || inside(real(p), LIB) || stat(path.join(p, '.git')))) return false;
  const versions = Object.entries(lock.skills).flatMap(([ref, list]) => (parse(ref).name === name ? list : []));
  return real(p) === real(ownDir(name)) || (isLink && leadsToLibrary(p, name)) || versions.includes(hash(real(p)));
}

export function remove(p, name) {
  if (!removable(p, name)) fail(msg.notDeleting(p));
  if (stat(p)?.isSymbolicLink()) fs.unlinkSync(p);
  else fs.rmSync(p, { recursive: true, force: true });
}

// The copy is prepared next to its place and moves in whole.
export function copy(from, to, name) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const next = fs.mkdtempSync(path.join(path.dirname(to), '.skill-'));
  try {
    const filter = f => !['__pycache__', '.DS_Store', '.git'].includes(path.basename(f));
    fs.cpSync(from, next, { recursive: true, verbatimSymlinks: true, filter });
    fs.chmodSync(next, 0o755);
    remove(to, name);
    fs.renameSync(next, to);
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
  }
}
