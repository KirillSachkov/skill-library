// This computer: create a library, connect an existing one, move it, leave.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { knownSource } from './authors.mjs';
import { ALL, alsoOf, detected, folderOf } from './clients.mjs';
import * as cfg from './config.mjs';
import { fail } from './errors.mjs';
import { hash, inside, link, names, real, skillAt, stat, writeJson } from './files.mjs';
import { linkFolders, mainFolder } from './folders.mjs';
import { L } from './lang.mjs';
import { keepEverything, migrate, moveOwn } from './migrate.mjs';
import { targets } from './packs.mjs';
import { git, plainUrl, remoteOf, url } from './sources.mjs';
import { draft, forgetTexts, OWN, ownDir, stage, writeStaged } from './store.mjs';

export const PACKAGE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// The managing skill: it teaches the agents to use the program.
export const MANAGER = 'skill-library';
const BUNDLED = path.join(PACKAGE, 'skill', MANAGER);
export const packageVersion = () => cfg.readJson(path.join(PACKAGE, 'package.json')).version;

export const defaultFolder = () => path.join(cfg.USER, 'skill-library');
export const findAgents = () => {
  const found = detected(cfg.USER);
  return found.length ? found : ['claude-code'];
};
export function checkAgents(list) {
  const odd = list.filter(id => !ALL.includes(id) && !cfg.config?.folders?.[id]);
  if (odd.length) fail(L(`Unknown agent: ${odd.join(', ')}. List: skl agents --all`, `Незнакомый агент: ${odd.join(', ')}. Список: skl agents --all`));
  return list;
}

// What already stands globally. The program takes none of it without a request.
export function standing() {
  const seen = new Map();
  const folders = [mainFolder(cfg.USER), ...['.claude/skills', ...ALL.map(id => alsoOf(id, 'global')).filter(Boolean)].map(rel => path.join(cfg.USER, rel))];
  for (const dir of folders)
    for (const name of names(dir)) {
      const at = path.join(dir, name);
      const s = seen.get(name) ?? { name, source: knownSource(cfg.USER, name), texts: new Set(), folders: [] };
      if (skillAt(at)) s.texts.add(hash(real(at)));
      s.folders.push(cfg.short(dir));
      seen.set(name, s);
    }
  return [...seen.values()].map(({ texts, ...s }) => ({ ...s, texts: texts.size }));
}

// --- Create

export function create(folder, agents) {
  const at = path.resolve(folder);
  if (fs.existsSync(path.join(at, 'skills.json'))) fail(L(`${at} already holds a library: skl connect ${at}`, `В ${at} уже есть библиотека: skl connect ${at}`));
  if (fs.existsSync(at) && fs.readdirSync(at).some(n => !n.startsWith('.')))
    fail(L(`${at} is not empty, name a new folder`, `${at} – папка не пустая, назови новую`));
  fs.mkdirSync(at, { recursive: true });
  writeJson(path.join(at, 'skills.json'), { version: cfg.VERSION, global: [MANAGER], packs: {}, projects: {} });
  // The program itself puts this skill here.
  writeJson(path.join(at, 'skills.lock.json'), { ...cfg.emptyLock(), versions: { [MANAGER]: [hash(BUNDLED)] } });
  fs.writeFileSync(path.join(at, '.gitattributes'), '* text=auto eol=lf\n');
  fs.cpSync(BUNDLED, path.join(at, OWN, MANAGER), { recursive: true });
  let inGit = true;
  try {
    git(['rev-parse', '--show-toplevel'], at);
  } catch {
    inGit = false;
  }
  if (!inGit) git(['init', '-q'], at);
  register(at, agents);
}

function register(at, agents) {
  cfg.saveDevice({ library: real(at), agents: checkAgents(agents), left: undefined });
  cfg.open();
}

