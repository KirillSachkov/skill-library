// The skills of the library: every one is a folder skills/<key>, whoever wrote it and wherever it is used.
// A key is a name, or name@label when the library keeps several versions of one skill: tdd and tdd@shop.
// Changes are staged first, so that a plan shows exactly what will happen, and written together with the decision.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CACHE_DIR, DEVICE_DIR, LIB, lock } from './config.mjs';
import { fail } from './errors.mjs';
import { bare, copyOne, files, hash, normal, real, skillAt, stat, temporaryDir } from './files.mjs';
import { hiddenByGit, hiddenByItself, ownGits, plain } from './git-rules.mjs';
import { L } from './lang.mjs';
import { hasKey } from './leaks.mjs';
import { msg } from './texts.mjs';

export const OWN = 'skills';
export const ownDir = key => path.join(LIB, OWN, key);

// key → a folder with the new content, or null when the skill leaves
const staged = new Map();
const prints = new Map();
// The same for packs/<pack>: the person's texts and pictures that a published pack has in its repository.
const stagedPacks = new Map();
// Files that Git ignores, by the folder that was asked about: '' – the whole library, skills/wiki – a skill with a Git of its own.
const ignored = new Map();
// A folder made by draft() → the files that Git hid where it came from.
const secluded = new Map();
// Texts of a pack's folder that were staged and replaced before the writing: undo may lead back to them.
const passed = [];

export const has = key => (staged.has(key) ? staged.get(key) !== null : skillAt(ownDir(key)));
export function keys() {
  const dir = path.join(LIB, OWN);
  const there = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => !n.startsWith('.') && skillAt(path.join(dir, n))) : [];
  return [...new Set([...there, ...staged.keys()])].filter(has).sort();
}
export const sourceDir = key => (has(key) ? (staged.get(key) ?? ownDir(key)) : fail(msg.noOwn(key)));
export function current(key) {
  if (!prints.has(key)) prints.set(key, hash(sourceDir(key)));
  return prints.get(key);
}

// A folder of its own to prepare the new content in.
export function draft(key, from, hidden) {
  const out = path.join(temporaryDir('skl-'), key);
  fs.cpSync(real(from) ?? from, out, { recursive: true, verbatimSymlinks: true, filter: clean });
  return carry(out, from, hidden);
}
// The copy knows what Git hid in the folder it was made from: stage() writes it down. hidden: these names, when that folder is gone.
export function carry(out, from, hidden = hiddenIn(from)) {
  secluded.set(out, hidden);
  return out;
}
const clean = f => !['__pycache__', '.DS_Store', '.git'].includes(path.basename(f));

export function stage(key, dir) {
  hide(`${OWN}/${key}`, dir);
  // The skill comes back by a command: it is not a folder that somebody has put there.
  if (dir && lock.byHand?.[key] === 'gone' && !skillAt(ownDir(key))) delete lock.byHand[key];
  staged.set(key, dir);
  prints.delete(key);
  if (dir) remember(key, current(key));
}
export function unstage() {
  staged.clear();
  prints.clear();
  stagedPacks.clear();
  passed.length = 0;
  ignored.clear();
  secluded.clear();
  keyed.clear();
  own.clear();
}
export function writeStaged() {
  for (const [key, dir] of staged) {
    const at = ownDir(key);
    if (skillAt(at)) remember(key, hash(at), at);
    if (dir) remember(key, hash(dir), dir);
    if (dir && skillAt(at) && hash(at) === hash(dir)) continue;
    replace(at, dir);
  }
  for (const [pack, dir] of stagedPacks) {
    const at = path.join(LIB, PACKS, pack);
    for (const text of [stat(at) && at, dir]) if (text) keep(hash(text), text);
    replace(at, dir);
  }
  for (const text of passed) keep(hash(text), text);
  unstage();
}
function replace(at, dir) {
  const next = `${at}.${process.pid}.tmp`;
  if (dir) {
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.cpSync(dir, next, { recursive: true, verbatimSymlinks: true, filter: clean });
  }
  fs.rmSync(at, { recursive: true, force: true });
  if (dir) fs.renameSync(next, at);
}

// --- The files of a published pack

