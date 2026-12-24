// Skill folders of a project and of the home folder: where agents expect skills and what may change there.
import fs from 'node:fs';
import path from 'node:path';
import { folderOf } from './clients.mjs';
import { AGENTS, config, isFlat, LIB } from './config.mjs';
import { fail } from './errors.mjs';
import { brokenLink, hash, inside, real, stat } from './files.mjs';
import { knows, OWN } from './store.mjs';
import { msg } from './texts.mjs';

export const mainFolder = root => (isFlat(root) ? root : path.join(root, '.agents', 'skills'));

// The agent's own folder: from "folders" in skills.json or from agents.json. Without one it reads .agents/skills.
export function ownFolder(agent, level) {
  const custom = config.folders?.[agent];
  if (!custom) return folderOf(agent, level);
  return typeof custom === 'string' ? custom : custom[level];
}
const levelOf = target => (target.id === 'global' ? 'global' : 'project');

// Folders where an agent needs links. The other agents read .agents/skills themselves.
export function linkFolders(target) {
  if (isFlat(target.root)) return [];
  const level = levelOf(target);
  const folders = AGENTS.map(agent => ({ agent, rel: ownFolder(agent, level), use: true })).filter(f => f.rel);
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

// "only" in skills.json: which agents get the skill. Agents that read one folder cannot be told apart,
// so all of them together are called "shared".
export const SHARED = 'shared';
export function meant(ref, target) {
  const list = isFlat(target.root) ? null : config.only?.[ref];
  if (!list) return { shared: true, agent: () => true };
  const level = levelOf(target);
  const shared = list.some(id => id === SHARED || !ownFolder(id, level));
  return { shared, agent: id => (ownFolder(id, level) ? list.includes(id) : shared) };
}
// Connected agents grouped by the folder they read.
export const readers = () => {
  const alone = AGENTS.filter(id => ownFolder(id, 'project') || ownFolder(id, 'global'));
  const together = AGENTS.filter(id => !alone.includes(id));
  return [...(together.length ? [{ id: SHARED, agents: together }] : []), ...alone.map(id => ({ id, agents: [id] }))];
};

// A link to a skill of a library, also of the previous one after a move: the skill stays there.
export function leadsToLibrary(p, name) {
  const own = path.dirname(real(p));
  return path.basename(real(p)).split('@')[0] === name && [OWN, 'own'].includes(path.basename(own)) && Boolean(stat(path.join(own, '..', 'skills.json')));
}

// The library itself, apart from the flat folders inside it: what stands there was installed.
export const inLibrary = p => inside(real(p), LIB) && !isFlat(path.dirname(p));

// What can go without a loss: a link or a copy of a text that the library has or had.
export function removable(p, name) {
  const s = stat(p);
  if (!s || brokenLink(p)) return true;
  const isLink = s.isSymbolicLink();
  if (!isLink && (!s.isDirectory() || inLibrary(p) || stat(path.join(p, '.git')))) return false;
  return (isLink && leadsToLibrary(p, name)) || knows(name, hash(real(p)));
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

// Different skill folders of a target, the shared one first. An agent's folder may be one link to the shared one.
export function dirsOf(target) {
  const main = mainFolder(target.root);
  const others = linkFolders(target).map(f => f.dir).filter(dir => !real(dir) || real(dir) !== real(main));
  return [main, ...new Set(others)];
}
