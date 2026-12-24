// Looks for skills in a folder the person named, or in the whole home folder. Reads names only and changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { ALL, alsoOf, folderOf } from './clients.mjs';
import { config, LIB, rootOf, short, USER } from './config.mjs';
import { fail } from './errors.mjs';
import { real, stat } from './files.mjs';
import { L } from './lang.mjs';
import { declaredName, description as says } from './skill-file.mjs';
import { plainUrl } from './sources.mjs';
import { keys, nameOf } from './store.mjs';

// Folders that hold packages, caches and other people's files, never a person's skills.
const SKIP = new Set(['node_modules', '.git', '.hg', '.svn', '.Trash', '$RECYCLE.BIN', '.cache', 'Caches', '.npm', '.bun', '.cargo', '.rustup', '.pnpm-store', '.venv', 'venv', '__pycache__', 'site-packages', 'DerivedData', 'OrbStack']);
const AT_HOME = new Set(['Library', 'AppData', 'Applications']);
const WORKERS = 32;

const agentFolders = level => new Set(['.agents/skills', ...ALL.flatMap(id => [folderOf(id, level), alsoOf(id, level)]).filter(Boolean)]);
const slashes = p => p.split(path.sep).join('/');

// Every folder with a SKILL.md, together with the repository it lies in.
async function walk(top) {
  const home = real(USER) ?? USER;
  const closed = new Set(Object.keys(config.closed ?? {}).map(n => n.toLowerCase()));
  const queue = [{ dir: top, repo: outerRepo(top) }];
  const found = [];
  let folders = 0;
  let active = 0;
  await new Promise(done => {
    const next = () => {
      if (!queue.length && !active) return done();
      while (queue.length && active < WORKERS) {
        const job = queue.pop();
        active++;
        visit(job).catch(() => {}).finally(() => (active--, next()));
      }
    };
    const visit = async ({ dir, repo }) => {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });
      folders++;
      const git = entries.find(e => e.name === '.git');
      if (git) repo = dir;
      if (entries.some(e => e.name === 'SKILL.md' && !e.isDirectory())) found.push({ dir, repo });
      // Inside a skill there may be examples with their own SKILL.md: they are its files. A loose one does not hide the rest.
      if (repo !== dir && entries.some(e => e.name === 'SKILL.md') && path.basename(path.dirname(dir)) === 'skills') return;
      for (const e of entries) {
        if (!e.isDirectory() || SKIP.has(e.name) || (dir === home && AT_HOME.has(e.name)) || closed.has(e.name.toLowerCase())) continue;
        queue.push({ dir: path.join(dir, e.name), repo });
      }
    };
    next();
  });
  return { found, folders };
}
function outerRepo(dir) {
  let at = dir;
  while (!stat(path.join(at, '.git')) && path.dirname(at) !== at) at = path.dirname(at);
  return stat(path.join(at, '.git')) ? at : null;
}