export const PACKS = 'packs';
export function packFolders() {
  const dir = path.join(LIB, PACKS);
  const there = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && /^[a-z0-9][a-z0-9-]*$/.test(e.name)).map(e => e.name) : [];
  return [...new Set([...there, ...stagedPacks.keys()])].filter(packDir).sort();
}
export function packDir(pack) {
  if (stagedPacks.has(pack)) return stagedPacks.get(pack);
  const at = path.join(LIB, PACKS, pack);
  return stat(at)?.isDirectory() ? at : null;
}
export function stagePack(pack, dir) {
  hide(`${PACKS}/${pack}`, dir);
  if (stagedPacks.get(pack)) passed.push(stagedPacks.get(pack));
  stagedPacks.set(pack, dir);
}
export const packVersion = (pack, value) => textOf(value, [`${PACKS}/${pack}`], () => true);

// --- What leaves this computer
// A cache beside a skill stands here only: Git does not take it, so neither does a published pack, and another computer does not have it.
// A file with keys, .env, stays whatever Git thinks of it: there may be no Git at all. Its example is written for others.

const KEYS = /(^|\/)\.env(\.(?!(example|sample|template)$)[^/]*)?$/i;
// Whether a file of the library, named from its root, holds keys: .env, or a file that stays because Git hides it and that has a key inside.
// The repository of the library is the person's own, but a key in it goes to a server and to every computer, so it goes only by their word.
// text: what to read when the file itself is not the one asked about, null – it cannot be read.
export function holdsKeys(file, text = () => (stat(path.join(LIB, file))?.isFile() ? contents(path.join(LIB, file)) : undefined)) {
  const [group, name, ...rest] = file.split('/');
  const inside = [OWN, PACKS].includes(group) && rest.length > 0;
  // Under a name that everybody knows may stand a text that came from where Git hides it.
  const hidden = () => stays(`${group}/${name}`)(rest.join('/')) || notesOf(`${group}/${name}`).doubted(rest.join('/'));
  const named = KEYS.test(file);
  if (!named && !(inside && hidden())) return false;
  const body = text();
  if (body === undefined) return false;
  return named || KEPT_IN.test(file) || body === null || (!body.includes(0) && hasKey(body.toString('utf8')));
}
// The files with keys in a skill of the library, also in a text that is not written yet.
const keyed = new Map();
export function keysIn(key) {
  const id = `${key} ${current(key)}`;
  if (!keyed.has(id)) keyed.set(id, files(sourceDir(key)).filter(f => holdsKeys(`${OWN}/${key}/${f}`, () => contents(path.join(sourceDir(key), f)))));
  return keyed.get(id);
}
// Those of them that nobody else has seen and that hold a key for sure: neither a name alone nor what the author of the skill gives out.
const own = new Map();
export function ownKeys(key) {
  const id = `${key} ${current(key)}`;
  if (own.has(id)) return own.get(id);
  const list = keysIn(key).filter(f => KEYS.test(f) || hasKey((contents(path.join(sourceDir(key), f)) ?? '').toString('utf8')));
  const origin = list.length ? lock.origins[key] : null;
  const theirs = origin?.commit ? version(key, origin.base) : null;
  own.set(id, theirs ? list.filter(f => !sameText(path.join(theirs, f), path.join(sourceDir(key), f))) : list);
  return own.get(id);
}
// Names that programs give to files with keys. Of a file that everybody sees the name alone says nothing: it may be an example.
const KEPT_IN = /(^|\/)(\.envrc|\.netrc|\.npmrc|\.pypirc|\.htpasswd|(credentials?|secrets?|passwords?|tokens?)(\.\w+)?|id_(rsa|dsa|ecdsa|ed25519)|[^/]+\.(pem|key|p8|p12|pfx|jks|keystore|kdbx|ppk|asc))$/i;
// null: this user may not read it.
export function contents(at) {
  try {
    return fs.readFileSync(at);
  } catch {
    return null;
  }
}
function ask(dir, args) {
  const run = spawnSync('git', ['ls-files', '-o', '-i', '-z', '--exclude-standard', ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 26 });
  return run.status || run.error ? [] : run.stdout.split('\0').filter(Boolean);
}
// The rules alone, for files the library's Git does not see by itself: those of a skill with a Git of its own.
function byRules(names) {
  const run = spawnSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], { cwd: LIB, encoding: 'utf8', input: names.join('\0'), maxBuffer: 1 << 26 });
  return run.status || run.error ? [] : run.stdout.split('\0').filter(Boolean);
}
// Two files with one content, whatever line endings Git on Windows has given them. A link is not a text.
export function sameText(a, b) {
  const [x, y] = [a, b].map(at => (stat(at)?.isFile() ? normal(fs.readFileSync(at)) : null));
  return Boolean(x && y && x.equals(y));
}
// Whether Git of the library sees nothing of a folder in it: a Git of its own, inside or behind a link, is asked too.
const apart = at => Boolean(stat(at)) && (stat(at).isSymbolicLink() || ownGits(at).length > 0);
// place: where the folder stands in the library, skills/wiki.
function ignoredIn(place) {
  if (ignored.has(place)) return ignored.get(place);
  const at = path.join(LIB, place);
  const own = apart(at);
  if (!own && !ignored.has('')) ignored.set('', plain(ofLibrary()));
  ignored.set(place, own ? plain(ofOwnGit(at, place, stat(at).isSymbolicLink())) : ignored.get(''));
  return ignored.get(place);
}
// Where Git ignores the whole library, it says nothing about its files.
function ofLibrary() {
  const list = ask(LIB, ['--', 'skills.json', OWN, PACKS]);
  return list.includes('skills.json') ? [] : list;
}
function ofOwnGit(at, place, link) {
  const all = files(at);
  const theirs = [...new Set(['', ...ownGits(real(at) ?? at)])].flatMap(sub => ask(path.join(real(at) ?? at, sub), ['--', '.']).map(f => (sub ? `${sub}/${f}` : f)));
  // A link may lead into a folder that its project ignores whole.
  const own = link && all.every(f => theirs.includes(f)) ? [] : theirs;
  // Git answers nothing about a path behind a link, so another name stands in its place.
  const asked = link ? `${place}.link` : place;
  const list = byRules(['skills.json', ...all.map(f => `${asked}/${f}`)]);
  return [...own.map(f => `${place}/${f}`), ...(list.includes('skills.json') ? [] : list.map(f => place + f.slice(asked.length)))];
}
const stays = place => {
  const list = ignoredIn(place);
  const noted = noting(lock.hidden?.[place]);
  return f => KEYS.test(f) || noted(f) || list.has(`${place}/${f}`.normalize('NFC'));
};
// lock.hidden – skills/wiki@shop → the files that Git hid in the folder the text came from, "cache/" for all of a folder.
// A rule may stand where the text does not take it along: in .git/info/exclude, in the project around the skill, in a rule about the former place.
// So the files are named, and no pack takes them. The repository of the library does: the person's other computers need them,
// and a sync there would take a file that the library does not have for a former one.
// "!notes.txt" – the person has said that this one is for everybody: the name stays, or the other computer and the next text would bring it back.
// "?config.json" – the library held such a file openly, and a text came for it that Git hides: it is asked about before it goes out.
// A name that begins with such a sign itself has a backslash before it, as in .gitignore: written() and read().
const MARK = /^[!?]/;
export const written = file => file.replace(/^[!?\\]/, '\\$&');
const read = name => name.replace(/^\\([!?\\])/, '$1');
// What stands in a new list, for the windows: { sign: '', '!' or '?', file }.
export const noted = name => (MARK.test(name) ? { sign: name[0], file: name.slice(1) } : { sign: '', file: read(name) });
const noting = (list = []) => {
  const among = names => f => names.some(n => f === n || (n.endsWith('/') && f.startsWith(n)));
  const names = [...plain(list)].map(noted);
  const [opened, doubted, hides] = ['!', '?', ''].map(sign => among(names.filter(n => n.sign === sign).map(n => n.file)));
  const said = f => opened(f.normalize('NFC'));
  return Object.assign(f => hides(f.normalize('NFC')) && !said(f), { opened: said, doubted: f => doubted(f.normalize('NFC')) && !said(f) });
};
export const notesOf = place => noting(lock.hidden?.[place]);

