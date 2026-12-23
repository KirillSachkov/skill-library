// Где лежит библиотека и что в ней записано.
// skills.json – решения человека, skills.lock.json – учёт программы: версии и что она сама поставила.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { known } from './clients.mjs';
import { fail, stop } from './errors.mjs';
import { setLang } from './lang.mjs';
import { msg } from './texts.mjs';

export const LIB = path.dirname(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))));
export const HOME = path.dirname(LIB);
export const USER = process.env.SKILLS_USER_DIR || os.homedir();
const CONFIG = path.join(LIB, 'skills.json');
const LOCK = path.join(LIB, 'skills.lock.json');

export function readJson(file, empty) {
  if (!fs.existsSync(file) && empty) return empty;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fail(`${file}: ${e.message}`);
  }
}

function load() {
  try {
    const config = readJson(CONFIG);
    setLang(config.lang);
    const lock = { sources: {}, before: {}, skills: {}, placed: {}, ...readJson(LOCK, {}) };
    const stranger = config.agents?.find(id => !known(id) && !config.folders?.[id]);
    if (stranger !== undefined) fail(msg.unknownAgent(stranger));
    return { config, lock };
  } catch (e) {
    stop(e);
    process.exit();
  }
}

export const { config, lock } = load();
export const AGENTS = config.agents ?? ['claude-code'];

const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

export const saveConfig = () => writeJson(CONFIG, config);
export const saveLock = () =>
  writeJson(LOCK, {
    sources: sorted(lock.sources),
    before: sorted(lock.before),
    skills: sorted(lock.skills),
    placed: sorted(lock.placed),
  });
