// Skill folders of a project and of the home folder: where agents expect skills and what may change there.
import fs from 'node:fs';
import path from 'node:path';
import { folderOf } from './clients.mjs';
import { AGENTS, config, isFlat, LIB, lock, saveLock } from './config.mjs';
import { fail } from './errors.mjs';
import { brokenLink, hash, inside, link, move, real, skillAt, stat } from './files.mjs';
import { OWN, parse } from './packs.mjs';
import { msg } from './texts.mjs';

export const mainFolder = root => (isFlat(root) ? root : path.join(root, '.agents', 'skills'));
export const ownDir = name => path.join(LIB, OWN, name);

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

// A link to an original in a library, also in the previous one after a move: the original stays there.
export function leadsToLibrary(p, name) {
  const own = path.dirname(real(p));
  return path.basename(real(p)) === name && [OWN, 'own'].includes(path.basename(own)) && Boolean(stat(path.join(own, '..', 'skills.json')));
}

// The library itself, apart from the flat folders inside it: what stands there was installed.
export const inLibrary = p => inside(real(p), LIB) && !isFlat(path.dirname(p));

// What can go without a loss: a link or a copy of a version that the library or the author has.
export function removable(p, name) {
  const s = stat(p);
  if (!s || brokenLink(p)) return true;
  const isLink = s.isSymbolicLink();
  if (!isLink && (!s.isDirectory() || inLibrary(p) || stat(path.join(p, '.git')))) return false;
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

// --- A skill that lives in the project itself

// Different skill folders of a target, the shared one first. An agent's folder may be one link to the shared one.
export function dirsOf(target) {
  const main = mainFolder(target.root);
  const others = linkFolders(target).map(f => f.dir).filter(dir => !real(dir) || real(dir) !== real(main));
  return [main, ...new Set(others)];
}
export function unlinkAll(target, name) {
  for (const p of dirsOf(target).map(dir => path.join(dir, name))) if (stat(p)?.isSymbolicLink()) fs.unlinkSync(p);
}

// Which version of a project's skill the program copied to the agents' folders, when the project keeps copies there.
export function copied(id, name, value) {
  const key = `${id}:${name}`;
  if (value === undefined) return lock.copied?.[key];
  lock.copied = { ...lock.copied, [key]: value };
  if (value === null) delete lock.copied[key];
}

// How an agent's folder stands to the shared one: 'ok', 'connect' or 'differs'.
export function connection(target, name, folder) {
  const [main, at] = [path.join(mainFolder(target.root), name), path.join(folder.dir, name)];
  if (!skillAt(main)) return 'connect';
  const isLink = stat(folder.dir)?.isSymbolicLink() || stat(at)?.isSymbolicLink();
  if (!skillAt(at)) return stat(at) && !brokenLink(at) ? 'differs' : 'connect';
  if (isLink) return target.copies ? 'connect' : 'ok';
  const known = copied(target.id, name);
  const now = hash(at);
  if (!target.copies) return known && known === now ? 'connect' : 'ok';
  if (now === hash(main)) return 'ok';
  return known === now ? 'connect' : 'differs';
}

// The shared folder holds the files, the agents' folders lead to it or hold copies.
export function connect(target, name) {
  const main = path.join(mainFolder(target.root), name);
  const folders = linkFolders(target).filter(f => f.use);
  if (!stat(main)) {
    const from = linkFolders(target).map(f => path.join(f.dir, name)).find(p => skillAt(p) && !stat(p).isSymbolicLink());
    if (!from) return;
    move(from, main);
  }
  for (const f of folders) {
    if (connection(target, name, f) !== 'connect') continue;
    const at = path.join(f.dir, name);
    if (target.copies && stat(f.dir)?.isSymbolicLink()) fs.unlinkSync(f.dir);
    if (stat(at)) fs.rmSync(at, { recursive: true });
    if (target.copies) fs.cpSync(main, at, { recursive: true, verbatimSymlinks: true });
    else link(main, at);
  }
  if (target.copies || copied(target.id, name)) {
    copied(target.id, name, target.copies ? hash(main) : null);
    saveLock();
  }
}
