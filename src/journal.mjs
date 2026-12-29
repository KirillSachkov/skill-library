// One road for every change: the decision is checked, written whole and recorded so that it can be undone.
import fs from 'node:fs';
import path from 'node:path';
import { config, DEVICE_DIR, LIB, lock, saveConfig, saveLock, VERSION } from './config.mjs';
import { fail } from './errors.mjs';
import { bare, hash, writeWhole } from './files.mjs';
import { L } from './lang.mjs';
import { validate } from './packs.mjs';
import { current, keys, packDir, packFolders, packVersion, stage, stagePack, version, writeStaged } from './store.mjs';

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

const GROUPS = { config: ['packs', 'projects', 'needs', 'only', 'sources'], lock: ['sources', 'before', 'skipped', 'accepted', 'origins', 'authors', 'doubts', 'byHand', 'hidden', 'opened'] };
const WHOLE = ['global'];
// What a repository has got does not wait for undo: such a record comes back only when no sending has changed it since.
// Neither do the names of files that must not leave: the text may come back without the Git that hid them.
// And neither does the word whose a skill is: the person has said it, whatever becomes of the pack.
const isFact = key => /^lock\/(opened|hidden)\//.test(key);
const isWord = c => c.key.startsWith('lock/byHand/') && c.after === '"mine"' && c.before !== '"gone"';
const files = () => ({ config, lock });

// Settings by their keys, the text of every skill and the files of every published pack by their fingerprints.
function snapshot() {
  const flat = {};
  for (const key of WHOLE) flat[`config/${key}`] = config[key];
  for (const [file, groups] of Object.entries(GROUPS))
    for (const group of groups)
      for (const [key, value] of Object.entries(files()[file][group] ?? {})) flat[`${file}/${group}/${key}`] = value;
  for (const key of keys()) flat[`skill/${key}`] = current(key);
  for (const pack of packFolders()) flat[`pack/${pack}`] = hash(packDir(pack));
  return Object.fromEntries(Object.entries(flat).map(([k, v]) => [k, v === undefined ? undefined : JSON.stringify(v)]));
}

function put(key, text) {
  let value = text === undefined ? undefined : JSON.parse(text);
  const [file, group, ...rest] = key.split('/');
  if (file === 'skill') return stage(group, value === undefined ? null : (version(group, value) ?? fail(L(`The earlier text of ${group} is not kept any more`, `Прежний текст ${group} уже не сохранился`))));
  if (file === 'pack') return stagePack(group, value === undefined ? null : (packVersion(group, value) ?? fail(L(`The earlier files of the pack ${group} are not kept any more`, `Прежние файлы пака ${group} уже не сохранились`))));
  // Names are only added here; the skill itself takes them away when it goes, see stage().
  if (group === 'hidden') value = [...new Set([...(lock.hidden?.[rest.join('/')] ?? []), ...(value ?? [])])];
  if (group === 'hidden' && !value.length) return;
  const owner = rest.length ? (files()[file][group] ??= bare()) : files()[file];
  const name = rest.length ? rest.join('/') : group;
  if (value === undefined) delete owner[name];
  else owner[name] = value;
}

const difference = (before, after) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(key => before[key] !== after[key])
    .map(key => ({ key, before: before[key], after: after[key] }));

// --- Decide

// change edits config, lock and staged skills in memory; without write nothing touches the disk.
// write and detail may ask the result: what the change has found out can stop the writing or give it a name.
export function decide({ by = 'skl', what, detail = '', undo = true, write = true }, change) {
  const before = snapshot();
  const result = change();
  validate();
  const changes = difference(before, snapshot());
  if (typeof write === 'function' ? write(result) : write) {
    writeStaged();
    saveConfig();
    saveLock();
    if (changes.length) record({ by, what, detail: typeof detail === 'function' ? detail(result) : detail, undo, changes });
  }
  return { changes, result };
}

export function record(entry) {
  const all = entries();
  const next = { id: (all.at(-1)?.id ?? 0) + 1, at: new Date().toISOString(), library: LIB, format: VERSION, ...entry };
  writeWhole(FILE, [...all.slice(1 - KEEP), next].map(e => JSON.stringify(e)).join('\n') + '\n');
  return next;
}

export const entries = () =>
  read(FILE)
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));

// --- Undo

export const canUndo = entry =>
  Boolean(entry.undo !== false && entry.changes?.length && !entry.undone && entry.library === LIB && entry.format === VERSION);

export function undo(id, by) {
  const all = entries();
  const entry = id ? all.find(e => e.id === id) : all.findLast(canUndo);
  if (!entry || !canUndo(entry))
    fail(id ? L(`Operation ${id} cannot be undone`, `Операцию ${id} нельзя вернуть`) : L('Nothing to undo', 'Возвращать нечего'));
  const now = snapshot();
  const later = entry.changes.find(c => now[c.key] !== c.after && !isFact(c.key));
  if (later) {
    const other = all.findLast(e => e.id > entry.id && e.changes?.some(c => c.key === later.key));
    const name = other ? `${other.id} – ${other.what} ${other.detail}`.trim() : later.key.startsWith('pack/') ? later.key.replace('pack/', 'packs/') : 'skills.json';
    fail(
      L(`This was changed later: ${name}. Undo that first`, `Это уже менялось позже: ${name}. Сначала верни более позднее`),
    );
  }
  for (const c of entry.changes) if (now[c.key] === c.after && !isWord(c)) put(c.key, c.before);
  validate();
  writeStaged();
  saveConfig();
  saveLock();
  writeWhole(FILE, all.map(e => JSON.stringify(e.id === entry.id ? { ...e, undone: true } : e)).join('\n') + '\n');
  record({ by, what: L('Undone', 'Возвращено'), detail: `${entry.what} ${entry.detail}`.trim(), undo: false, changes: entry.changes.map(c => ({ key: c.key, before: c.after, after: c.before })) });
  return entry;
}
