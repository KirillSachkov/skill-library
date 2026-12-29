// Decisions in memory: each function edits config or lock and stages skills; decide() from journal.mjs checks and writes.
// What has to happen in other folders after the writing is returned as a function.
import fs from 'node:fs';
import path from 'node:path';
import { noteAuthor } from './authors.mjs';
import { AGENTS, config, device, LIB, linked, lock, rootOf, short, USER } from './config.mjs';
import { fail } from './errors.mjs';
import { bare, brokenLink, copyOne, files, hash, inside, move, real, skillAt, stat, temporaryDir } from './files.mjs';
import { follow, putBack, welcome } from './flow.mjs';
import { bring, joined as joinedPack, packFrom, repository } from './foreign.mjs';
import { asideFolders, copiesIn, dirsOf, folderName, mainFolder } from './folders.mjs';
import { inspect, joined, PAST } from './inspect.mjs';
import { L } from './lang.mjs';
import * as marks from './marks.mjs';
import { everOpen, renamed } from './opened.mjs';
import { EDITS, expand, isAddress, isMinus, isPack, nameIn, packItem, parse, targetId, targets, where } from './packs.mjs';
import { holdsPassword, visible } from './safe.mjs';
import { declaredName, description as says, details, rename as renameFile, setManual } from './skill-file.mjs';
import { git, remoteOf } from './sources.mjs';
import { base, carry, clashes, closeClash, completed, current, draft, freeKey, has, hiddenIn, isText, keepHere, keys, keysIn, layFiles, markHand, marksLeft, openClash, OWN, ownDir, packDir, PACKS, passNotes, publicKey, remember, setHand, shared, sourceDir, stage, stagePack, startOf, version, willKeep } from './store.mjs';
import { msg } from './texts.mjs';
import * as trash from './trash.mjs';

export { where };
export const known = keys;

// --- What the person named

// A skill by its key, by its name when only one version has it, or by its author's address.
export function skillRef(item) {
  const all = known();
  const plain = item.replace(/^skills\//, '');
  if (all.includes(plain)) return plain;
  const same = all.filter(key => (isAddress(plain) ? lock.origins[key]?.from === plain : nameIn(key) === plain));
  if (same.length === 1) return same[0];
  return fail(
    same.length
      ? L(`${plain} has several versions: ${same.join(', ')}`, `У ${plain} несколько версий: ${same.join(', ')}`)
      : L(`No skill ${plain} in the library`, `Скилла ${plain} нет в библиотеке`),
  );
}

// An entry for a row: a pack, a skill, or either of them with a minus. Someone's skill comes to the library on the way.
export function entry(item, agree) {
  if (isMinus(item)) return item;
  const name = isPack(item) ? item.slice('pack:'.length) : item;
  const source = repository(item);
  if (source) return packItem(packFrom(source) ?? fail(L(`No pack from ${source} in the library`, `В библиотеке нет пака из ${source}`)));
  const skill = !isPack(item) && known().some(key => key === name);
  if (config.packs[name] && !skill) return packItem(name);
  if (isPack(item)) return fail(msg.noPack(name));
  if (config.packs[name]) return fail(L(`${name} is both a pack and a skill. Name the pack: pack:${name}`, `${name} – и пак, и скилл. Пак называй так: pack:${name}`));
  return isAddress(name) ? bring(name, agree) : skillRef(name);
}

// --- Rows of targets

const row = id => (id === 'global' ? config.global : (config.projects[id].skills ?? []));
export function setRow(id, items) {
  if (id === 'global') config.global = items;
  else config.projects[id].skills = items;
}

export function addItem(id, item) {
  const list = row(id);
  // A skill and its minus do not live together: the new decision cancels the previous one. So do two versions of one skill.
  const plain = !isMinus(item) && !isPack(item);
  const opposite = isMinus(item) ? [item.slice(1)] : [`-${item}`];
  if (plain) opposite.push(`-${nameIn(item)}`);
  const rest = list.filter(a => !opposite.includes(a) && !(plain && !isMinus(a) && !isPack(a) && a !== item && nameIn(a) === nameIn(item)));
  const there = plain && expand(rest).skills.has(item);
  setRow(id, rest.includes(item) || there ? rest : [...rest, item]);
}

export function dropItem(id, item) {
  const list = row(id);
  if (isMinus(item) && list.includes(item)) return setRow(id, list.filter(a => a !== item));
  if (isPack(item)) return list.includes(item) ? setRow(id, list.filter(a => a !== item)) : fail(msg.notFromLibrary(id, item));
  const name = nameIn(item);
  // The project's own version goes, and the common one from the pack is back.
  if (item !== name && list.includes(item)) return setRow(id, list.filter(a => a !== item));
  const left = list.filter(a => isMinus(a) || isPack(a) || nameIn(a) !== name);
  // The skill comes from a pack: the pack stays, the skill is excluded.
  const still = [...expand(left).skills.values()].some(s => s.name === name);
  if (!still && left.length === list.length) fail(msg.notFromLibrary(id, item));
  setRow(id, still ? [...left, `-${name}`] : left);
}

// --- Projects

export function githubName(remote) {
  const m = remote?.trim().match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(\.git)?\/?$/i);
  // The clone may carry a password in its address. The library only has to recognize the repository.
  return m ? m[1] : remote?.trim().replace(/^(\w+:\/\/)([^/]*)@/, (all, scheme) => (holdsPassword(all) ? scheme : all)) || undefined;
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
  if (top === root) config.projects[name] = { ...(remoteOf(root) && { remote: githubName(remoteOf(root)) }), skills: [] };
  else {
    const parent = targetId(top) ?? newProject(top);
    config.projects[name] = { in: parent, folder: path.relative(top, root).split(path.sep).join('/'), skills: [] };
  }
  if (top === root) device.projects = { ...device.projects, [name]: root };
  // The project already had skills of this library: they go on its list, versions of its own included.
  const main = mainFolder(root);
  for (const [skill, m] of marks.trusted(root)) if (has(m.key) && skillAt(path.join(main, skill))) addItem(name, m.key);
  return name;
}
function newFlat(root, wanted) {
  const home = real(USER) ?? USER;
  const from = [[LIB, ''], [home, '~/']].find(([dir]) => root !== dir && inside(root, dir));
  if (!from) fail(L(`${root} is outside the library and the home folder`, `${root} – вне библиотеки и домашней папки`));
  const name = freeName(wanted ?? path.basename(root));
  const flat = from[1] + path.relative(from[0], root).split(path.sep).join('/');
  if (inside(root, path.join(LIB, OWN))) fail(L('skills/ holds the library itself. Choose another folder', 'В skills/ лежит сама библиотека. Выбери другую папку'));
  config.projects[name] = { flat, skills: [] };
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
  const root = rootOf(id);
  delete config.projects[id];
  if (device.projects) delete device.projects[id];
  return () => root && fs.rmSync(marks.fileOf(root), { force: true });
}