// The files of a folder that Git hides.
export function hiddenIn(from) {
  if (secluded.has(from)) return secluded.get(from);
  if (!stat(from)) return [];
  const [group, name, ...deeper] = path.relative(LIB, from).split(path.sep);
  const all = files(real(from) ?? from).filter(f => !KEYS.test(f));
  if ([OWN, PACKS].includes(group) && name && !deeper.length) return all.filter(stays(`${group}/${name}`));
  return hiddenByGit(real(from) ?? from).filter(f => !KEYS.test(f));
}
const libraryInGit = () => !spawnSync('git', ['rev-parse', '--git-dir'], { cwd: LIB }).status;

// Writes down what stays of a new text, so that it does not leave under the new name, in another version of the skill or without its Git.
// A name once written stays: the copy of another project knows nothing about it.
function hide(place, dir) {
  if (!dir) return void (lock.hidden && delete lock.hidden[place]);
  const at = path.join(LIB, place);
  const others = versionsOf(place);
  const doubts = others.map(o => notesOf(o.place).doubted);
  const names = new Set([...(secluded.get(dir) ?? []), ...(apart(at) ? hiddenIn(at) : []), ...others.flatMap(o => hiddenIn(o.dir))]);
  const here = files(dir);
  const open = openFiles(others);
  const list = here.filter(f => names.has(f) && !open(f));
  // Another version that is staged after this one asks this folder.
  secluded.set(dir, list);
  const doubted = here.filter(f => open(f) && !notesOf(place).opened(f) && ((names.has(f) && !open(f, path.join(dir, f))) || doubts.some(d => d(f))));
  note(place, doubted.map(f => `?${f}`));
  if (!list.length) return;
  // Rules of the library may reach the new place too, and those inside the folder go along with it.
  const ruled = byRules(['skills.json', ...list.map(f => `${place}/${f}`)]);
  const deaf = ruled.includes('skills.json') || !libraryInGit();
  const reached = plain(deaf ? [] : [...ruled, ...hiddenByItself(dir, here).map(f => `${place}/${f}`)]);
  const left = list.filter(f => !reached.has(`${place}/${f}`.normalize('NFC')));
  note(place, byFolders(left, here).map(written));
}
function note(place, names) {
  if (names.length) lock.hidden = bare({ ...lock.hidden, [place]: [...new Set([...(lock.hidden?.[place] ?? []), ...names])].sort() });
}
// A folder with a lot in it, node_modules, is one name when all of it stays.
export function byFolders(list, all) {
  const above = f => f.split('/').slice(0, -1).map((_, i, way) => `${way.slice(0, i + 1).join('/')}/`);
  const count = names => names.reduce((sum, f) => (above(f).forEach(d => sum.set(d, (sum.get(d) ?? 0) + 1)), sum), new Map());
  const [some, every] = [count(list), count(all)];
  return [...new Set(list.map(f => above(f).find(d => some.get(d) > 20 && some.get(d) === every.get(d)) ?? f))];
}
// All versions of one skill in the library, by the place of one, skills/wiki@shop: [{ place, dir }].
const versionsOf = place => (place.startsWith(`${OWN}/`) ? keys().filter(key => nameOf(key) === nameOf(place.slice(OWN.length + 1))).map(key => ({ place: `${OWN}/${key}`, dir: sourceDir(key) })) : []);
// The library holds such a file for everybody already, in one of the versions: a project that keeps its copy out of its own Git hides nothing.
// With at the text there has to be the same too. A new text is asked about before it goes out: see secluded in src/pack-build.mjs.
function openFiles(versions) {
  const open = new Map();
  for (const { dir } of versions) {
    const closed = new Set(hiddenIn(dir));
    for (const f of files(dir)) if (!KEYS.test(f) && !closed.has(f)) open.set(f.normalize('NFC'), [...(open.get(f.normalize('NFC')) ?? []), path.join(dir, f)]);
  }
  return (f, at) => {
    const there = open.get(f.normalize('NFC')) ?? [];
    return at ? there.some(one => sameText(one, at)) : there.length > 0;
  };
}
// The files of a folder that may leave, and those that stay, by their places in the library.
export function outgoing(dir, place) {
  const stay = stays(place);
  return files(dir).filter(f => !stay(f));
}
export const staying = (dir, place) => files(dir).filter(stays(place)).map(f => `${place}/${f}`);
// The marks go along when a skill gets another key: under it no other version tells them.
export function passNotes(from, to) {
  const list = lock.hidden?.[`${OWN}/${from}`];
  if (list) lock.hidden = bare({ ...lock.hidden, [`${OWN}/${to}`]: list });
}
// --- Files that a Git has not brought
// A copy of a project on another computer comes without the files its Git hides, and nobody has deleted them there.
// The library on another computer comes without the files its own Git does not hold, and nobody has deleted those either: lock.partial.

