// Decisions in memory: each function edits config or lock, and decide() from journal.mjs checks and writes the result.
// Functions that also move folders say so.
import fs from 'node:fs';
import path from 'node:path';
import { config, device, LIB, lock, rootOf, sharesGit, USER } from './config.mjs';
import { fail } from './errors.mjs';
import { files, hash, inside, move, real, skillAt, stat } from './files.mjs';
import { connect, linkFolders, mainFolder, ownDir } from './folders.mjs';
import { inUse, ownNames } from './journal.mjs';
import { L } from './lang.mjs';
import * as locals from './locals.mjs';
import { expand, isMinus, isRef, parse, targetId, targets } from './packs.mjs';
import { accept, open } from './scan.mjs';
import { declaredName, details, flaws, rename as renameFile, setManual } from './skill-file.mjs';
import { current, isManual, remember, remoteOf, sourceDir } from './sources.mjs';
import { msg } from './texts.mjs';
import * as trash from './trash.mjs';

// --- The library as a list

export const known = () =>
  [...new Set([...ownNames().map(n => `own/${n}`), ...inUse(), ...(config.shelf ?? [])])].sort();

// A skill by its reference, or by its name when only one has it.
export function skillRef(item) {
  const all = known();
  if (all.includes(item)) return item;
  const same = all.filter(ref => parse(ref).name === item);
  if (same.length === 1) return same[0];
  return fail(
    same.length
      ? L(`Several skills are named ${item}: ${same.join(', ')}`, `Несколько скиллов с именем ${item}: ${same.join(', ')}`)
      : L(`No skill ${item} in the library`, `Скилла ${item} нет в библиотеке`),
  );
}

// --- Rows of targets

const row = id => (id === 'global' ? config.global : (config.projects[id].use ?? []));
export function setRow(id, items) {
  if (id === 'global') config.global = items;
  else config.projects[id].use = items;
}

export function addItem(id, item) {
  const list = row(id);
  if (!isMinus(item) && !isRef(item) && !config.packs[item]) {
    if (!known().some(ref => parse(ref).name === item)) fail(msg.noPackNameSkill(item));
    item = skillRef(item);
  }
  // A skill and its minus do not live together: the new decision cancels the previous one.
  const opposite = isMinus(item) ? [item.slice(1)] : [`-${item}`];
  if (!isMinus(item) && isRef(item)) opposite.push(`-${parse(item).name}`);
  const rest = list.filter(a => !opposite.includes(a));
  const there = !isMinus(item) && isRef(item) && expand(rest).skills.has(item);
  setRow(id, rest.includes(item) || there ? rest : [...rest, item]);
}

export function dropItem(id, item) {
  const list = row(id);
  if (isMinus(item) && list.includes(item)) return setRow(id, list.filter(a => a !== item));
  const same = a => a === item || (isRef(a) && !isMinus(a) && parse(a).name === item);
  const left = list.filter(a => !same(a));
  const name = isRef(item) ? parse(item).name : item;
  // The skill comes from a pack: the pack stays, the skill is excluded.
  const still = [...expand(left).skills.values()].some(s => s.name === name);
  if (!still && left.length === list.length) fail(msg.notFromLibrary(id, item));
  setRow(id, still ? [...left, `-${name}`] : left);
}

// Someone's skill is read first and installed after. A decision answers only for what it adds itself.
export function strangers() {
  const found = new Map();
  for (const t of targets())
    for (const s of [...t.want.values(), ...[...t.rivals.values()].flat()]) if (s.source) found.set(`${t.id} ${s.ref}`, s);
  return found;
}
export function checkNew(before, agree) {
  const fresh = [...strangers()].filter(([key]) => !before.has(key)).map(([, s]) => s);
  const unread = fresh.find(s => !lock.sources[s.source]);
  if (unread) fail(msg.readSourceFirst(unread.source, unread.ref));
  for (const s of new Map(fresh.map(s => [s.ref, s])).values()) {
    const stop = open(s.ref, sourceDir(s)).filter(f => f.level === 'stop');
    if (!stop.length) continue;
    if (agree) accept(s.ref, stop);
    else
      fail(
        L(`${s.ref} is stopped by the check: skl check ${s.ref}. Read it; to install it anyway add --accept`, `${s.ref} остановлен проверкой: skl check ${s.ref}. Прочитай его; поставить всё равно – с --accept`),
        'findings',
      );
  }
}

