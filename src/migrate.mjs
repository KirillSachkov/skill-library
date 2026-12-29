// Earlier formats of a library, each converted to the next one.
// 1: projects were paths from the library. Since 2 they have names, and paths live on each computer.
// 2: the person's skills lay in own/. Since 3 they lie in skills/.
// 3: the library kept only the person's shared skills: those of authors were downloaded, those of one project stayed there.
//    Since 4 every skill is a folder of the library, and skills.json only says where it stands.
import fs from 'node:fs';
import path from 'node:path';
import { config, lock, open, readJson, rootOf, saveConfig, saveLock, VERSION } from './config.mjs';
import { fail } from './errors.mjs';
import { hash, real, skillAt, stat } from './files.mjs';
import { dirsOf } from './folders.mjs';
import { githubName } from './actions.mjs';
import { L } from './lang.mjs';
import { packItem, validate } from './packs.mjs';
import { accept, scan } from './scan.mjs';
import { setManual } from './skill-file.mjs';
import { plainUrl, remoteOf, url, withNotices } from './sources.mjs';
import { current, draft, freeKey, has, keys as allKeys, OWN, remember, stage, writeStaged } from './store.mjs';

// 1 and 2 → 3: only the records and the name of a folder.
export function migrate(lib) {
  const format = readJson(path.join(lib, 'skills.json')).version ?? 1;
  const next = format < 2 ? named(lib) : { config: readJson(path.join(lib, 'skills.json')), lock: readJson(path.join(lib, 'skills.lock.json'), {}) };
  if (format >= 3) return next;
  return { ...next, config: { ...rewritten(next.config), version: 3 }, lock: { ...rewritten(next.lock), version: 3 } };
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
    projects[name] = { ...(remote && { remote }), use, ...(includes && { includes }) };
  }
  const { lang, agents, packs, needs, global, folders, closed, retiredSources } = old;
  return {
    config: { lang, global: global ?? [], packs: packs ?? {}, needs, projects, folders, closed, retiredSources },
    lock: { sources: lock.sources ?? {}, before: lock.before ?? {}, skills: lock.skills ?? {} },
    projects: paths,
    agents,
  };
}

// --- 3 → 4

const isOwnRef = ref => /^skills\/[^/@]+$/.test(ref);
const isRef = item => /[/@]/.test(item);
const nameOfRef = ref => (isOwnRef(ref) ? ref.slice(OWN.length + 1) : ref.slice(ref.lastIndexOf('@') + 1));
const sourceOfRef = ref => ref.slice(0, ref.lastIndexOf('@'));

