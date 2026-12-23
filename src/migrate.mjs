// Earlier formats of a library.
// 1: projects were paths from the library. Since 2 they have names, and paths live on each computer.
// 2: your own skills lay in own/. Since 3 they lie in skills/, as in other repositories with skills.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, VERSION } from './config.mjs';
import { fail } from './errors.mjs';
import { real } from './files.mjs';
import { githubName } from './actions.mjs';
import { L } from './lang.mjs';
import { OWN } from './packs.mjs';
import { remoteOf } from './sources.mjs';

export function migrate(lib) {
  const format = readJson(path.join(lib, 'skills.json')).version ?? 1;
  const next = format < 2 ? named(lib) : { config: readJson(path.join(lib, 'skills.json')), lock: readJson(path.join(lib, 'skills.lock.json'), {}) };
  return { ...next, config: { ...rewritten(next.config), version: VERSION }, lock: { ...rewritten(next.lock), version: VERSION } };
}

// The folder goes first: when something interrupts the work, a repeated run finishes it.
export function moveOwn(lib) {
  const [from, to] = [path.join(lib, 'own'), path.join(lib, OWN)];
  if (!fs.existsSync(from)) return;
  if (fs.existsSync(to) && fs.readdirSync(to).some(n => !n.startsWith('.')))
    fail(L(`${to} already holds files, and your skills from own/ must go there. Move those files elsewhere first`, `В ${to} уже есть файлы, а туда должны переехать твои скиллы из own/. Сначала убери эти файлы`));
  fs.rmSync(to, { recursive: true, force: true });
  fs.renameSync(from, to);
}

// own/name → skills/name wherever a skill is named: in keys and in values, but not in words and paths.
const WORDS = ['when', 'folder', 'flat', 'remote', 'lang'];
const word = text => text.replace(/^(-?)own\/([^/@\s]+)$/, `$1${OWN}/$2`);
function rewritten(value) {
  if (typeof value === 'string') return word(value);
  if (Array.isArray(value)) return value.map(rewritten);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [word(k), WORDS.includes(k) ? v : rewritten(v)]));
}

function named(lib) {
  const old = readJson(path.join(lib, 'skills.json'));
  const lock = readJson(path.join(lib, 'skills.lock.json'), {});
  const parent = path.dirname(lib);
  const names = {};
  const paths = {};
  for (const id of Object.keys(old.projects ?? {})) {
    const root = path.resolve(parent, id);
    const name = id === '.' ? 'home' : path.basename(root);
    if (Object.values(names).includes(name))
      fail(L(`Two projects are named ${name}. Rename one folder first`, `Два проекта называются ${name}. Сначала переименуй папку одного`));
    names[id] = name;
    if (real(root)) paths[name] = real(root);
  }
  const projects = {};
  for (const [id, use] of Object.entries(old.projects ?? {})) {
    // The first format could name projects without managing them: they stay out of the library.
    if (old.untouched?.includes(id)) continue;
    const name = names[id];
    const remote = githubName(paths[name] && remoteOf(paths[name]));
    const includes = old.workspaces?.[id]?.includes?.filter(i => !old.untouched?.includes(i)).map(i => names[i]);
    projects[name] = {
      ...(remote && { remote }),
      use,
      ...(includes && { includes }),
    };
  }
  const { lang, agents, packs, needs, global, folders, closed, retiredSources } = old;
  const config = { version: VERSION, lang, global: global ?? [], packs: packs ?? {}, needs, projects, folders, closed, retiredSources };
  const placed = Object.fromEntries(Object.entries(lock.placed ?? {}).map(([id, list]) => [names[id] ?? id, list]));
  return {
    config,
    lock: { version: VERSION, sources: lock.sources ?? {}, before: lock.before ?? {}, skills: lock.skills ?? {}, placed },
    projects: paths,
    agents,
  };
}