// How a project lives with the library. Every option has a value that suits most people, so none has to be set.
export const OPTIONS = {
  // links – agents' folders lead to .agents/skills; copies – every folder holds files, for Git without links
  files: ['links', 'copies'],
  // what to do with an edit made in the project: ask, take it for everybody, or leave it alone
  edits: EDITS,
  // no – the library does not keep the skills the project has of its own
  store: ['yes', 'no'],
};
export function setOption(id, option, value) {
  if (!OPTIONS[option]) fail(L(`No option ${option}: ${Object.keys(OPTIONS).join(', ')}`, `Нет настройки ${option}: ${Object.keys(OPTIONS).join(', ')}`));
  if (!OPTIONS[option].includes(value)) fail(L(`${option}: ${OPTIONS[option].join(', ')}`, `${option}: ${OPTIONS[option].join(', ')}`));
  if (id === 'global') {
    if (option !== 'files') fail(L('For the global folder only files can be set', 'Для глобальной папки настраивается только files'));
    if (value === 'copies') device.copies = true;
    else delete device.copies;
    return;
  }
  const project = config.projects[id];
  const [first] = OPTIONS[option];
  const written = { files: { copies: ['copies', true] }, edits: { take: ['edits', 'take'], leave: ['edits', 'leave'] }, store: { no: ['store', false] } }[option][value];
  delete project[{ files: 'copies', edits: 'edits', store: 'store' }[option]];
  if (value !== first && written) project[written[0]] = written[1];
}

// --- Packs

