// Three records with different owners:
//   skills.json       the person's decisions, shared between devices through Git
//   skills.lock.json  the program's records: versions and what it installed itself
//   device.json       this computer: where the library and the projects are, which agents it has
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { known } from './clients.mjs';
import { fail } from './errors.mjs';
import { inside, real, writeJson } from './files.mjs';
import { L, setLang } from './lang.mjs';

export const USER = process.env.SKL_HOME || os.homedir();
const windowsData = process.platform === 'win32' && !process.env.SKL_HOME && process.env.APPDATA;
export const DEVICE_DIR =
  process.env.SKL_CONFIG_DIR ||
  (windowsData ? path.join(windowsData, 'skill-library') : path.join(USER, '.config', 'skill-library'));
export const CACHE_DIR = process.env.SKL_CACHE_DIR || path.join(USER, '.cache', 'skill-library');
const DEVICE = path.join(DEVICE_DIR, 'device.json');
export const VERSION = 2;

// Filled by open(). Other modules read these names, they always show the open library.
export let LIB = null;
export let config = null;
export let lock = null;
export let device = readJson(DEVICE, {});
export let AGENTS = [];

export function readJson(file, empty) {
  if (!fs.existsSync(file)) {
    if (empty) return empty;
    fail(L(`No file ${file}`, `Нет файла ${file}`));
  }
  const text = fs.readFileSync(file, 'utf8');
  if (/^<{7} /m.test(text))
    fail(
      L(`${file} holds unresolved Git conflict marks`, `В ${file} остались метки конфликта Git: сначала разреши его`),
    );
  try {
    return JSON.parse(text);
  } catch (e) {
    return fail(`${file}: ${e.message}`);
  }
}

export const emptyLock = () => ({ version: VERSION, sources: {}, before: {}, skills: {}, placed: {} });

export function open(folder = device.library) {
  if (!folder)
    fail(
      L(
        'No library on this computer yet. Create one: skl init. Connect an existing one: skl connect <repository or folder>',
        'На этом компьютере ещё нет библиотеки. Создать: skl init. Подключить готовую: skl connect <репозиторий или папка>',
      ),
      'no-library',
    );
  const at = real(path.resolve(folder));
  if (!at) fail(L(`The library folder is gone: ${folder}`, `Папки библиотеки нет: ${folder}`), 'no-library');
  LIB = at;
  config = readJson(path.join(LIB, 'skills.json'));
  if ((config.version ?? 1) < VERSION)
    fail(
      L(
        `${LIB} has the previous format. Convert it: skl use ${LIB} --apply`,
        `${LIB} – в прежнем формате. Перевести: skl use ${LIB} --apply`,
      ),
      'old-format',
    );
  if (config.version > VERSION)
    fail(
      L(
        'skills.json was written by a newer version of the program. Update it: npm install -g @kirillsachkov/skill-library',
        'skills.json записан более новой программой. Обнови её: npm install -g @kirillsachkov/skill-library',
      ),
    );
  config.global ??= [];
  config.packs ??= {};
  config.projects ??= {};
  lock = { ...emptyLock(), ...readJson(path.join(LIB, 'skills.lock.json'), {}) };
  setLang(config.lang);
  setLang(device.lang);
  AGENTS = device.agents ?? ['claude-code'];
  const stranger = AGENTS.find(id => !known(id) && !config.folders?.[id]);
  if (stranger !== undefined)
    fail(
      L(
        `Unknown agent ${stranger}. Describe its skill folder in "folders" of skills.json`,
        `Незнакомый агент ${stranger}. Опиши его папку скиллов в "folders" файла skills.json`,
      ),
    );
}

const sorted = o => Object.fromEntries(Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));

export const saveConfig = () => writeJson(path.join(LIB, 'skills.json'), config);
export function saveLock() {
  const { version, sources, before, skills, placed, ...rest } = lock;
  const optional = Object.fromEntries(
    Object.entries(rest)
      .filter(([, value]) => Object.keys(value ?? {}).length)
      .map(([key, value]) => [key, sorted(value)]),
  );
  writeJson(path.join(LIB, 'skills.lock.json'), {
    version: VERSION,
    sources: sorted(sources),
    before: sorted(before),
    skills: sorted(skills),
    placed: sorted(placed),
    ...optional,
  });
}
export function saveDevice(change = {}) {
  Object.assign(device, change);
  for (const key of Object.keys(device)) if (device[key] === undefined) delete device[key];
  writeJson(DEVICE, device);
  AGENTS = device.agents ?? ['claude-code'];
}

// Where a project is on this computer, or null.
export function rootOf(name, seen = new Set()) {
  const project = config.projects[name];
  if (device.projects?.[name]) return path.resolve(device.projects[name]);
  if (!project?.in || seen.has(name)) return null;
  const parent = rootOf(project.in, seen.add(name));
  return parent && path.join(parent, project.folder);
}

// A library kept inside a project: that project uses links to the originals, not copies.
export const holdsLibrary = root => Boolean(root) && LIB !== real(root) && inside(LIB, real(root) ?? root);

export const short = p => {
  const home = real(USER) ?? USER;
  const at = p.startsWith(home + path.sep) ? home : p.startsWith(USER + path.sep) ? USER : null;
  return at ? '~' + p.slice(at.length).replaceAll(path.sep, '/') : p;
};
