// Three records with different owners:
//   skills.json       the person's decisions, shared between devices through Git
//   skills.lock.json  the program's records: where each skill came from and which versions it had
//   device.json       this computer: where the library and the projects are, which agents it has
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { known } from './clients.mjs';
import { fail } from './errors.mjs';
import { bare, inside, real, writeJson } from './files.mjs';
import { L, setLang } from './lang.mjs';

export const USER = process.env.SKL_HOME || os.homedir();
// Where programs keep their settings and caches: XDG folders when they are set, APPDATA on Windows.
// Settings that already stand in ~/.config stay there.
function serviceFolder(own, xdg, home, windows) {
  if (process.env[own]) return process.env[own];
  const plain = path.join(USER, home, 'skill-library');
  if (process.env.SKL_HOME) return plain;
  if (process.platform === 'win32' && windows) return path.join(windows, 'skill-library');
  const set = process.env[xdg];
  return set && path.isAbsolute(set) && !fs.existsSync(plain) ? path.join(set, 'skill-library') : plain;
}
export const DEVICE_DIR = serviceFolder('SKL_CONFIG_DIR', 'XDG_CONFIG_HOME', '.config', process.env.APPDATA);
export const CACHE_DIR = serviceFolder('SKL_CACHE_DIR', 'XDG_CACHE_HOME', '.cache');
const DEVICE = path.join(DEVICE_DIR, 'device.json');
export const VERSION = 4;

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

// Before a library is opened: the language chosen here, or that of the library this computer knows.
export function languageHere() {
  const at = device.library ?? device.left?.library;
  try {
    return device.lang ?? (at && JSON.parse(fs.readFileSync(path.join(at, 'skills.json'), 'utf8')).lang);
  } catch {
    return undefined;
  }
}

export const emptyLock = () => ({ version: VERSION, sources: {}, before: {}, origins: {}, versions: {} });

// ready: records of an earlier format that are being converted, they are not on the disk yet.
export function open(folder = device.library, ready) {
  if (!folder && device.left)
    fail(
      L(
        `The library was taken off this computer. Bring it back: skl connect ${wayBack()}`,
        `Библиотеку на этом компьютере отключили. Вернуть: skl connect ${wayBack()}`,
      ),
      'left',
    );
  if (!folder)
    fail(
      L(
        'No library on this computer yet. Create one: skl init. Connect an existing one: skl connect <repository or folder>',
        'На этом компьютере ещё нет библиотеки. Создать: skl init. Подключить готовую: skl connect <репозиторий или папка>',
      ),
      'no-library',
    );
  const at = real(path.resolve(folder));
  if (!at)
    fail(
      L(
        `The library folder is gone: ${folder}. If it moved: skl use <folder>. If it was deleted, bring it back from its repository: skl connect <repository>. If it is not needed: skl leave --apply`,
        `Папки библиотеки нет: ${folder}. Если её перенесли: skl use <папка>. Если удалили, верни из репозитория: skl connect <репозиторий>. Если не нужна: skl leave --apply`,
      ),
      'no-library',
    );
  LIB = at;
  config = ready?.config ?? readJson(path.join(LIB, 'skills.json'));
  setLang(config.lang);
  setLang(device.lang);
  if ((config.version ?? 1) < VERSION)
    fail(
      L(
        `${short(LIB)} has the previous format. Convert it, skills stay where they are: skl use ${short(LIB)} --apply`,
        `${short(LIB)} – в прежнем формате. Перевести, скиллы останутся на местах: skl use ${short(LIB)} --apply`,
      ),
      'old-format',
    );
  if (config.version > VERSION)
    fail(
      L(
        'skills.json was written by a newer version of the program. Update the program: skl upgrade --apply',
        'skills.json записан более новой программой. Обнови программу: skl upgrade --apply',
      ),
    );
  config.global ??= [];
  config.packs ??= {};
  config.projects ??= {};
  lock = { ...emptyLock(), ...(ready?.lock ?? readJson(path.join(LIB, 'skills.lock.json'), {})) };
  for (const records of [config, lock]) for (const [group, value] of Object.entries(records)) if (value && typeof value === 'object' && !Array.isArray(value)) records[group] = bare(value);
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

// Where a library that was taken off this computer comes back from: its folder, or its repository when the folder is gone.
export const wayBack = () => {
  const { library, remote } = device.left;
  return fs.existsSync(path.join(library, 'skills.json')) ? short(library) : (remote ?? L('<repository or folder>', '<репозиторий или папка>'));
};

const sorted = o => Object.fromEntries(Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));

export function saveConfig() {
  if (config.only && !Object.keys(config.only).length) delete config.only;
  writeJson(path.join(LIB, 'skills.json'), config);
}
export function saveLock() {
  const { version, sources, before, origins, versions, ...rest } = lock;
  const optional = Object.fromEntries(
    Object.entries(rest)
      .filter(([, value]) => Object.keys(value ?? {}).length)
      .map(([key, value]) => [key, sorted(value)]),
  );
  writeJson(path.join(LIB, 'skills.lock.json'), {
    version: VERSION,
    sources: sorted(sources),
    before: sorted(before),
    origins: sorted(origins),
    versions: sorted(versions),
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
  if (project?.flat) return flatRoot(project.flat);
  if (Object.hasOwn(device.projects ?? {}, name)) return path.resolve(device.projects[name]);
  if (!project?.in || seen.has(name)) return null;
  const parent = rootOf(project.in, seen.add(name));
  return parent && path.join(parent, project.folder);
}

// A flat place: a folder that holds skills directly, for an agent that lives elsewhere, on a server for example.
// Its path is counted from the library or from the home folder, so it is the same on every computer.
export const flatRoot = folder => path.resolve(LIB, folder.replace(/^~(?=\/)/, USER));
export const isFlat = root => Object.values(config?.projects ?? {}).some(p => p.flat && flatRoot(p.flat) === root);

// A place in one Git with the library: a project that holds it, or a flat folder inside it.
// It uses links to the library, not copies.
export const sharesGit = root => {
  const at = root && (real(root) ?? root);
  return Boolean(at) && at !== LIB && (inside(LIB, at) || (isFlat(root) && inside(at, LIB)));
};

// Where skills are links to the library: the global folder and places in one Git with it. Everywhere else they are
// copies, because a project goes to other people and servers. Without links on this computer all of them are copies.
export const linked = target => (target.id === 'global' ? device.copies !== true : sharesGit(target.root));

export const short = p => {
  const home = real(USER) ?? USER;
  const at = p.startsWith(home + path.sep) ? home : p.startsWith(USER + path.sep) ? USER : null;
  return at ? '~' + p.slice(at.length).replaceAll(path.sep, '/') : p;
};