const pack = name => config.packs[name] ?? fail(msg.noPack(name));
export function newPack(name, { when, skills = [] }, agree) {
  if (config.packs[name]) fail(L(`Pack ${name} exists`, `Пак ${name} уже есть`));
  if (!when?.trim())
    fail(L('Say when the pack is needed: --when "…"', 'Скажи, когда нужен пак: --when "…"'));
  config.packs[name] = { when: when.trim(), skills: skills.map(i => memberOf(i, agree)) };
}
const memberOf = (item, agree) => (isAddress(item) ? bring(item, agree) : skillRef(item));
export function packAdd(name, items, agree) {
  const { skills } = pack(name);
  const all = [...new Set([...skills, ...items.map(i => memberOf(i, agree))])];
  config.packs[name].skills = all;
  joinedPack(name, all.filter(key => !skills.includes(key)));
}
export function packDrop(name, items) {
  const { skills } = pack(name);
  // A key names one version, a name that is no key of the pack names every version of the skill.
  const goes = key => items.includes(key) || (items.includes(nameIn(key)) && !skills.includes(nameIn(key)));
  const left = skills.filter(key => !goes(key));
  if (left.length === skills.length) fail(L(`${items.join(', ')}: not in the pack`, `${items.join(', ')}: нет в паке`));
  config.packs[name].skills = left;
  follow(name, skills);
}
export function packRename(from, to) {
  pack(from);
  if (config.packs[to]) fail(L(`Pack ${to} exists`, `Пак ${to} уже есть`));
  config.packs = bare(Object.fromEntries(Object.entries(config.packs).map(([k, v]) => [k === from ? to : k, v])));
  for (const id of ids()) setRow(id, row(id).map(i => (i === packItem(from) ? packItem(to) : i)));
  if (!packDir(from)) return;
  if (packDir(to)) fail(L(`${PACKS}/${to} is taken by files of another pack`, `В ${PACKS}/${to} лежат файлы другого пака`));
  stagePack(to, draft(to, packDir(from)));
  stagePack(from, null);
}
const ids = () => ['global', ...Object.keys(config.projects)];
export const packPlaces = name => ids().filter(id => row(id).includes(packItem(name)));
// unpack: the pack's skills stay in the projects one by one.
export function packDelete(name, unpack) {
  const { skills } = pack(name);
  for (const id of packPlaces(name))
    setRow(id, [...new Set(row(id).flatMap(i => (i !== packItem(name) ? [i] : unpack ? skills : [])))]);
  delete config.packs[name];
  if (packDir(name)) stagePack(name, null);
  for (const id of ids()) dropIdle(id);
}
// Minuses that only made sense with the pack go with it.
function dropIdle(id) {
  const { idle } = expand(row(id));
  if (idle.length) setRow(id, row(id).filter(i => !isMinus(i) || !idle.includes(i.slice(1))));
}

export function packEdit(name, { when }) {
  const p = pack(name);
  if (when?.trim()) p.when = when.trim();
}

// --- How the skill is called

export function setMode(key, byName) {
  const next = draft(key, sourceDir(key));
  setManual(next, byName);
  stage(key, next);
}
export const byNameOnly = key => details(sourceDir(key)).manual.claude;

// Which agents get the skill: "shared" for those that read .agents/skills, names of the agents with their own folders.
export function setOnly(ref, list) {
  const next = { ...config.only, [ref]: [...new Set(list ?? [])].sort() };
  if (!list?.length) delete next[ref];
  config.only = bare(next);
}

// --- New skills

export const goodName = name => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) && name.length <= 64;
const checkFree = key => {
  if (!goodName(nameIn(key))) fail(`${key}: ${msg.badName()}`);
  if (has(key)) fail(L(`skills/${key} exists`, `skills/${key} уже есть`));
};

export function newSkill(name, description, project) {
  checkFree(name);
  if (!description?.trim())
    fail(L('Say when the agent should take it: --when "…"', 'Скажи, когда агенту его брать: --when "…"'));
  const dir = path.join(temporaryDir('skl-'), name);
  fs.mkdirSync(dir);
  const text = JSON.stringify(description.trim().replace(/\s+/g, ' '));
  fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${text}\n---\n\n# ${name}\n\n`);
  stage(name, dir);
  if (project) addItem(project, name);
  return ownDir(name);
}

// Agents take the global skill, so a version of the project's own would lie there unused.
function notAbove(id, name) {
  const upper = targets(id)[0].above.get(name);
  if (upper) fail(msg.notGlobal(upper.ref));
}

// A version of a skill for one project: it starts from the common text and remembers it, so news of the common one can come later.
export function variant(key, id) {
  if (id === 'global') fail(L('A version of its own is for a project: a global skill is one for everybody', 'Своя версия бывает у проекта: глобальный скилл один для всех'));
  notAbove(id, nameIn(key));
  const mine = freeKey(nameIn(key), id);
  // Whole: the project needs the files Git does not take too, and the library remembers which they are.
  stage(mine, draft(mine, sourceDir(key)));
  startFrom(mine, key);
  if (config.only?.[key]) setOnly(mine, config.only[key]);
  addItem(id, mine);
  return mine;
}