// Which of these files the Git around a folder has had in one of its commits.
function everHeld(cwd, names) {
  // Windows limits the length of a command.
  const run = spawnSync('git', ['--literal-pathspecs', 'log', '--format=', '--name-only', '--relative', '-z', '--', ...(names.length > 50 ? ['.'] : names)], { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
  return plain(run.status || run.error ? [] : run.stdout.split(/[\0\n]/).filter(Boolean));
}
// from: the text of the library under key that the copy was made from, the present one or an earlier.
// A file that the project shows to everybody and has taken out by a commit is a deletion, whatever another project hides.
function lacks(key, dir, from) {
  const there = plain(files(dir));
  // A file in place of a folder, or the same name in other letters, is what stands there now.
  const free = f => !stat(path.join(dir, f)) && f.split('/').slice(0, -1).every((_, i, way) => stat(path.join(dir, ...way.slice(0, i + 1)))?.isDirectory() ?? true);
  const missing = files(from).filter(f => !there.has(f.normalize('NFC')) && free(f));
  if (!missing.length) return [];
  const hides = new Set(hiddenByGit(dir, missing));
  const known = missing.filter(f => !hides.has(f)).filter(stays(`${OWN}/${key}`));
  const deleted = known.length ? everHeld(dir, known) : new Set();
  return missing.filter(f => hides.has(f) || (known.includes(f) && !deleted.has(f.normalize('NFC'))));
}
// { dir, missing }: the copy with these files of the library in it; the folder itself when it lacks nothing.
export function completed(key, dir, from = sourceDir(key)) {
  const missing = lacks(key, real(dir) ?? dir, from);
  if (!missing.length) return { dir, missing };
  const out = draft(nameOf(key), dir);
  layFiles(missing, from, out);
  return { dir: out, missing };
}
export function layFiles(list, from, to) {
  for (const f of list.filter(f => !stat(path.join(to, f)))) {
    fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
    copyOne(path.join(from, f), path.join(to, f));
  }
}
// lock.partial – the fingerprint of a text → the fingerprint of what another computer gets of it, because some files
// stay on this one. Written before every saving: notePartial() in src/library-git.mjs. It speaks to the other computers only:
// this one has had the whole text, so for it a file that is gone is gone, and a text without it is another text.
const partial = value => (hadHere(value) ? undefined : lock.partial?.[value]);
const lesser = value => lock.partial?.[value] ?? value;
// value: a text that stands here, version: one that is written down. When the library here never had that one, another computer has
// written it, and the two are the same text once the files that stay on one computer are left aside.
export const isText = (value, version) => Boolean(value && version) && (value === version || (!hadHere(version) && lesser(value) === lesser(version)));
export const isCurrent = (key, value) => value === current(key) || partial(value) === current(key);
// The fingerprint of a text without these files: [{ file, body }], body – the text another computer has instead.
export function without(dir, list) {
  if (!dir) return null;
  const out = path.join(temporaryDir('skl-'), 'text');
  fs.cpSync(real(dir) ?? dir, out, { recursive: true, verbatimSymlinks: true, filter: clean });
  for (const { file, body } of list) {
    if (body === undefined) fs.rmSync(path.join(out, file), { force: true });
    else fs.writeFileSync(path.join(out, file), body);
  }
  return hash(out);
}
// The text a copy was made from, for a merge: without the files that did not come here.
export const base = (key, value) => version(key, value) ?? version(key, partial(value));
export const isKept = value => fs.existsSync(kept(value));
// A copy of a skill without what stays: for a text that is going to leave.
export function shared(key, name = key) {
  const from = sourceDir(key);
  const stay = stays(`${OWN}/${key}`);
  if (stay('SKILL.md')) fail(heldBack(key));
  const out = draft(name, from);
  for (const f of files(out).filter(stay)) fs.rmSync(path.join(out, f));
  return out;
}
export const isHeld = key => stays(`${OWN}/${key}`)('SKILL.md');
const byList = key => noting(lock.hidden?.[`${OWN}/${key}`])('SKILL.md');
export const heldBack = key => byList(key) ? L(`Git hides ${OWN}/${key}/SKILL.md where the skill comes from, so it is not published`, `Git скрывает ${OWN}/${key}/SKILL.md там, откуда пришёл скилл, поэтому он не публикуется`) : L(`Git of the library ignores ${OWN}/${key}/SKILL.md, so the skill cannot leave this computer`, `Git библиотеки не берёт ${OWN}/${key}/SKILL.md, поэтому скилл не может уйти с этого компьютера`);
// Where the rule is written that keeps the file: .gitignore:3.
export function ruleOf(key) {
  const at = ownDir(key);
  if (byList(key)) return L('"hidden" of skills.lock.json', '"hidden" файла skills.lock.json');
  for (const [cwd, file] of [[LIB, `${OWN}/${key}/SKILL.md`], [real(at) ?? at, 'SKILL.md']]) {
    const run = spawnSync('git', ['check-ignore', '-v', '--no-index', file], { cwd, encoding: 'utf8' });
    const [, rule] = run.stdout?.match(/^(.+:\d+):.*\t/) ?? [];
    if (rule) return cwd === LIB ? rule : `${OWN}/${key}/${rule}`;
  }
  return '.gitignore';
}
// The fingerprint of what leaves.
export const outgoingPrint = (dir, place) => hash(dir, outgoing(dir, place));
// What a version was made from. open: the same text without the files that stay on one computer, for the others to compare with.
export const startOf = (from, value = current(from), dir = sourceDir(from)) => ({ from, base: value, ...(dir && { open: outgoingPrint(dir, `${OWN}/${from}`) }) });

// --- Versions
// lock.versions keeps the fingerprints of every text the library had under a key, the newest first.
// They tell an old copy from an edited one. The texts themselves wait in the cache and in the Git of the library.

// texts.log beside the settings – the fingerprint of every text that the library has had on this computer, one a line. The cache may be deleted.
const HAD = path.join(DEVICE_DIR, 'texts.log');
let had = null;
function hadTexts() {
  if (had) return had;
  const cached = path.join(CACHE_DIR, 'versions');
  // A computer that worked before the list was kept knows its texts by the cache.
  const list = fs.existsSync(HAD) ? fs.readFileSync(HAD, 'utf8').split('\n') : fs.existsSync(cached) ? fs.readdirSync(cached) : [];
  return (had = new Set(list.filter(Boolean)));
}
const hadHere = value => hadTexts().has(value);
function noteHad(value) {
  if (hadHere(value) && fs.existsSync(HAD)) return;
  hadTexts().add(value);
  fs.mkdirSync(DEVICE_DIR, { recursive: true });
  if (fs.existsSync(HAD)) fs.appendFileSync(HAD, `${value}\n`);
  else fs.writeFileSync(HAD, `${[...hadTexts()].join('\n')}\n`);
}
// The library has come anew from its repository, without the files that Git does not hold.
export function forgetTexts() {
  had = new Set();
  fs.mkdirSync(DEVICE_DIR, { recursive: true });
  fs.writeFileSync(HAD, '');
}

const KEEP = 200;
const kept = value => path.join(CACHE_DIR, 'versions', value);
export function remember(key, value, dir) {
  markHand(key);
  // A library that no command has written yet, of an older version: everything in it was here before the program began to ask.
  if (untouched()) for (const k of keys()) if (!staged.has(k)) lock.versions[k] ??= [current(k)];
  const list = lock.versions[key] ?? [];
  if (list[0] !== value) lock.versions[key] = [value, ...list.filter(v => v !== value)].slice(0, KEEP);
  if (dir) keepHere(value, dir);
}
// Only on this computer, the list of the library stays as it is.
export function keepHere(value, dir) {
  noteHad(value);
  keep(value, dir);
}
// The skills of authors say nothing: they came with their origins.
const untouched = () => !Object.keys(lock.versions).some(key => !lock.origins[key]);
// lock.byHand – key → how the folder came past the commands of the program, so nobody was asked whose it is:
//   "ask" – nobody has said it yet, "mine" – the person has, "gone" – the skill was deleted, and what stands under its name now is another one
// The versions are the trace of every command, so without them nothing but a hand could have put the folder here.
export function cameByHand(key) {
  const said = lock.byHand?.[key];
  if (said) return said === 'ask' || (said === 'gone' && skillAt(ownDir(key)));
  if (lock.origins[key] || untouched() || lock.versions[key]?.length || !skillAt(ownDir(key))) return false;
  // It went out as the person's own before the program began to ask.
  return !Object.values(lock.published ?? {}).some(p => Object.hasOwn(p?.skills ?? {}, nameOf(key)));
}
export const setHand = (key, value) => (lock.byHand = bare({ ...lock.byHand, [key]: value }));
export const markHand = key => void (!lock.byHand?.[key] && cameByHand(key) && setHand(key, 'ask'));
function keep(value, dir) {
  if (fs.existsSync(kept(value))) return;
  fs.mkdirSync(path.dirname(kept(value)), { recursive: true });
  const next = `${kept(value)}.${process.pid}`;
  fs.cpSync(real(dir), next, { recursive: true, verbatimSymlinks: true, filter: clean });
  try {
    fs.renameSync(next, kept(value));
  } catch {
    // Another command has just written the same text.
    fs.rmSync(next, { recursive: true, force: true });
  }
}
// Somebody's library has written this text down under one of these names. Whether a copy of it may go says isOld().
export const knows = (name, value) =>
  Object.entries(lock.versions).some(([key, list]) => key.split('@')[0] === name && list.some(v => isText(value, v)));

// Whether the library here has had this text or can bring it back: only then a copy of it may go without a word.
// The records alone do not prove it: another computer has written them, and it may have a file that never came here.
const found = new Map();
// Texts of copies that the decision under way is going to keep: its plan is shown before that.
const promised = new Set();
export const willKeep = value => void promised.add(value);
export function isOurs(name, value) {
  const among = Object.keys(lock.versions).filter(key => nameOf(key) === name);
  if (hadHere(value) || promised.has(value) || among.some(key => has(key) && current(key) === value)) return true;
  const id = `${name} ${value}`;
  if (!found.has(id)) found.set(id, among.some(key => version(key, value)));
  return found.get(id);
}
export const isOld = (name, value) => knows(name, value) && isOurs(name, value);

// The folder with an earlier text, or null when it is nowhere: the cache first, then the Git of the library.
export const version = (key, value) => textOf(value, [...new Set([key, key.split('@')[0]])].map(name => `${OWN}/${name}`), skillAt);
function textOf(value, places, fits) {
  if (!value) return null;
  if (fs.existsSync(kept(value))) return kept(value);
  const git = (args, env) => spawnSync('git', args, { cwd: LIB, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, ...env } });
  const prefix = git(['rev-parse', '--show-prefix']).stdout?.trim() ?? '';
  for (const place of places)
    for (const commit of (git(['log', '-n', '100', '--format=%H', '--', place]).stdout ?? '').split('\n').filter(Boolean)) {
      const out = temporaryDir('skl-');
      const env = { GIT_INDEX_FILE: path.join(out, 'index') };
      const to = path.join(out, 'skill');
      if (git(['read-tree', `${commit}:${prefix}${place}`], env).status) continue;
      fs.mkdirSync(to);
      git(['-c', 'core.autocrlf=false', 'checkout-index', '-a', '-f', `--prefix=${to}/`], env);
      if (!fits(to) || hash(to) !== value) continue;
      fs.mkdirSync(path.dirname(kept(value)), { recursive: true });
      fs.cpSync(to, kept(value), { recursive: true, verbatimSymlinks: true });
      return kept(value);
    }
  return null;
}

// --- Merge
// Three texts: the one both sides started from, the library's and the new one. Files changed on one side are taken,
// files changed on both are merged line by line. clash names the files where the same lines differ.
export function merge(key, base, ours, theirs, labels = ['library', 'new']) {
  const out = path.join(temporaryDir('skl-'), key);
  fs.mkdirSync(out, { recursive: true });
  const clash = [];
  const [b, o, t] = [base, ours, theirs].map(dir => new Map(dir ? files(dir).map(f => [f, path.join(dir, f)]) : []));
  const body = at => (at === undefined ? null : stat(at).isSymbolicLink() ? Buffer.from(`\0${fs.readlinkSync(at)}`) : normal(fs.readFileSync(at)));
  const same = (x, y) => (x === null || y === null ? x === y : x.equals(y));
  for (const file of new Set([...b.keys(), ...o.keys(), ...t.keys()])) {
    const [x, y, z] = [b, o, t].map(m => body(m.get(file)));
    const to = path.join(out, file);
    const take = at => {
      if (at === undefined) return;
      fs.mkdirSync(path.dirname(to), { recursive: true });
      copyOne(at, to);
    };
    if (same(y, z) || same(z, x)) take(o.get(file));
    else if (same(y, x)) take(t.get(file));
    else if (y === null || z === null || y.includes(0) || z.includes(0) || x?.includes(0)) {
      take(o.get(file) ?? t.get(file));
      clash.push(file);
    } else {
      // Without the difference in line endings that Git on Windows makes.
      const room = temporaryDir('skl-');
      const [before, left, right] = [x ?? '', y, z].map((text, i) => {
        const at = path.join(room, String(i));
        fs.writeFileSync(at, text);
        return at;
      });
      const run = spawnSync('git', ['merge-file', '-p', '-L', labels[0], '-L', 'before', '-L', labels[1], left, before, right], { maxBuffer: 1 << 26 });
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, run.stdout);
      fs.chmodSync(to, fs.statSync(o.get(file)).mode);
      if (run.status) clash.push(file);
    }
  }
  return { dir: out, clash };
}