// --- Projects

export function githubName(remote) {
  const m = remote?.trim().match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(\.git)?\/?$/i);
  return m ? m[1] : remote?.trim() || undefined;
}

// Also remembers the folder on this computer. flat: the folder itself holds the skills of an agent that lives elsewhere.
export function newProject(folder, wanted, flat) {
  const root = real(path.resolve(folder));
  if (!root || !stat(root).isDirectory()) fail(L(`No folder ${folder}`, `Нет папки ${folder}`));
  const existing = targetId(root);
  if (existing) return existing;
  if (root === (real(USER) ?? USER)) fail(L('That is the home folder: use global', 'Это домашняя папка: для неё есть global'));
  if (flat) return newFlat(root, wanted);
  let top = root;
  while (!fs.existsSync(path.join(top, '.git')) && path.dirname(top) !== top) top = path.dirname(top);
  if (!fs.existsSync(path.join(top, '.git')))
    fail(L(`${root} is not in a Git repository. Skills travel with the project's Git: run git init there first`, `${root} – не репозиторий Git. Скиллы хранятся вместе с проектом: сначала выполни там git init`));
  const name = freeName(wanted ?? path.basename(root));
  if (top === root) config.projects[name] = { ...(remoteOf(root) && { remote: githubName(remoteOf(root)) }), use: [] };
  else {
    const parent = targetId(top) ?? newProject(top);
    config.projects[name] = { in: parent, folder: path.relative(top, root).split(path.sep).join('/'), use: [] };
    locals.keep(name, locals.foundIn(name));
    return name;
  }
  device.projects = { ...device.projects, [name]: root };
  // What already lives in the project is taken under control with it.
  locals.keep(name, locals.foundIn(name));
  return name;
}
function newFlat(root, wanted) {
  const home = real(USER) ?? USER;
  const from = [[LIB, ''], [home, '~/']].find(([dir]) => root !== dir && inside(root, dir));
  if (!from) fail(L(`${root} is outside the library and the home folder`, `${root} – вне библиотеки и домашней папки`));
  const name = freeName(wanted ?? path.basename(root));
  const flat = from[1] + path.relative(from[0], root).split(path.sep).join('/');
  if (inside(root, path.join(LIB, 'own'))) fail(L('own/ holds the originals. Choose another folder', 'В own/ лежат оригиналы. Выбери другую папку'));
  config.projects[name] = { flat, use: [] };
  locals.keep(name, locals.foundIn(name));
  return name;
}
function freeName(base) {
  const name = base.replace(/[^\p{L}\p{N}._ -]+/gu, '-').replace(/^[^\p{L}\p{N}]+/u, '') || 'project';
  for (let i = 1; ; i++) {
    const next = i === 1 ? name : `${name}-${i}`;
    if (next !== 'global' && !config.projects[next]) return next;
  }
}

export function forgetProject(id) {
  if (!config.projects[id]) fail(msg.noTarget(id, Object.keys(config.projects).join(', ')));
  const inner = Object.entries(config.projects).find(([, p]) => p.in === id || p.includes?.includes(id));
  if (inner) fail(L(`${inner[0]} depends on ${id}`, `От ${id} зависит ${inner[0]}`));
  delete config.projects[id];
  delete lock.placed[id];
  for (const key of Object.keys(lock.copied ?? {})) if (key.startsWith(`${id}:`)) delete lock.copied[key];
  if (device.projects) delete device.projects[id];
}

// --- Packs