// A version for everybody: published packs give it out in place of the skill, and here nothing changes.
export function publicVersion(key) {
  const mine = publicKey(key);
  if (has(mine)) fail(L(`${OWN}/${mine} exists, edit it there`, `${OWN}/${mine} уже есть, правь его там`));
  stage(mine, shared(key, mine));
  startFrom(mine, key);
  return mine;
}
// The text a version started from is kept: news of the common one are told by it.
function startFrom(mine, key) {
  remember(key, current(key), sourceDir(key));
  lock.origins[mine] = startOf(key);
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
// A copy of a folder from outside comes to the library.
export function takeFolder(from, name) {
  checkFree(name);
  // A SKILL.md may lie among a person's other files: then only the parts of a skill go with it.
  const base = real(from);
  const loose = path.basename(from) !== name;
  const dir = path.join(temporaryDir('skl-'), name);
  fs.mkdirSync(dir);
  for (const part of fs.readdirSync(base))
    if (part !== '.git' && (!loose || SKILL_PARTS.has(part)))
      copyOne(path.join(base, part), path.join(dir, part));
  stage(name, carry(dir, from));
  noteAuthor(name, from);
  return name;
}

const copiesOf = (id, name) => copiesIn(targets(id)[0], name);
export const everyCopy = (id, name) => {
  const { looked, aside } = copiesOf(id, name);
  return [...looked, ...aside.map(a => a.at)];
};
// What goes when the person takes away a skill past the library. A dead link goes alone: another agent may have the skill itself.
export const pastCopies = (id, { name, code }) => everyCopy(id, name).filter(p => code !== 'dead-link' || brokenLink(p));
// Where the skill is. from: the folder of skills the person chose, needed when the texts differ.
export function local(id, name, from) {
  const all = everyCopy(id, name).filter(skillAt);
  if (!all.length) fail(L(`${id} has no skill ${name}`, `В ${id} нет скилла ${name}`));
  if (from) {
    const dir = path.resolve(targets(id)[0].root, from.replace(/^~(?=$|[\\/])/, USER));
    return all.find(p => path.dirname(p) === dir || (real(dir) && real(path.dirname(p)) === real(dir))) ?? fail(L(`No ${name} in ${from}`, `В ${from} нет ${name}`));
  }
  return all[0];
}

// Copies go to the trash. Links go first, also those that lead to a copy which is moved: nothing would be left behind them.
export function toTrash(id, name, places) {
  const [target] = targets(id);
  const isLink = p => stat(p)?.isSymbolicLink();
  const copies = places.filter(p => !isLink(p));
  const moved = new Set(copies.map(real));
  const behind = asideFolders(target).map(f => path.join(f.dir, name)).filter(p => isLink(p) && moved.has(real(p)));
  for (const p of new Set([...places.filter(isLink), ...behind])) fs.unlinkSync(p);
  copies.forEach(p => trash.put({ name, copy: true, target: id, place: path.relative(target.root, p) }, p));
}
// What clears the way for the text the person chose: the other texts, and copies in folders the library does not look into.
// all: the person has seen every text. Otherwise a different one stays, and the place asks about it.
// An agent that reads only its own folder keeps its copy: nobody would give it another.
function rest(id, name, at, all) {
  const { looked, aside } = copiesOf(id, name);
  const same = p => hash(real(p)) === hash(real(at));
  return [...looked.filter(p => all && p !== at && skillAt(p) && !same(p)), ...aside.filter(a => !a.own && (all || same(a.at))).map(a => a.at)];
}
function chosen(command, id, name, from) {
  const texts = new Map(everyCopy(id, name).filter(skillAt).reverse().map(p => [hash(real(p)), p]));
  if (!from && texts.size > 1) fail(`${name}: ${msg.chooseText(command, id, name, [...texts.values()].reverse().map(p => folderName(targets(id)[0], p)))}`);
  return local(id, name, from);
}
export const outward = dir =>
  files(dir).flatMap(f => {
    const at = path.join(dir, f);
    if (stat(at).isSymbolicLink()) return real(at) && !inside(real(at), real(dir)) ? [`${visible(f)} → ${visible(fs.readlinkSync(at))}`] : [];
    const body = fs.readFileSync(at);
    if (body.includes(0)) return [];
    return body
      .toString('utf8')
      .split('\n')
      .flatMap((l, i) => (/(^|[\s("'`])\.\.\//.test(l) ? [`${visible(f)}:${i + 1}  ${l.trim().slice(0, 120)}`] : []));
  });

// Links that lead nowhere already here: [{ file, to }].
export const deadLinks = dir => files(dir).map(f => [f, path.join(dir, f)]).filter(([, at]) => stat(at).isSymbolicLink() && !real(at)).map(([file, at]) => ({ file, to: fs.readlinkSync(at) }));

// --- What a place has comes to the library

// dir: the text of the place, with the files that Git had not brought there. fill: these files, for every copy of the place.
const written = (target, name, key, dir, fill = []) => {
  const value = hash(dir);
  remember(key, value);
  willKeep(value);
  return () => {
    for (const { missing, from, at } of fill) layFiles(missing, from, at);
    remember(key, value, dir);
    if (!linked(target)) marks.set(target.root, name, { key, version: value });
  };
};

// A skill past the library goes to the projects that need it, through the library.
export function moveOut(id, name, to, folder) {
  const from = chosen('adopt', id, name, folder);
  if (has(name) && current(name) !== hash(real(from))) fail(L(`The library has another ${name}: skl settle ${id} ${name}`, `В библиотеке другой ${name}: skl settle ${id} ${name}`));
  if (!has(name)) {
    stage(name, draft(name, real(from)));
    noteAuthor(name, from);
  }
  to.forEach(t => addItem(t, name));
  const note = keepText(name, real(from));
  const away = everyCopy(id, name);
  return Object.assign(() => (note(), toTrash(id, name, away)), { away });
}

// The place itself will get its copy from sync.
const keepText = (key, dir) => {
  const value = hash(dir);
  remember(key, value);
  willKeep(value);
  return () => remember(key, value, dir);
};

// The copy the person chose may lie where the library does not look: then the place gets its copy anew.
const taken = (target, name, key, dir, whole = dir, fill = []) => {
  if (dirsOf(target).some(d => path.join(d, name) === dir)) return written(target, name, key, whole, fill);
  const keep = keepText(key, dir);
  return () => {
    keep();
    if (!linked(target)) marks.set(target.root, name, null);
  };
};

// The text of a row that inspect() offers to take: a new skill or an accepted edit.
export function take(target, { name, fill, take: { key, dir, mine, whole = mine } }) {
  const fresh = !has(key);
  // The text may be a merged one, and only the place knows what its Git hides.
  if (dir !== mine) carry(dir, mine);
  stage(key, draft(key, dir));
  if (fresh) noteAuthor(key, dir);
  if (!targets(target.id)[0].want.has(key)) addItem(target.id, key);
  return written(target, name, key, whole, fill);
}

// The person names the skill, so its project's Git is not asked. A namesake with another text becomes a version of its own.
export function adopt(id, name, folder) {
  const [target] = targets(id);
  const from = chosen('adopt', id, name, folder);
  if (inside(real(from), LIB) && !target.flat) fail(L(`${name} is already in the library`, `${name} уже в библиотеке`));
  const key = has(name) && current(name) !== hash(from) ? (id === 'global' ? fail(L(`The library has another ${name}: skl settle global ${name}`, `В библиотеке другой ${name}: skl settle global ${name}`)) : freeKey(name, id)) : name;
  const away = rest(id, name, from, true);
  const fresh = !has(key);
  stage(key, draft(key, from));
  if (fresh) noteAuthor(key, from);
  addItem(id, key);
  const note = taken(target, name, key, from);
  return { key, away, after: () => (note(), toTrash(id, name, away)) };
}

// --- A place and the library differ: the person chooses
//   library – the library's text stays, all – the place's edit goes to everybody, mine – the same without a merge,
//   here – the place gets a version of its own, or a key when two versions compete

// look: only a plan is asked for, so two texts that do not fit together are not laid out yet.
export function settle(id, name, keep, folder, look) {
  const [target] = targets(id);
  const rivals = target.rivals.get(name);
  if (rivals) return settleRivals(id, name, rivals, keep);
  if (!target.root || !stat(target.root)) fail(msg.projectAbsent());
  const found = inspect(target).find(r => r.name === name) ?? fail(L(`${id} has no skill ${name}`, `В ${id} нет скилла ${name}`));
  const mark = linked(target) ? null : (marks.trusted(target.root).get(name) ?? null);
  // Another choice ends a merge that waited to be finished by hand.
  let away = [];
  const settled = run => Object.assign(() => {
    run();
    toTrash(id, name, away);
    for (const c of clashes()) if (c.place?.target === id && c.place.name === name) closeClash(c.key);
  }, { away });
  if (keep === 'library') {
    // The replaced copy waits in the trash, so nothing is lost.
    const { looked, aside } = copiesOf(id, name);
    // Only the extra copy goes when the place itself is in order.
    if (found.code === 'doubled') return (away = aside.filter(a => AGENTS.includes(a.agent)).map(a => a.at)), settled(() => {});
    // A skill that leaves this place needs no text; any other gets the library's one.
    if (found.skill || !/^(dropped|twin|unlisted|only-here|own-git)/.test(found.code)) {
      if (!has(found.skill?.ref ?? name)) fail(L(`The library has no ${name}: skl adopt ${id} ${name}`, `В библиотеке нет ${name}: skl adopt ${id} ${name}`));
      if (!found.skill) addItem(id, name);
    }
    away = [...looked, ...aside.filter(a => PAST.includes(found.code) && !a.own).map(a => a.at)];
    return settled(() => mark && marks.set(target.root, name, null));
  }
  const dir = folder || !found.mine ? chosen('settle', id, name, folder) : found.mine;
  // A copy that came without the files Git hides takes nothing out of the library.
  const own = mark?.key ?? found.skill?.ref ?? name;
  // Another computer may have written the mark: then its text is this library's one, less the files that stay on one of them.
  const present = Boolean(mark && has(mark.key) && isText(current(mark.key), mark.version));
  const before = mark && !present ? base(mark.key, mark.version) : null;
  const complete = from => (from || has(own) ? completed(own, dir, from ?? undefined) : { dir, missing: [] });
  const whole = complete(before);
  const fill = [...(found.fill ?? []).filter(f => f.at !== dir), ...(whole.missing.length ? [{ at: dir, missing: whole.missing, from: before ?? sourceDir(own) }] : [])];
  away = rest(id, name, dir, Boolean(folder));
  if (keep === 'here') {
    if (id === 'global') fail(L('A version of its own is for a project: a global skill is one for everybody', 'Своя версия бывает у проекта: глобальный скилл один для всех'));
    notAbove(id, name);
    const key = has(name) || known().some(k => nameIn(k) === name) ? freeKey(name, id) : name;
    stage(key, draft(key, whole.dir));
    if (mark && has(mark.key)) lock.origins[key] = startOf(mark.key, mark.version, version(mark.key, mark.version));
    noteAuthor(key, dir);
    addItem(id, key);
    return bringing(key, [], settled(taken(target, name, key, dir, whole.dir, fill)));
  }
  if (!['all', 'mine'].includes(keep)) fail(L('Choose: library, all, here or mine', 'Выбери: library, all, here или mine'));
  const key = found.skill?.ref ?? (has(name) ? name : adopt(id, name).key);
  let text = whole.dir;
  if (before && mark.key === key && has(key)) {
    if (keep === 'mine') text = complete(null).dir;
    else {
      const merged = joined(key, mark.version, text, [L('library', 'библиотека'), id]);
      if (merged.clash.length) {
        if (look) fail(L(`${key}: the same lines were changed in both texts (${merged.clash.join(', ')}). With --apply both are laid out with marks, and you finish the text there. Or choose one: --keep mine or --keep library`, `${key}: в обоих текстах изменены одни и те же строки (${merged.clash.join(', ')}). С --apply оба лягут рядом с метками, и текст закончишь ты. Или выбери один: --keep mine или --keep library`), 'clash');
        const at = openClash(key, merged, { hidden: hiddenIn(dir), place: { target: id, name, version: hash(dir) } });
        fail(msg.clash(key, merged.clash.join(', '), at), 'clash');
      }
      text = merged.dir;
    }
  } else if (keep === 'all' && mark?.key === key && has(key) && !present)
    fail(L(`The version ${id} started from is not kept. Compare the two and choose: --keep mine or --keep library`, `Версия, от которой правил ${id}, не сохранилась. Сравни обе и выбери: --keep mine или --keep library`));
  if (text !== dir) carry(text, dir);
  const had = has(key) ? keysIn(key) : [];
  stage(key, draft(key, text));
  addItem(id, key);
  return bringing(key, had, settled(taken(target, name, key, dir, whole.dir, fill)));
}

// bring: the files with keys that come to the library with this choice.
const bringing = (key, had, run) => Object.assign(run, { bring: keysIn(key).filter(f => !had.includes(f)).map(f => `${OWN}/${key}/${f}`) });

function settleRivals(id, name, rivals, keep) {
  const names = rivals.map(s => s.ref).join(', ');
  const chosen = rivals.find(s => s.ref === keep) ?? fail(L(`Choose one: ${names}`, `Выбери одну: ${names}`));
  const above = rivals.find(s => s.level);
  if (above && chosen !== above) fail(msg.notGlobal(above.ref));
  const rest = row(id).filter(i => isMinus(i) || isPack(i) || nameIn(i) !== name);
  if (!above) return void setRow(id, [...rest, chosen.ref]);
  const still = [...expand(rest).skills.values()].some(s => s.name === name && s.ref !== above.ref);
  setRow(id, still ? [...rest, `-${name}`] : rest);
}

// The merged text a person has finished goes to the library.
// hidden: what Git hid in the copy of the project; the folder where the text waited has no Git around it.
export function resolve({ key, dir, place, origin, hidden = [] }) {
  const left = marksLeft(dir);
  if (left.length) fail(L(`Marks <<<<<<< are still in: ${left.join(', ')}`, `Метки <<<<<<< ещё остались в: ${left.join(', ')}`));
  stage(key, draft(key, dir, hidden));
  if (origin) lock.origins[key] = origin;
  if (place) remember(key, place.version), willKeep(place.version);
  return () => {
    // The copy whose edit is in the finished text now.
    const mine = place && rootOf(place.target) && everyCopy(place.target, place.name).find(p => skillAt(p) && hash(real(p)) === place.version);
    if (mine) keepHere(place.version, real(mine));
    const root = place && rootOf(place.target);
    if (root) marks.set(root, place.name, { key, version: place.version });
    closeClash(key);
  };
}

// --- Rename, delete and restore

// Whether published packs give out name@public in place of this skill: it was made from it, or a pack holds the skill or has sent it so.
const goesOpen = (key, open) =>
  key !== open && (key === nameIn(key) || lock.origins[open]?.from === key || Object.values(config.packs).some(p => p.skills.includes(key)) || everOpen(key));

// mentions: the places in other skills that still name the old one.
// along: the text for everybody, name@public, under its new key: otherwise the next sending would give out the common text in its place.
// It moves with the skill, or is copied when another version of the skill goes out by it too (copied: true).
export function rename(from, to) {
  const { label } = parse(from);
  const next = label ? `${to}@${label}` : to;
  const pairs = new Map([[from, next]]);
  known().filter(key => nameIn(key) === nameIn(from)).forEach(markHand);
  const open = publicKey(from);
  const along = has(open) && goesOpen(from, open) ? publicKey(to) : null;
  const copied = Boolean(along) && known().some(key => key !== from && nameIn(key) === nameIn(from) && goesOpen(key, open));
  if (along && !copied) pairs.set(open, along);
  [...pairs.values(), ...(copied ? [along] : [])].forEach(checkFree);
  const place = (old, key, dir) => (renameFile(dir, to), passNotes(old, key), stage(key, dir));
  if (copied) place(open, along, shared(open, along));
  for (const [old, key] of pairs) {
    place(old, key, draft(key, sourceDir(old)));
    stage(old, null);
  }
  const swap = i => pairs.get(i) ?? (isMinus(i) && pairs.has(i.slice(1)) ? `-${pairs.get(i.slice(1))}` : i);
  const keysOf = list => bare(Object.fromEntries(Object.entries(list).map(([k, v]) => [swap(k), v])));
  for (const [id, p] of Object.entries(config.packs)) {
    const before = p.skills;
    p.skills = before.map(swap);
    follow(id, before, new Map([[nameIn(from), to]]));
  }
  if (config.needs) config.needs = bare(Object.fromEntries(Object.entries(config.needs).map(([k, v]) => [swap(k), v.map(swap)])));
  if (config.only) config.only = keysOf(config.only);
  for (const group of ['authors', 'doubts', 'byHand']) if (lock[group]) lock[group] = keysOf(lock[group]);
  for (const old of pairs.keys()) setHand(old, 'gone');
  // What an address has got from the public text is remembered under the name it will have there.
  renamed(from, next, to);
  lock.origins = bare(Object.fromEntries(Object.entries(lock.origins).map(([k, o]) => [swap(k), { ...o, from: swap(o.from) }])));
  if (copied) {
    lock.origins[along] = { from: next, base: current(next) };
    if (config.needs?.[open]) config.needs[along] = config.needs[open];
  }
  for (const id of ids()) setRow(id, row(id).map(swap));
  const word = new RegExp(`(^|[^\\w-])${nameIn(from)}([^\\w-]|$)`);
  const mentions = known().flatMap(key =>
    files(sourceDir(key)).flatMap(f => {
      const at = path.join(sourceDir(key), f);
      if (stat(at).isSymbolicLink()) return [];
      const body = fs.readFileSync(at);
      return body.includes(0) ? [] : body.toString('utf8').split('\n').flatMap((l, i) => (word.test(l) ? [`${OWN}/${key}/${f}:${i + 1}`] : []));
    }),
  );
  return { mentions, along, copied };
}

export const neededBy = key =>
  Object.entries(config.needs ?? {}).filter(([, list]) => list.includes(key)).map(([k]) => k);

export function removeSkill(key) {
  const origin = lock.origins[key];
  markHand(key);
  const about = {
    name: nameIn(key),
    ref: key,
    origin,
    author: lock.authors?.[key],
    doubt: lock.doubts?.[key],
    byHand: lock.byHand?.[key],
    hidden: lock.hidden?.[`${OWN}/${key}`],
    rows: Object.fromEntries(ids().filter(id => row(id).includes(key)).map(id => [id, true])),
    packs: Object.keys(config.packs).filter(k => config.packs[k].skills.includes(key)),
    needs: config.needs?.[key],
    neededBy: neededBy(key),
    only: config.only?.[key],
  };
  const kept = draft(key, sourceDir(key));
  for (const id of ids()) setRow(id, row(id).filter(i => i !== key));
  for (const [id, p] of Object.entries(config.packs)) {
    const before = p.skills;
    p.skills = before.filter(r => r !== key);
    const left = follow(id, before).map(p => ({ ...p, order: withTrashed(id, p) }));
    if (left.length) about.flows = { ...about.flows, [id]: left };
  }
  if (config.needs) {
    delete config.needs[key];
    for (const [k, list] of Object.entries(config.needs)) {
      config.needs[k] = list.filter(r => r !== key);
      if (!config.needs[k].length) delete config.needs[k];
    }
  }
  setOnly(key, null);
  delete lock.origins[key];
  // Versions of the deleted skill follow the one it came from itself, and what is known about its author stays with them.
  for (const [k, o] of Object.entries(lock.origins).filter(([, o]) => o.from === key)) {
    if (origin) lock.origins[k] = { ...origin };
    else delete lock.origins[k];
    for (const group of ['authors', 'doubts', 'byHand']) if (lock[group]?.[key]) lock[group][k] ??= lock[group][key];
  }
  for (const group of ['authors', 'doubts']) if (lock[group]) delete lock[group][key];
  setHand(key, 'gone');
  for (const id of ids()) dropIdle(id);
  stage(key, null);
  return () => trash.put(about, kept);
}
// The step as it was before the skills that wait in the trash left it, the last one first: they may come back in any turn.
const withTrashed = (pack, { step, order }) =>
  trash.list().flatMap(e => (e.flows?.[pack] ?? []).filter(p => p.step === step)).reduce(putBack, order);

export function restoreSkill(which) {
  const found = trash.find(which);
  if (found.copy || found.local) return restoreCopy(found);
  const key = found.ref.replace(/^skills\//, '');
  if (!found.folder || isAddress(key)) fail(L(`${found.name} was deleted by an earlier version without its files. Take it from the author again: skl get ${key}`, `${found.name} удалила прежняя версия программы, без файлов. Возьми его у автора заново: skl get ${key}`));
  if (has(key)) fail(L(`skills/${key} exists`, `skills/${key} уже есть`));
  stage(key, draft(key, trash.folderOf(found)));
  if (found.byHand) setHand(key, found.byHand);
  if (found.hidden) lock.hidden = bare({ ...lock.hidden, [`${OWN}/${key}`]: found.hidden });
  if (found.origin) lock.origins[key] = found.origin;
  for (const [group, from] of [['authors', found.author], ['doubts', found.doubt]]) if (from) lock[group] = bare({ ...lock[group], [key]: from });
  for (const id of Object.keys(found.rows)) if (id === 'global' || config.projects[id]) addItem(id, key);
  for (const k of found.packs) if (config.packs[k]) {
    config.packs[k].skills = [...new Set([...config.packs[k].skills, key])];
    if (found.flows?.[k]) welcome(k, found.flows[k]);
  }
  if (found.needs) config.needs = bare({ ...config.needs, [key]: found.needs });
  for (const k of found.neededBy) if (known().includes(k)) config.needs = bare({ ...config.needs, [k]: [...new Set([...(config.needs?.[k] ?? []), key])] });
  if (found.only) setOnly(key, found.only);
  return { ...found, after: () => trash.drop(found.id) };
}
// A copy that was taken away returns to its place. One that was replaced goes to a folder next to the skills, for a person to compare.
export function returnsTo(found) {
  const root = found.target === 'global' ? USER : rootOf(found.target);
  const free = found.place && root && targetId(found.target) && !everyCopy(found.target, found.name).length;
  return free ? path.join(root, found.place) : path.join(mainFolder(rootOf(found.target) ?? USER), '..', `${found.name}.restored`);
}
function restoreCopy(found) {
  const to = returnsTo(found);
  if (stat(to)) fail(L(`${to} exists`, `${to} уже есть`));
  if (!found.folder) fail(L('Its files are gone', 'Файлов нет'));
  return {
    ...found,
    to,
    after() {
      move(trash.folderOf(found), to);
      trash.drop(found.id);
    },
  };
}
