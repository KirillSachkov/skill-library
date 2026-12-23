// Format 1 named projects by a path from the library. Format 2 names them, and paths live on each computer.
import path from 'node:path';
import { readJson, VERSION } from './config.mjs';
import { fail } from './errors.mjs';
import { real } from './files.mjs';
import { githubName } from './actions.mjs';
import { L } from './lang.mjs';
import { remoteOf } from './sources.mjs';

export function migrate(lib) {
  const old = readJson(path.join(lib, 'skills.json'));
  const lock = readJson(path.join(lib, 'skills.lock.json'), {});
  const titles = readJson(path.join(lib, 'captions.json'), {}).projects ?? {};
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
      ...(titles[name] && titles[name] !== name && { title: titles[name] }),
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