// The main copy and the address, read from files: starting git for hundreds of folders takes long.
function aboutRepo(root) {
  const git = path.join(root, '.git');
  let main = root;
  try {
    let store = git;
    if (stat(git).isFile()) {
      const to = path.resolve(root, fs.readFileSync(git, 'utf8').match(/^gitdir:\s*(.+)$/m)[1].trim());
      const worktree = slashes(to).match(/^(.*)\/worktrees\/[^/]+$/)?.[1];
      store = worktree ? path.normalize(worktree) : to;
      if (worktree && path.basename(store) === '.git') main = path.dirname(store);
    }
    const text = fs.readFileSync(path.join(store, 'config'), 'utf8');
    const remote = text.match(/^\[remote "origin"\]\s*$[^[]*?^\s*url\s*=\s*(.+)$/m)?.[1].trim();
    return { main, remote: remote ?? null };
  } catch {
    return { main, remote: null };
  }
}

export async function search(folder) {
  const top = real(path.resolve(folder.replace(/^~(?=$|[\\/])/, USER)));
  if (!top || !stat(top).isDirectory()) fail(L(`No folder ${folder}`, `Нет папки ${folder}`));
  const started = Date.now();
  const { found, folders } = await walk(top);
  const home = real(USER) ?? USER;
  const inProject = agentFolders('project');
  const global = new Set([...agentFolders('global')].map(f => path.join(home, f)));
  const have = new Set(keys().map(nameOf));
  const full = r => plainUrl(/:/.test(r) ? r : `https://github.com/${r}`);
  const listed = Object.entries(config.projects).map(([id, p]) => ({ id, root: real(rootOf(id) ?? ''), remote: p.remote && full(p.remote) }));

  const projects = new Map();
  const loose = new Map();
  // Copies in projects that are not connected yet and outside projects, for the list by skills.
  const copies = [];
  const programs = new Map();
  let inner = 0;
  const seen = new Map();
  const repo = root => {
    if (!seen.has(root)) seen.set(root, aboutRepo(root));
    return seen.get(root);
  };
  for (const { dir, repo: root } of found) {
    const name = path.basename(dir);
    const parent = path.dirname(dir);
    if (dir === LIB || dir.startsWith(LIB + path.sep) || global.has(parent)) continue;
    const fromHome = slashes(path.relative(home, dir));
    // Hidden folders of the home folder belong to programs: plugins, built-in skills, backups.
    if (fromHome.startsWith('.') && !fromHome.startsWith('..')) {
      const owner = `~/${fromHome.split('/').slice(0, fromHome.startsWith('.config/') || fromHome.startsWith('.local/') ? 3 : 1).join('/')}`;
      programs.set(owner, (programs.get(owner) ?? 0) + 1);
      continue;
    }
    // Drafts and test copies inside a connected project are that project's business.
    const owner = listed.find(x => x.root && root !== x.root && dir.startsWith(x.root + path.sep));
    if (owner && repo(root ?? owner.root).main !== owner.root) {
      inner++;
      continue;
    }
    if (root) {
      const { main, remote } = repo(root);
      const key = remote ? plainUrl(remote) : main;
      const p = projects.get(key) ?? { path: null, remote, id: listed.find(x => x.root === main || (remote && x.remote === key))?.id ?? null, roots: new Map() };
      projects.set(key, p);
      const place = slashes(path.relative(root, parent));
      const mine = p.roots.get(root) ?? { main: root === main, skills: new Set(), other: new Set() };
      p.roots.set(root, mine);
      const visible = [...inProject].some(f => place === f || place.endsWith(`/${f}`));
      if (visible && !p.id && root === main) copies.push({ name, path: dir, project: main });
      (visible ? mine.skills : mine.other).add(visible ? name : slashes(path.relative(root, dir)) || '.');
      continue;
    }
    // One skill often lies in several backups: it is one line with all its places.
    const skill = about(dir);
    const same = loose.get(skill.name) ?? { ...skill, have: have.has(skill.name), places: [] };
    same.places.push({ path: dir, short: short(dir) });
    loose.set(skill.name, same);
    copies.push({ name: skill.name, path: dir, project: null });
  }

  const list = [...projects.values()].map(p => {
    // Of several copies of one repository the main one speaks, then the one with more skills.
    const [[root, best], ...copies] = [...p.roots].sort(([a, x], [b, y]) => y.main - x.main || y.skills.size - x.skills.size || a.length - b.length);
    return { path: root, short: short(root), id: p.id, name: path.basename(root), skills: [...best.skills].sort(), other: best.other.size, copies: copies.map(([at]) => short(at)).sort() };
  });
  return {
    folder: top === home ? '~' : short(top),
    folders,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    projects: list.filter(p => p.skills.length).sort((a, b) => Boolean(a.id) - Boolean(b.id) || a.short.localeCompare(b.short)),
    // Repositories that hold skills as their content: catalogues, archives, examples.
    holders: list.filter(p => !p.skills.length).map(p => ({ path: p.path, short: p.short, count: p.other })).sort((a, b) => a.short.localeCompare(b.short)),
    loose: [...loose.values()].map(s => ({ ...s, places: s.places.sort((a, b) => a.path.length - b.path.length) })).sort((a, b) => a.have - b.have || a.name.localeCompare(b.name)),
    inner,
    copies,
    programs: [...programs].map(([at, count]) => ({ folder: at, count })).sort((a, b) => b.count - a.count),
  };
}

function about(dir) {
  let [name, description] = [path.basename(dir), ''];
  try {
    name = declaredName(dir) ?? name;
    description = says(dir);
  } catch {
    /* unreadable: its place is still shown */
  }
  return { name, description };
}
