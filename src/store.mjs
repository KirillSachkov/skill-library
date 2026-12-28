// The skills of the library: every one is a folder skills/<key>, whoever wrote it and wherever it is used.
// A key is a name, or name@label when the library keeps several versions of one skill: tdd and tdd@shop.
// Changes are staged first, so that a plan shows exactly what will happen, and written together with the decision.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CACHE_DIR, DEVICE_DIR, LIB, lock } from './config.mjs';
import { fail } from './errors.mjs';
import { files, hash, normal, real, skillAt, stat, temporaryDir } from './files.mjs';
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
export function draft(key, from) {
  const out = path.join(temporaryDir('skl-'), key);
  fs.cpSync(real(from) ?? from, out, { recursive: true, verbatimSymlinks: true, filter: clean });
  return out;
}
const clean = f => !['__pycache__', '.DS_Store', '.git'].includes(path.basename(f));

export function stage(key, dir) {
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
  if (stagedPacks.get(pack)) passed.push(stagedPacks.get(pack));
  stagedPacks.set(pack, dir);
}
export const packVersion = (pack, value) => textOf(value, [`${PACKS}/${pack}`], () => true);

// --- What leaves this computer
// A cache beside a skill stands here only: Git does not take it, so neither does a published pack, and another computer does not have it.
// A file with keys, .env, stays whatever Git thinks of it: there may be no Git at all. Its example is written for others.

const KEYS = /(^|\/)\.env(\.(?!(example|sample|template)$)[^/]*)?$/i;
function ask(dir, args) {
  const run = spawnSync('git', ['ls-files', '-o', '-i', '-z', '--exclude-standard', ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 26 });
  return run.status || run.error ? [] : run.stdout.split('\0').filter(Boolean);
}
// place: where the folder stands in the library, skills/wiki.
function ignoredIn(place) {
  const at = path.join(LIB, place);
  // Git of the library sees nothing inside a folder with a Git of its own or behind a link: that Git is asked.
  const own = stat(at)?.isSymbolicLink() || Boolean(stat(path.join(at, '.git')));
  const key = own ? place : '';
  if (!ignored.has(key)) {
    const list = own ? ask(real(at) ?? at, ['--', '.']) : ask(LIB, ['--', 'skills.json', OWN, PACKS]);
    // Where Git ignores the whole folder, it says nothing about its files.
    const whole = own ? files(at).every(f => list.includes(f)) : list.includes('skills.json');
    ignored.set(key, new Set(whole ? [] : list.map(f => (own ? `${place}/${f}` : f).normalize('NFC'))));
  }
  return ignored.get(key);
}
const stays = place => {
  const list = ignoredIn(place);
  return f => KEYS.test(f) || list.has(`${place}/${f}`.normalize('NFC'));
};
// The files of a folder that may leave, and those that stay, by their places in the library.
export function outgoing(dir, place) {
  const stay = stays(place);
  return files(dir).filter(f => !stay(f));
}
export const staying = (dir, place) => files(dir).filter(stays(place)).map(f => `${place}/${f}`);
// The fingerprint of what leaves.
export const outgoingPrint = (dir, place) => hash(dir, outgoing(dir, place));

// --- Versions
// lock.versions keeps the fingerprints of every text the library had under a key, the newest first.
// They tell an old copy from an edited one. The texts themselves wait in the cache and in the Git of the library.

const KEEP = 200;
const kept = value => path.join(CACHE_DIR, 'versions', value);
export function remember(key, value, dir) {
  const list = lock.versions[key] ?? [];
  if (list[0] !== value) lock.versions[key] = [value, ...list.filter(v => v !== value)].slice(0, KEEP);
  if (dir) keep(value, dir);
}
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
// The library had this text under one of these names, so a copy of it can be replaced without a loss.
export const knows = (name, value) =>
  Object.entries(lock.versions).some(([key, list]) => key.split('@')[0] === name && list.includes(value));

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
      fs.cpSync(at, to, { verbatimSymlinks: true });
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
  return files(dir).filter(f => /^(<{7}|>{7}) /m.test(fs.readFileSync(path.join(dir, f), 'latin1')));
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
// The author of a skill the library does not follow, so nobody knows whether the person may pass it on: { from, sure } or null.
// sure: the lock of "npx skills" named him when the copy was taken. Otherwise a namesake in the library has an author, and this may be his text too.
export function claimed(key) {
  if (authorship(key)) return null;
  let at = key;
  for (let left = 9; lock.origins[at]?.from && left; left--) at = lock.origins[at].from;
  if (lock.authors?.[at]) return { from: lock.authors[at], sure: true };
  const twin = keys().find(k => nameOf(k) === nameOf(key) && authorship(k));
  return twin ? { from: authorship(twin).from, sure: false } : null;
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