// The same lines were changed on both sides. The merged text with marks waits in a folder, a person or an agent
// finishes it there, and "skl resolve" takes it. then: what to write down after that.
const CLASH = path.join(DEVICE_DIR, 'merge');
export function openClash(key, merged, then) {
  const at = path.join(CLASH, key);
  fs.rmSync(at, { recursive: true, force: true });
  fs.mkdirSync(at, { recursive: true });
  fs.cpSync(merged.dir, path.join(at, 'skill'), { recursive: true, verbatimSymlinks: true });
  fs.writeFileSync(path.join(at, 'then.json'), JSON.stringify({ library: LIB, clash: merged.clash, ...then }, null, 2));
  return path.join(at, 'skill');
}
export function clashes() {
  if (!fs.existsSync(CLASH)) return [];
  return fs
    .readdirSync(CLASH)
    .filter(key => fs.existsSync(path.join(CLASH, key, 'then.json')))
    .map(key => ({ key, dir: path.join(CLASH, key, 'skill'), ...JSON.parse(fs.readFileSync(path.join(CLASH, key, 'then.json'), 'utf8')) }))
    .filter(c => c.library === LIB);
}
export function marksLeft(dir) {
  return files(dir).filter(f => stat(path.join(dir, f)).isFile() && /^(<{7}|>{7}) /m.test(fs.readFileSync(path.join(dir, f), 'latin1')));
}
export const closeClash = key => fs.rmSync(path.join(CLASH, key), { recursive: true, force: true });