// The managing skill travels with the program: an untouched older copy is replaced with the current one.
export function refreshOwnSkill() {
  const at = ownDir(MANAGER);
  if (!skillAt(at) || stat(at).isSymbolicLink()) return false;
  const now = hash(at);
  if (now === hash(BUNDLED)) return false;
  const shipped = cfg.readJson(path.join(PACKAGE, 'skill', 'shipped.json'));
  if (!shipped.includes(now)) return false;
  stage(MANAGER, draft(MANAGER, BUNDLED));
  writeStaged();
  cfg.saveLock();
  return true;
}

// --- Connect a library that exists

export const isFolder = where => /^([.~]|\/|[a-z]:[\\/])/i.test(where) || fs.existsSync(where);
export function connect(where, { to, agents }) {
  let at = path.resolve(where.replace(/^~(?=\/)/, cfg.USER));
  if (!isFolder(where)) {
    const address = where.includes('://') || where.includes('@') ? where : url(where);
    at = path.resolve((to ?? defaultFolder()).replace(/^~(?=\/|$)/, cfg.USER));
    // The program writes LF; with CRLF from Git on Windows a pull would see edits that are not there.
    if (!fs.existsSync(at) || !fs.readdirSync(at).length) {
      git(['clone', '-q', '-c', 'core.autocrlf=false', address, at], undefined, 600000);
      forgetTexts();
    }
    else if (plainUrl(remoteOf(at) ?? '') !== plainUrl(address)) fail(L(`${at} exists and is another repository. Add --to <folder>`, `${at} уже есть, и это другой репозиторий. Добавь --to <папка>`));
  }
  // The library may lie in the repository root or in its skills folder.
  const lib = [at, path.join(at, 'skills')].find(p => fs.existsSync(path.join(p, 'skills.json')));
  if (!lib) fail(L(`No skills.json in ${at}`, `В ${at} нет skills.json`));
  move(lib, agents);
  return cfg.LIB;
}

// The library moved, or has the previous format.
export function move(folder, agents) {
  const at = real(path.resolve(folder));
  if (!at || !fs.existsSync(path.join(at, 'skills.json'))) fail(L(`No skills.json in ${folder}`, `В ${folder} нет skills.json`));
  const old = isOld(at);
  if (old) {
    const next = migrate(at);
    moveOwn(at);
    cfg.saveDevice({ projects: { ...cfg.device.projects, ...next.projects }, agents: agents ?? cfg.device.agents ?? next.agents });
    keepEverything(at, next);
  }
  register(at, agents ?? cfg.device.agents ?? findAgents());
  if (old) relink();
  return old;
}
export const isOld = at => (cfg.readJson(path.join(at, 'skills.json')).version ?? 1) < cfg.VERSION;

// Links to own/ of this library lead to skills/ at once: the agents must not lose a skill in between.
function relink() {
  const before = path.join(cfg.LIB, 'own');
  const lead = p => path.resolve(path.dirname(p), fs.readlinkSync(p));
  for (const t of targets()) {
    if (!t.root || !fs.existsSync(t.root)) continue;
    for (const dir of [mainFolder(t.root), ...linkFolders(t).map(f => f.dir)]) {
      if (stat(dir)?.isSymbolicLink() && lead(dir) === before) replaceLink(dir, path.dirname(ownDir('x')));
      if (!real(dir)) continue;
      for (const name of fs.readdirSync(dir)) {
        const at = path.join(real(dir), name);
        if (stat(at).isSymbolicLink() && path.dirname(lead(at)) === before && skillAt(ownDir(path.basename(lead(at))))) replaceLink(at, ownDir(path.basename(lead(at))));
      }
    }
  }
}
function replaceLink(at, to) {
  fs.unlinkSync(at);
  link(to, at);
}

// --- Projects on this computer