const pack = name => config.packs[name] ?? fail(msg.noPack(name));
export function newPack(name, { title, when, skills = [] }) {
  if (config.packs[name]) fail(L(`Pack ${name} exists`, `Пак ${name} уже есть`));
  if (!when?.trim())
    fail(L('Say when the pack is needed: --when "…"', 'Скажи, когда нужен пак: --when "…"'));
  config.packs[name] = { title: title?.trim() || name, when: when.trim(), skills: skills.map(skillOrRef) };
}
const skillOrRef = item => (isRef(item) ? parse(item).ref : skillRef(item));
export function packAdd(name, items) {
  const { skills } = pack(name);
  config.packs[name].skills = [...new Set([...skills, ...items.map(skillOrRef)])];
}
export function packDrop(name, items) {
  const { skills } = pack(name);
  const left = skills.filter(ref => !items.includes(ref) && !items.includes(parse(ref).name));
  if (left.length === skills.length) fail(L(`${items.join(', ')}: not in the pack`, `${items.join(', ')}: нет в паке`));
  config.packs[name].skills = left;
}
export function packRename(from, to) {
  pack(from);
  if (config.packs[to]) fail(L(`Pack ${to} exists`, `Пак ${to} уже есть`));
  config.packs = Object.fromEntries(Object.entries(config.packs).map(([k, v]) => [k === from ? to : k, v]));
  for (const id of ids()) setRow(id, row(id).map(i => (i === from ? to : i)));
}
const ids = () => ['global', ...Object.keys(config.projects)];
export const packPlaces = name => ids().filter(id => row(id).includes(name));
// unpack: the pack's skills stay in the projects one by one.
export function packDelete(name, unpack) {
  const { skills } = pack(name);
  for (const id of packPlaces(name))
    setRow(id, [...new Set(row(id).flatMap(i => (i !== name ? [i] : unpack ? skills : [])))]);
  delete config.packs[name];
  for (const id of ids()) dropIdle(id);
}
// Minuses that only made sense with the pack go with it.
function dropIdle(id) {
  const { idle } = expand(row(id));
  if (idle.length) setRow(id, row(id).filter(i => !isMinus(i) || !idle.includes(i.slice(1))));
}

// --- How the skill is called

export function setMode(ref, byName) {
  if (ref.startsWith('own/')) return setManual(ownDir(parse(ref).name), byName);
  const list = (config.manual ?? []).filter(r => r !== ref);
  if (byName) list.push(ref);
  if (list.length) config.manual = list.sort();
  else delete config.manual;
  const skill = parse(ref);
  if (lock.sources[skill.source]) remember(skill, hash(sourceDir(skill)));
}
export const byNameOnly = ref => {
  const skill = parse(ref);
  return skill.own ? details(ownDir(skill.name)).manual.claude : isManual(skill);
};

// Which agents get the skill: "shared" for those that read .agents/skills, names of the agents with their own folders.
export function setOnly(ref, list) {
  const next = { ...config.only, [ref]: [...new Set(list ?? [])].sort() };
  if (!list?.length) delete next[ref];
  config.only = next;
}

// --- Your own skills: these functions also move folders

export const goodName = name => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) && name.length <= 64;
const checkFree = name => {
  if (!goodName(name)) fail(`${name}: ${msg.badName()}`);
  if (stat(ownDir(name))) fail(L(`own/${name} exists`, `own/${name} уже есть`));
};

// In the library, or in the one project that needs it: there the skill stays the project's own.
export function newSkill(name, description, project) {
  if (project) takeName(project, name);
  else checkFree(name);
  if (!description?.trim())
    fail(L('Say when the agent should take it: --when "…"', 'Скажи, когда агенту его брать: --when "…"'));
  const text = JSON.stringify(description.trim().replace(/\s+/g, ' '));
  const at = project ? path.join(mainFolder(rootOf(project)), name) : ownDir(name);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'SKILL.md'), `---\nname: ${name}\ndescription: ${text}\n---\n\n# ${name}\n\n`);
  if (project) {
    locals.keep(project, [name]);
    connect(targets(project)[0], name);
  }
  return at;
}
export function takeName(id, name) {
  if (!goodName(name)) fail(`${name}: ${msg.badName()}`);
  const target = targets(id)[0];
  if (!target.root || !stat(target.root)) fail(msg.projectAbsent());
  const taken = [mainFolder(target.root), ...linkFolders(target).map(f => f.dir)].map(dir => path.join(dir, name)).find(stat);
  if (taken) fail(L(`${taken} exists`, `${taken} уже есть`));
  if ([...target.want.values()].some(s => s.name === name) || target.above.has(name))
    fail(L(`${name} already comes to this project from the library. Choose another name`, `${name} уже приходит в этот проект из библиотеки. Выбери другое имя`));
}