// Writes the converted library. The person's folders in projects are only read; agents keep every skill they see,
// because global links lead to the same folders, and copies stay where they are until sync.
export function keepEverything(lib, old) {
  // Projects that earlier versions named without managing them, and titles next to names, are gone.
  const projects = Object.fromEntries(Object.entries(old.config.projects ?? {}).filter(([, p]) => p.manage !== false && old.config.projects[p.in]?.manage !== false));
  open(lib, {
    config: {
      ...old.config,
      version: VERSION,
      global: [],
      packs: {},
      needs: {},
      only: {},
      projects: Object.fromEntries(Object.entries(projects).map(([id, { use, own, manage, title, ...p }]) => [id, { ...p, skills: [] }])),
    },
    lock: { sources: { ...old.lock.sources }, before: { ...old.lock.before }, skipped: old.lock.skipped, accepted: { ...old.lock.accepted }, origins: {}, versions: {} },
  });
  for (const key of ['manual', 'shelf', 'shown']) delete config[key];

  const full = r => plainUrl(/:/.test(r) ? r : `https://github.com/${r}`);
  const keeperOf = source => Object.keys(projects).find(id => projects[id].remote && full(projects[id].remote) === plainUrl(url(source)));
  const placeIn = (id, name) => {
    const root = rootOf(id);
    if (!root || !stat(root)) return null;
    const all = dirsOf({ id, root }).map(dir => path.join(dir, name)).filter(skillAt);
    return all.find(p => !stat(p).isSymbolicLink()) ?? all[0] ?? null;
  };
  const versionsOf = (ref, key) => (old.lock.skills?.[ref] ?? []).toReversed().forEach(v => remember(key, v));

  // Everything the old records name.
  const refs = new Set(
    [
      ...(old.config.global ?? []),
      ...Object.values(projects).flatMap(p => p.use ?? []),
      ...Object.values(old.config.packs ?? {}).flatMap(p => p.skills ?? []),
      ...Object.entries(old.config.needs ?? {}).flatMap(([k, v]) => [k, ...v]),
      ...(old.config.shelf ?? []),
    ].filter(item => !item.startsWith('-') && isRef(item)),
  );
  const inUse = new Set([...(old.config.global ?? []), ...Object.values(projects).flatMap(p => p.use ?? []), ...Object.values(old.config.packs ?? {}).flatMap(p => p.skills ?? [])]);
  const keys = new Map();
  for (const ref of [...refs].filter(isOwnRef)) keys.set(ref, nameOfRef(ref));
  for (const [ref, key] of keys) versionsOf(ref, key);

  // A repository that is a connected project is the person's own: its skill comes from the project itself.
  for (const ref of [...refs].filter(r => !isOwnRef(r))) {
    const [source, name] = [sourceOfRef(ref), nameOfRef(ref)];
    const keeper = keeperOf(source);
    const mine = keeper && placeIn(keeper, name);
    const commit = old.lock.sources?.[source];
    if (!mine && !commit) fail(L(`${ref} has no recorded version. Read it first with the previous program: skl get ${ref}`, `У ${ref} нет записанной версии. Сначала прочитай его прежней программой: skl get ${ref}`));
    const dir = mine || withNotices(source, commit, name);
    // The person's own copy is in use, and the author's text only lies aside: that is one skill with the person's edits.
    if (!keeper && !inUse.has(ref) && keys.has(`${OWN}/${name}`) && has(name)) {
      keys.set(ref, name);
      remember(name, hash(dir), dir);
      lock.origins[name] = { from: ref, commit, base: hash(dir) };
      continue;
    }
    const next = draft(name, dir);
    if (!mine && old.config.manual?.includes(ref)) setManual(next, true);
    // The same text may already be there, for example after an interrupted conversion.
    const key = has(name) && current(name) !== hash(next) ? freeKey(name, keeper ?? source.split('/').at(-2) ?? source) : name;
    keys.set(ref, key);
    versionsOf(ref, key);
    remember(key, hash(dir), dir);
    stage(key, next);
    if (mine) {
      config.projects[keeper].skills.push(key);
      continue;
    }
    // A repository of a project that is not on this computer is still the person's own.
    if (!keeper) lock.origins[key] = { from: ref, commit, base: hash(dir) };
    const agreed = scan(ref, dir).filter(f => Object.hasOwn(old.lock.accepted ?? {}, f.key));
    accept(key, scan(key, next).filter(f => agreed.some(a => a.rule === f.rule && a.file === f.file)));
  }
  for (const source of Object.keys(old.lock.sources ?? {})) if (keeperOf(source)) delete lock.sources[source], delete lock.before[source];

  // Skills of single projects. One text in several projects is one skill; different texts under one name are its versions.
  const own = new Map();
  for (const [id, p] of Object.entries(projects)) for (const name of p.own ?? []) own.set(name, [...(own.get(name) ?? []), { id, dir: placeIn(id, name) }]);
  for (const [name, places] of own) {
    const texts = new Map();
    for (const { id, dir } of places) {
      const value = dir ? hash(dir) : `? ${id}`;
      texts.set(value, { dir, ids: [...(texts.get(value)?.ids ?? []), id] });
    }
    for (const [value, { dir, ids }] of texts) {
      const same = has(name) && current(name) === value;
      const free = !has(name) && texts.size === 1;
      const key = same || free ? name : freeKey(name, ids.includes(name) ? name : ids[0]);
      // The project is on another computer: its row names the skill, and that computer brings the files.
      if (dir && !same) stage(key, draft(key, dir));
      for (const id of ids) if (!config.projects[id].skills.includes(key)) config.projects[id].skills.push(key);
    }
  }

  const entry = item => {
    if (item.startsWith('-')) return `-${keys.get(item.slice(1)) ?? nameOfRef(item.slice(1))}`;
    return isRef(item) ? keys.get(item) : packItem(item);
  };
  config.global = (old.config.global ?? []).map(entry);
  for (const [id, p] of Object.entries(old.config.packs ?? {})) config.packs[id] = { when: p.when ?? '', skills: (p.skills ?? []).map(r => keys.get(r)) };
  config.needs = Object.fromEntries(Object.entries(old.config.needs ?? {}).map(([k, v]) => [keys.get(k), v.map(r => keys.get(r))]));
  for (const [ref, list] of Object.entries(old.config.only ?? {})) if (keys.has(ref)) config.only[keys.get(ref)] = list;
  for (const [id, p] of Object.entries(projects)) {
    const list = [...(p.use ?? []).map(entry), ...config.projects[id].skills];
    // A minus made room for the project's own version; now the version itself takes the place of the common one.
    const named = new Set(list.filter(i => !i.startsWith('-') && !i.startsWith('pack:')).map(i => i.split('@')[0]));
    config.projects[id].skills = [...new Set(list)].filter(i => !(i.startsWith('-') && named.has(i.slice(1).split('@')[0])));
  }
  for (const key of ['needs', 'only']) if (!Object.keys(config[key]).length) delete config[key];
  validate();
  writeStaged();
  // The former records do not say how a skill came, so nobody is asked about those that are here already.
  for (const key of allKeys()) remember(key, current(key));
  delete lock.byHand;
  saveConfig();
  saveLock();
}