const IGNORED = new Set(['node_modules', 'Library', 'vendor', 'dist', 'build', 'target']);
function repositories(dir, depth = 5) {
  if (!depth || !stat(dir)?.isDirectory()) return [];
  // A worktree has a .git file instead of a folder, and it is not the main copy.
  if (stat(path.join(dir, '.git'))?.isDirectory()) return [dir];
  let list = [];
  try {
    list = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return list
    .filter(e => e.isDirectory() && !e.name.startsWith('.') && !IGNORED.has(e.name))
    .flatMap(e => repositories(path.join(dir, e.name), depth - 1));
}

// Finds projects from skills.json by their remote address in the named folders.
export function findProjects(folders) {
  const wanted = Object.entries(cfg.config.projects).filter(([name, p]) => p.remote && !cfg.rootOf(name));
  const full = r => plainUrl(/:/.test(r) ? r : `https://github.com/${r}`);
  const repos = folders.flatMap(f => repositories(path.resolve(f.replace(/^~(?=\/|$)/, cfg.USER)))).map(at => ({ at, remote: plainUrl(remoteOf(at) ?? '') }));
  const found = {};
  const several = {};
  for (const [name, p] of wanted) {
    const same = repos.filter(r => r.remote === full(p.remote)).map(r => real(r.at));
    if (same.length === 1) found[name] = same[0];
    else if (same.length) several[name] = same;
  }
  const absent = Object.keys(cfg.config.projects).filter(n => !cfg.rootOf(n) && !found[n] && !several[n] && !cfg.config.projects[n].in);
  return { found, several, absent };
}
export function place(name, folder) {
  const project = cfg.config.projects[name] ?? fail(L(`No project ${name}`, `Нет проекта ${name}`));
  const at = real(path.resolve(folder)) ?? fail(L(`No folder ${folder}`, `Нет папки ${folder}`));
  const remote = remoteOf(at);
  const full = r => plainUrl(/:/.test(r) ? r : `https://github.com/${r}`);
  if (project.remote && (!remote || full(project.remote) !== full(remote)))
    fail(L(`${at} is not ${project.remote}`, `${at} – не ${project.remote}`));
  cfg.saveDevice({ projects: { ...cfg.device.projects, [name]: at }, skip: cfg.device.skip?.filter(n => n !== name) });
}

// --- Leave: links to the library become copies, everything keeps working without the program

export function links() {
  const found = [];
  for (const t of targets()) {
    // A flat folder inside the library stays with it.
    if (!t.root || !fs.existsSync(t.root) || inside(t.root, cfg.LIB)) continue;
    const main = mainFolder(t.root);
    for (const dir of [main, ...linkFolders(t).map(f => f.dir)])
      for (const name of names(dir)) {
        const at = path.join(dir, name);
        if (stat(at).isSymbolicLink() && real(at) && inside(real(at), cfg.LIB)) found.push({ at, main: path.join(main, name), manager: t.id === 'global' && name === MANAGER });
      }
  }
  return found;
}
// The computer remembers its agents and projects, so a library that comes back finds everything in place.
// The managing skill goes: without the library it would call a command that has nothing to manage.
export function leave() {
  const list = links();
  const left = { library: cfg.LIB, remote: remoteOf(cfg.LIB)?.replace(/^(https?:\/\/)[^@/]+@/, '$1') };
  for (const { at, main, manager } of list) {
    const from = real(at);
    fs.unlinkSync(at);
    if (manager) continue;
    // The shared folder comes first and gets the copy, an agent's own folder leads to it.
    if (at !== main && skillAt(main)) link(main, at);
    else fs.cpSync(from, at, { recursive: true, verbatimSymlinks: true });
  }
  cfg.saveDevice({ library: undefined, left });
  return list;
}

// The library folder was deleted first. Its skills.json is gone too, so all known places of agents are looked at.
export function deadLinks() {
  const lib = cfg.device.library;
  const places = [[cfg.USER, 'global'], ...Object.values(cfg.device.projects ?? {}).map(root => [root, 'project'])];
  const dirs = places.flatMap(([root, level]) => [mainFolder(root), ...ALL.map(id => folderOf(id, level)).filter(Boolean).map(rel => path.join(root, rel))]);
  const seen = new Map();
  for (const dir of new Set(dirs.map(real).filter(Boolean)))
    for (const name of fs.readdirSync(dir)) {
      const at = path.join(dir, name);
      if (stat(at)?.isSymbolicLink() && !real(at)) seen.set(at, path.resolve(dir, fs.readlinkSync(at)));
    }
  // An agent's link leads to the shared folder, and that one to the library.
  const dead = at => inside(seen.get(at), lib) || (seen.has(seen.get(at)) && dead(seen.get(at)));
  return [...seen.keys()].filter(dead);
}
export function leaveGone() {
  const list = deadLinks();
  list.forEach(at => fs.unlinkSync(at));
  cfg.saveDevice({ library: undefined, left: { library: cfg.device.library } });
  return list;
}

// Where things are, for a person.
export const storage = () => [
  ...(cfg.device.library ? [{ id: 'library', at: cfg.device.library, what: L('all skills and what stands where', 'все скиллы и что где стоит') }] : []),
  { id: 'global', at: path.join(cfg.USER, '.agents', 'skills'), what: L('global skills; other agents have links to them', 'глобальные скиллы; у остальных агентов ссылки на них') },
  { id: 'project', at: null, path: L('<project>/.agents/skills', '<проект>/.agents/skills'), what: L('the copies a project uses, in its own Git', 'копии скиллов проекта, в его Git') },
  { id: 'settings', at: cfg.DEVICE_DIR, what: L('settings of this computer, journal, trash', 'настройки этого компьютера, журнал, корзина') },
  { id: 'cache', at: cfg.CACHE_DIR, what: L('downloaded repositories, earlier texts and the counted loads, may be deleted', 'скачанные репозитории, прежние тексты и посчитанные загрузки, можно удалить') },
  { id: 'program', at: PACKAGE, what: L('the program', 'программа') },
].map(({ at, path: place = cfg.short(at), ...about }) => ({ ...about, path: place }));

// Everything the program keeps on this computer apart from the library: settings, journal, trash, downloaded skills.
const RECORDS = ['device.json', 'journal.jsonl', 'updates.json', 'seen.json', 'texts.log', 'trash', 'merge', 'busy'];
const CACHED = ['sources', 'versions', 'published', 'usage.json', 'opened.json'];
export function forgetComputer() {
  for (const [dir, list] of [[cfg.DEVICE_DIR, RECORDS], [cfg.CACHE_DIR, CACHED]]) {
    for (const name of list) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
    if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
  }
}

// Repositories next to the known projects: suggestions for "add a project".
export function nearby() {
  const known = new Set(Object.keys(cfg.config.projects).map(n => real(cfg.rootOf(n) ?? '')).filter(Boolean));
  const around = new Set([...known].map(at => path.dirname(at)));
  return [...around]
    .flatMap(dir => (dir === (real(cfg.USER) ?? cfg.USER) ? [] : repositories(dir, 2)))
    .map(real)
    .filter((at, i, list) => !known.has(at) && at !== cfg.LIB && list.indexOf(at) === i)
    .sort();
}
// The project a person stands in, when the library does not know it yet. A worktree of a known project is that project.
export function unknownHere(folder = process.cwd()) {
  let top = real(folder);
  while (top && !stat(path.join(top, '.git')) && path.dirname(top) !== top) top = path.dirname(top);
  if (!top || !stat(path.join(top, '.git')) || top === (real(cfg.USER) ?? cfg.USER) || inside(cfg.LIB, top) || inside(top, cfg.LIB)) return null;
  if (Object.keys(cfg.config.projects).some(name => real(cfg.rootOf(name) ?? '') === top)) return null;
  const full = r => plainUrl(/:/.test(r) ? r : `https://github.com/${r}`);
  const remote = plainUrl(remoteOf(top) ?? '');
  const known = remote && Object.values(cfg.config.projects).some(p => p.remote && full(p.remote) === remote);
  return known || stat(path.join(top, '.git')).isFile() ? null : top;
}
