// Deleted skills and replaced copies wait here for 30 days, on this computer only.
import fs from 'node:fs';
import path from 'node:path';
import { DEVICE_DIR, LIB, readJson } from './config.mjs';
import { fail } from './errors.mjs';
import { move, writeJson } from './files.mjs';
import { L } from './lang.mjs';

const DIR = path.join(DEVICE_DIR, 'trash');
export const DAYS = 30;

export function put(entry, folder) {
  // Two copies of one skill may go in the same millisecond.
  let now = Date.now();
  while (fs.existsSync(path.join(DIR, `${now.toString(36)}-${entry.name}`))) now++;
  const id = `${now.toString(36)}-${entry.name}`;
  const at = path.join(DIR, id);
  if (folder) move(folder, path.join(at, 'skill'));
  writeJson(path.join(at, 'entry.json'), { ...entry, id, at: new Date().toISOString(), library: LIB, folder: Boolean(folder) });
  return id;
}

export function list() {
  if (!fs.existsSync(DIR)) return [];
  const all = fs
    .readdirSync(DIR)
    .filter(id => fs.existsSync(path.join(DIR, id, 'entry.json')))
    .map(id => readJson(path.join(DIR, id, 'entry.json')));
  const old = all.filter(e => Date.now() - Date.parse(e.at) > DAYS * 86400000);
  old.forEach(e => drop(e.id));
  return all.filter(e => !old.includes(e) && e.library === LIB).sort((a, b) => (a.at < b.at ? 1 : -1));
}

export const find = key =>
  list().find(e => e.id === key || e.name === key) ?? fail(L(`${key} is not in the trash`, `${key} нет в корзине`));
export const folderOf = entry => path.join(DIR, entry.id, 'skill');
export const drop = id => fs.rmSync(path.join(DIR, path.basename(id)), { recursive: true, force: true });
