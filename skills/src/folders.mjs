// Папки скиллов в проекте и дома: где их ждут агенты и что там можно менять.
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

// Папки, куда клиенту нужны ссылки: своя папка из clients.mjs или folders в skills.json.
// Остальные читают .agents/skills сами.
export function linkFolders(target) {
  const level = target.id === 'global' ? 'global' : 'project';
  const relative = id => {
    const custom = config.folders?.[id];
    if (!custom) return folderOf(id);
    return typeof custom === 'string' ? custom : custom[level];
  };
  const folders = AGENTS.map(agent => ({ agent, rel: relative(agent), use: true })).filter(f => f.rel);
  // .claude/skills смотрим всегда: там бывают скиллы, поставленные руками.
  if (!AGENTS.includes('claude-code')) {
    folders.push({ agent: 'claude-code', rel: folderOf('claude-code'), use: false });
  }
  return folders
    .map(f => ({ ...f, dir: path.resolve(target.root, f.rel) }))
    .filter(f => {
      if (!inside(f.dir, target.root)) fail(msg.folderOutside(f.agent));
      return f.dir !== mainFolder(target.root);
    });
}

// Что можно убрать без потерь: ссылку или копию версии, которая есть в библиотеке или у автора.
export function removable(p, name) {
  const s = stat(p);
  if (!s || brokenLink(p)) return true;
  const isLink = s.isSymbolicLink();
  if (!isLink && (!s.isDirectory() || inside(real(p), LIB) || stat(path.join(p, '.git')))) return false;
  const versions = Object.entries(lock.skills).flatMap(([ref, list]) =>
    parse(ref).name === name ? list : [],
  );
  return real(p) === real(ownDir(name)) || versions.includes(hash(real(p)));
}

export function remove(p, name) {
  if (!removable(p, name)) fail(msg.notDeleting(p));
  if (stat(p)?.isSymbolicLink()) fs.unlinkSync(p);
  else fs.rmSync(p, { recursive: true, force: true });
}

// Копия готовится рядом и встаёт на место целиком.
export function copy(from, to, name) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const next = fs.mkdtempSync(path.join(path.dirname(to), '.skill-'));
  try {
    fs.cpSync(from, next, { recursive: true, verbatimSymlinks: true });
    remove(to, name);
    fs.renameSync(next, to);
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
  }
}