// A skill anywhere on the computer and the name it will have in the library.
export function outside(folder) {
  const from = path.resolve(folder.replace(/^~(?=[\\/])/, USER));
  if (!skillAt(from)) fail(L(`No SKILL.md in ${folder}. A skill of a project: skl adopt <project> <skill>`, `В ${folder} нет SKILL.md. Скилл проекта: skl adopt <проект> <скилл>`));
  const name = [declaredName(from), path.basename(from)].find(n => n && goodName(n)) ?? fail(`${path.basename(from)}: ${msg.badName()}`);
  return { from, name };
}

const SKILL_PARTS = new Set(['SKILL.md', 'scripts', 'references', 'assets', 'agents', 'LICENSE', 'LICENSE.txt', 'LICENSE.md']);
export const leftBehind = (from, name) => (path.basename(from) === name ? [] : fs.readdirSync(from).filter(n => !SKILL_PARTS.has(n) && !n.startsWith('.')));
// A skill folder from outside becomes your own skill.
export function takeFolder(from, name) {
  checkFree(name);
  // A SKILL.md may lie among a person's other files: then only the parts of a skill go with it.
  const base = real(from);
  const loose = path.basename(from) !== name;
  for (const part of fs.readdirSync(base))
    if (part !== '.git' && (!loose || SKILL_PARTS.has(part)))
      fs.cpSync(path.join(base, part), path.join(ownDir(name), part), { recursive: true, verbatimSymlinks: true });
  return ownDir(name);
}

