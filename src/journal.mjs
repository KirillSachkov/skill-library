// One road for every change: the decision is checked, written whole and recorded so that it can be undone.
import fs from 'node:fs';
import path from 'node:path';
import { config, DEVICE_DIR, LIB, lock, saveConfig, saveLock } from './config.mjs';
import { fail } from './errors.mjs';
import { hash, skillAt, writeWhole } from './files.mjs';
import { ownDir } from './folders.mjs';
import { L } from './lang.mjs';
import { expand, isMinus, isOwn, isRef, OWN, parse, rows, validate } from './packs.mjs';
import { details, setManual } from './skill-file.mjs';
import { remember, sourceDir } from './sources.mjs';

const FILE = path.join(DEVICE_DIR, 'journal.jsonl');
const KEEP = 500;

// --- One command at a time

const BUSY = path.join(DEVICE_DIR, 'busy');
let depth = 0;
export function exclusive(work) {
  if (depth) return work();
  occupy();
  depth++;
  try {
    return work();
  } finally {
    depth--;
    fs.rmSync(BUSY, { recursive: true, force: true });
  }
}

function occupy() {
  fs.mkdirSync(DEVICE_DIR, { recursive: true });
  for (let i = 0; ; i++) {
    try {
      fs.mkdirSync(BUSY);
      fs.writeFileSync(path.join(BUSY, 'pid'), String(process.pid));
      return;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    const pid = Number(read(path.join(BUSY, 'pid')));
    if (pid ? !alive(pid) : i > 10) fs.rmSync(BUSY, { recursive: true, force: true });
    else if (i > 100)
      fail(
        L(
          `Another skl command is working (process ${pid}). Try again when it finishes`,
          `Сейчас работает другая команда skl (процесс ${pid}). Повтори, когда она закончит`,
        ),
      );
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}
const read = file => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

// --- What a decision may change

const GROUPS = { config: ['packs', 'projects', 'needs', 'only', 'sources'], lock: ['sources', 'before', 'skipped', 'accepted'] };
const WHOLE = ['global', 'manual', 'shelf'];
const files = () => ({ config, lock });

function snapshot() {
  const flat = {};
  for (const key of WHOLE) flat[`config/${key}`] = config[key];
  for (const [file, groups] of Object.entries(GROUPS))
    for (const group of groups)
      for (const [key, value] of Object.entries(files()[file][group] ?? {})) flat[`${file}/${group}/${key}`] = value;
  for (const name of ownNames()) flat[`mode/${name}`] = details(ownDir(name)).manual.claude;
  return Object.fromEntries(Object.entries(flat).map(([k, v]) => [k, v === undefined ? undefined : JSON.stringify(v)]));
}

export const ownNames = () => {
  const dir = path.join(LIB, OWN);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => skillAt(path.join(dir, n))).sort() : [];
};

function put(key, text) {
  const value = text === undefined ? undefined : JSON.parse(text);
  const [file, group, ...rest] = key.split('/');
  if (file === 'mode') return setManual(ownDir([group, ...rest].join('/')), Boolean(value));
  const owner = rest.length ? (files()[file][group] ??= {}) : files()[file];
  const name = rest.length ? rest.join('/') : group;
  if (value === undefined) delete owner[name];
  else owner[name] = value;
}

const difference = (before, after) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(key => before[key] !== after[key])
    .map(key => ({ key, before: before[key], after: after[key] }));

// --- Decide

// Someone's skill that left its last place stays in the library, on the shelf, until it is deleted.
export const inUse = () =>
  new Set([
    ...rows().flatMap(row => row.filter(i => isRef(i) && !isMinus(i))),
    ...Object.values(config.packs).flatMap(p => p.skills),
    ...rows().flatMap(row => {
      const { skills, rivals } = expand(row);
      return [...skills.keys(), ...[...rivals.values()].flat().map(s => s.ref)];
    }),
  ]);
function shelve(before, gone) {
  const now = inUse();
  const left = [...before].filter(ref => !now.has(ref) && !isOwn(ref) && !gone.includes(ref));
  const shelf = [...new Set([...(config.shelf ?? []), ...left])].filter(ref => !now.has(ref) && !gone.includes(ref));
  if (shelf.length) config.shelf = shelf.sort();
  else delete config.shelf;
}

// A name that now comes to the project from the library is no longer the project's own.
function claim() {
  for (const [id, p] of Object.entries(config.projects)) {
    if (!p.own) continue;
    const taken = new Set([...expand(p.use ?? []).skills.values()].map(s => s.name));
    for (const name of p.own) if (taken.has(name) && lock.copied) delete lock.copied[`${id}:${name}`];
    p.own = p.own.filter(name => !taken.has(name));
    if (!p.own.length) delete p.own;
  }
}

// change edits config and lock in memory. gone: references that leave the library for good.
export function decide({ by = 'skl', what, detail = '', undo = true, gone = [], write = true }, change) {
  const used = inUse();
  const before = snapshot();
  const result = change();
  claim();
  shelve(used, gone);
  validate();
  const changes = difference(before, snapshot());
  if (write) {
    saveConfig();
    saveLock();
    if (changes.length) record({ by, what, detail, undo, changes });
  }
  return { changes, result };
}

export function record(entry) {
  const all = entries();
  const next = { id: (all.at(-1)?.id ?? 0) + 1, at: new Date().toISOString(), library: LIB, ...entry };
  writeWhole(FILE, [...all.slice(1 - KEEP), next].map(e => JSON.stringify(e)).join('\n') + '\n');
  return next;
}

export const entries = () =>
  read(FILE)
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));

// --- Undo

function currentAgain(source) {
  if (!lock.sources[source]) return;
  for (const ref of Object.keys(lock.skills)) {
    const skill = parse(ref);
    if (skill.source !== source) continue;
    if (lock.manual) delete lock.manual[ref];
    remember(skill, hash(sourceDir(skill)));
  }
}

export const canUndo = entry =>
  Boolean(entry.undo !== false && entry.changes?.length && !entry.undone && entry.library === LIB);

export function undo(id, by) {
  const all = entries();
  const entry = id ? all.find(e => e.id === id) : all.findLast(canUndo);
  if (!entry || !canUndo(entry))
    fail(id ? L(`Operation ${id} cannot be undone`, `Операцию ${id} нельзя вернуть`) : L('Nothing to undo', 'Возвращать нечего'));
  const now = snapshot();
  const later = entry.changes.find(c => now[c.key] !== c.after);
  if (later) {
    const other = all.findLast(e => e.id > entry.id && e.changes?.some(c => c.key === later.key));
    const name = other ? `${other.id} – ${other.what} ${other.detail}`.trim() : 'skills.json';
    fail(
      L(`This was changed later: ${name}. Undo that first`, `Это уже менялось позже: ${name}. Сначала верни более позднее`),
    );
  }
  for (const c of entry.changes) put(c.key, c.before);
  validate();
  // The version that must stand now follows the source, so that sync brings the files back too.
  for (const { key } of entry.changes) if (key.startsWith('lock/sources/')) currentAgain(key.slice('lock/sources/'.length));
  saveConfig();
  saveLock();
  writeWhole(FILE, all.map(e => JSON.stringify(e.id === entry.id ? { ...e, undone: true } : e)).join('\n') + '\n');
  record({ by, what: L('Undone', 'Возвращено'), detail: `${entry.what} ${entry.detail}`.trim(), undo: false, changes: entry.changes.map(c => ({ key: c.key, before: c.after, after: c.before })) });
  return entry;
}