// --- Where a skill came from: owner/repo@name of its author, or another key of the library it is a version of

export const originOf = key => lock.origins[key] ?? null;
// The author's version a skill descends from, through the common skill it may be a version of: { from, commit } or null.
export function authorship(key) {
  for (let at = key, left = 9; at && left; left--) {
    const origin = lock.origins[at];
    if (!origin?.from) return null;
    if (origin.from.includes('/')) return origin;
    at = origin.from;
  }
  return null;
}
export function authorOf(key) {
  const from = authorship(key)?.from;
  return from ? from.slice(0, from.lastIndexOf('@')) : null;
}
// The skill and the skills of the library it is a version of, up to the first one.
export function line(key) {
  const all = [key];
  for (let from = lock.origins[key]?.from; from && !from.includes('/') && !all.includes(from); from = lock.origins[from]?.from) all.push(from);
  return all;
}
// The version of a skill that a published pack takes instead of the skill itself.
export const PUBLIC = 'public';
export const publicKey = key => `${nameOf(key)}@${PUBLIC}`;
export const freeKey = (name, label) => {
  const tidy = label.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '') || 'other';
  // A project or an author may be called "public" too, and their texts must not go out under that name.
  for (let i = tidy === PUBLIC ? 2 : 1; ; i++) {
    const key = `${name}@${tidy}${i === 1 ? '' : `-${i}`}`;
    if (!has(key)) return key;
  }
};
export const nameOf = key => key.split('@')[0];