// Where the skill lies in the project and which of its lines lead outside the skill folder.
export function local(id, name) {
  const target = targets(id)[0];
  const places = [mainFolder(target.root), ...linkFolders(target).map(f => f.dir)].map(dir => path.join(dir, name));
  const at = places.find(p => skillAt(p) && !stat(p).isSymbolicLink()) ?? places.find(skillAt);
  if (!at) fail(L(`${id} has no skill ${name}`, `В ${id} нет скилла ${name}`));
  return at;
}
export const outward = dir =>
  files(dir).flatMap(f => {
    const body = fs.readFileSync(path.join(dir, f));
    if (body.includes(0)) return [];
    return body
      .toString('utf8')
      .split('\n')
      .flatMap((l, i) => (/(^|[\s("'`])\.\.\//.test(l) ? [`${f}:${i + 1}  ${l.trim().slice(0, 120)}`] : []));
  });
// The author's repository as written by "npx skills" in its own lock file.
export function knownSource(root, name) {
  for (const file of [path.join(root, 'skills-lock.json'), path.join(root, '.agents', '.skill-lock.json')]) {
    if (!fs.existsSync(file)) continue;
    try {
      const source = JSON.parse(fs.readFileSync(file, 'utf8')).skills?.[name]?.source;
      if (/^[\w.-]+\/[\w.-]+$/.test(source ?? '')) return source;
    } catch {
      /* someone's broken file */
    }
  }
  return null;
}

export function adopt(id, name) {
  const from = local(id, name);
  if (real(from).startsWith(LIB + path.sep)) fail(L(`${name} is already in the library`, `${name} уже в библиотеке`));
  const at = takeFolder(from, name);
  const ref = `own/${name}`;
  remember(parse(ref), hash(at));
  setRow(id, [...row(id).filter(i => i !== `-${name}`), ref]);
  lock.placed[id] = [...new Set([...(lock.placed[id] ?? []), name])].sort();
  locals.forget({ id, name });
  return at;
}

// Returns the places in other skills that still name the old one.
export function rename(from, to) {
  if (!skillAt(ownDir(from))) fail(msg.noOwn(from));
  checkFree(to);
  move(ownDir(from), ownDir(to));
  renameFile(ownDir(to), to);
  const [a, b] = [`own/${from}`, `own/${to}`];
  const swap = i => ({ [a]: b, [`-${a}`]: `-${b}`, [`-${from}`]: `-${to}` })[i] ?? i;
  replaceRefs(swap);
  for (const id of ids()) setRow(id, row(id).map(swap));
  lock.skills[b] = [hash(ownDir(to))];
  const word = new RegExp(`(^|[^\\w-])${from}([^\\w-]|$)`);
  return ownNames().flatMap(n =>
    files(ownDir(n)).flatMap(f => {
      const body = fs.readFileSync(path.join(ownDir(n), f));
      return body.includes(0) ? [] : body.toString('utf8').split('\n').flatMap((l, i) => (word.test(l) ? [`own/${n}/${f}:${i + 1}`] : []));
    }),
  );
}
function replaceRefs(swap) {
  for (const p of Object.values(config.packs)) p.skills = p.skills.map(swap);
  if (config.needs)
    config.needs = Object.fromEntries(Object.entries(config.needs).map(([k, v]) => [swap(k), v.map(swap)]));
  if (config.manual) config.manual = config.manual.map(swap);
  if (config.only) config.only = Object.fromEntries(Object.entries(config.only).map(([k, v]) => [swap(k), v]));
}

// --- Delete and restore

export function where(ref) {
  return targets().filter(t => t.want.has(ref)).map(t => t.id);
}
export const neededBy = ref =>
  Object.entries(config.needs ?? {}).filter(([, list]) => list.includes(ref)).map(([k]) => k);

export function removeSkill(ref) {
  const skill = parse(ref);
  const about = {
    name: skill.name,
    ref,
    commit: skill.own ? undefined : lock.sources[skill.source],
    rows: Object.fromEntries(ids().filter(id => row(id).includes(ref)).map(id => [id, true])),
    packs: Object.keys(config.packs).filter(k => config.packs[k].skills.includes(ref)),
    needs: config.needs?.[ref],
    neededBy: neededBy(ref),
    manual: config.manual?.includes(ref),
    only: config.only?.[ref],
  };
  // Copies in projects are recognised by the last installed version, so remember the current one before it goes.
  if (skill.own) lock.skills[ref] = [...new Set([...(lock.skills[ref] ?? []), hash(ownDir(skill.name))])];
  for (const id of ids()) setRow(id, row(id).filter(i => i !== ref));
  for (const p of Object.values(config.packs)) p.skills = p.skills.filter(r => r !== ref);
  if (config.needs) {
    delete config.needs[ref];
    for (const [k, list] of Object.entries(config.needs)) {
      config.needs[k] = list.filter(r => r !== ref);
      if (!config.needs[k].length) delete config.needs[k];
    }
  }
  if (config.manual) config.manual = config.manual.filter(r => r !== ref);
  if (!config.manual?.length) delete config.manual;
  setOnly(ref, null);
  for (const id of ids()) dropIdle(id);
  return trash.put(about, skill.own ? ownDir(skill.name) : undefined);
}

export function restoreSkill(key) {
  const entry = trash.find(key);
  if (entry.local) return locals.restore(entry);
  if (entry.copy) return restoreCopy(entry);
  const { ref, name } = entry;
  if (entry.folder) {
    if (stat(ownDir(name))) fail(L(`own/${name} exists`, `own/${name} уже есть`));
    move(trash.folderOf(entry), ownDir(name));
  } else {
    const { source } = parse(ref);
    lock.sources[source] ??= entry.commit;
    config.shelf = [...new Set([...(config.shelf ?? []), ref])];
  }
  for (const id of Object.keys(entry.rows)) if (id === 'global' || config.projects[id]) setRow(id, [...new Set([...row(id), ref])]);
  for (const k of entry.packs) if (config.packs[k]) config.packs[k].skills = [...new Set([...config.packs[k].skills, ref])];
  if (entry.needs) config.needs = { ...config.needs, [ref]: entry.needs };
  for (const k of entry.neededBy) if (known().includes(k)) config.needs = { ...config.needs, [k]: [...new Set([...(config.needs?.[k] ?? []), ref])] };
  if (entry.manual) config.manual = [...new Set([...(config.manual ?? []), ref])].sort();
  if (entry.only) setOnly(ref, entry.only);
  trash.drop(entry.id);
  return entry;
}
// A copy that was replaced in a project goes to a folder next to the skills, for a person to compare.
function restoreCopy(entry) {
  const to = path.join(mainFolder(rootOf(entry.target) ?? USER), '..', `${entry.name}.restored`);
  if (stat(to)) fail(L(`${to} exists`, `${to} уже есть`));
  move(trash.folderOf(entry), to);
  trash.drop(entry.id);
  return { ...entry, to };
}

// --- A copy that differs from the library: the person chooses which one stays

export function settle(id, name, keep) {
  const target = targets(id)[0];
  const rivals = target.rivals.get(name);
  if (rivals) {
    const names = rivals.map(s => s.ref).join(', ');
    const chosen = rivals.find(s => s.ref === keep) ?? fail(L(`Choose one: ${names}`, `Выбери один: ${names}`));
    if (!chosen.level && rivals.some(s => s.level))
      fail(L('The skill from the level above is seen here too: remove it there or rename yours', 'Скилл уровнем выше виден и здесь: убери его там или переименуй свой'));
    const other = rivals.find(s => s !== chosen);
    const list = row(id).filter(i => i !== other.ref);
    setRow(id, expand(list).skills.has(other.ref) || expand(list).rivals.has(name) ? [...list, `-${other.ref}`] : list);
    return;
  }
  const skill = target.want.get([...target.want.keys()].find(ref => parse(ref).name === name));
  const places = [mainFolder(target.root), ...linkFolders(target).map(f => f.dir)].map(dir => path.join(dir, name));
  if (keep === 'library') {
    // The replaced copy waits in the trash, so nothing is lost.
    for (const p of places) {
      const s = stat(p);
      if (!s) continue;
      if (s.isSymbolicLink()) fs.unlinkSync(p);
      else trash.put({ name, copy: true, target: id }, p);
    }
    return;
  }
  const mine = places.find(p => skillAt(p) && !(skill && hash(real(p)) === current(skill)));
  if (skill?.own && mine && !sharesGit(target.root)) {
    const bad = flaws(real(mine), name);
    if (bad) fail(`${name}: ${bad}`);
    const from = real(mine);
    trash.put({ name, copy: true, target: id }, ownDir(name));
    fs.cpSync(from, ownDir(name), { recursive: true });
    remember(skill, hash(ownDir(name)));
    return;
  }
  // Someone's skill edited in place becomes the project's own; the shared one is excluded here.
  if (id !== 'global') locals.keep(id, [name]);
  if (skill) setRow(id, [...row(id).filter(i => i !== skill.ref), ...(expand(row(id).filter(i => i !== skill.ref)).skills.has(skill.ref) ? [`-${name}`] : [])]);
  lock.placed[id] = (lock.placed[id] ?? []).filter(n => n !== name);
}
export function packEdit(name, { title, when }) {
  const p = pack(name);
  if (title?.trim()) p.title = title.trim();
  if (when?.trim()) p.when = when.trim();
}

// Your own skill leaves the library for the one project that needs it.
export function settleIn(ref, id) {
  const { name } = parse(ref);
  locals.settleIn(name, id);
  removeSkill(ref);
  locals.keep(id, [name]);
  connect(targets(id)[0], name);
}
