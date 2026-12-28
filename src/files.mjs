// Files, folders and links. Knows nothing about the library.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const stat = p => {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
};
export const real = p => {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
};
export const skillAt = p => fs.existsSync(path.join(p, 'SKILL.md'));

// Skill names in a folder: everything with a SKILL.md and every link, even a broken one.
export function names(dir) {
  if (!fs.existsSync(dir)) return [];
  const isSkill = name => stat(path.join(dir, name))?.isSymbolicLink() || skillAt(path.join(dir, name));
  return fs.readdirSync(dir).filter(name => !name.startsWith('.') && isSkill(name));
}

export function files(dir, prefix = '') {
  return fs
    .readdirSync(path.join(dir, prefix), { withFileTypes: true })
    .flatMap(e => {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (['.git', '.DS_Store', '__pycache__'].includes(e.name)) return [];
      return e.isDirectory() ? files(dir, rel) : [rel];
    })
    .sort();
}

// Git on Windows changes line endings. Files with a zero byte are not text and stay as they are.
export const normal = body =>
  body.includes(0) ? body : Buffer.from(body.toString('utf8').replaceAll('\r\n', '\n'));

export const digest = (body, length = 16) =>
  createHash('sha256')
    .update(Buffer.isBuffer(body) ? normal(body) : body)
    .digest('hex')
    .slice(0, length);

// Fingerprint of the content: equal folders have equal fingerprints on any computer.
export function hash(dir, list = files(dir)) {
  const sum = createHash('sha256');
  for (const f of list) {
    const at = path.join(dir, f);
    const body = normal(stat(at).isSymbolicLink() ? Buffer.from(fs.readlinkSync(at)) : fs.readFileSync(at));
    sum.update(`${f}\0${body.length}\0`).update(body);
  }
  return sum.digest('hex').slice(0, 16);
}

export function inside(p, dir) {
  const rel = path.relative(p.startsWith(dir) ? dir : (real(dir) ?? dir), p);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function link(to, at) {
  fs.mkdirSync(path.dirname(at), { recursive: true });
  const base = fs.realpathSync(path.dirname(at));
  // A junction works on Windows without administrator rights, but only with a full path.
  const address = process.platform === 'win32' ? to : path.relative(base, fs.realpathSync(to));
  fs.symlinkSync(address, at, 'junction');
}

export function brokenLink(p) {
  const s = stat(p);
  if (!s) return false;
  if (s.isSymbolicLink()) return !real(p);
  // Git without link support writes a small file with the address instead of the link.
  const address = new RegExp(`^[^\\n]*/${path.basename(p).replaceAll('.', '\\.')}\\s*$`);
  return s.isFile() && s.size < 1024 && address.test(fs.readFileSync(p, 'utf8'));
}

// The file is replaced whole: an interrupted write leaves the previous version.
export function writeWhole(file, text) {
  // skills.json may itself be a link; the link stays and its target changes.
  const at = real(file) ?? file;
  fs.mkdirSync(path.dirname(at), { recursive: true });
  const next = `${at}.${process.pid}.tmp`;
  fs.writeFileSync(next, text);
  fs.renameSync(next, at);
}
export const writeJson = (file, data) => writeWhole(file, JSON.stringify(data, null, 2) + '\n');

// One file, link or folder. A link is made anew: Node 22 and later do not copy one that leads nowhere.
export function copyOne(from, to) {
  if (stat(from).isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(from), to);
  else fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}

// Moves a folder, also between drives.
export function move(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(from, to);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

// A record that is looked into by names from outside: a skill may be called "constructor", and a plain object has something under that name.
export const bare = record => Object.assign(Object.create(null), record);

export const isInstalled = command => Boolean(onPath(command));
export function onPath(command) {
  const extensions =
    process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    for (const ext of extensions) {
      const file = path.join(dir, command + ext);
      if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return file;
    }
  }
}

// Temporary folders disappear together with the program.
const temporary = [];
process.on('exit', () => temporary.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

export function temporaryDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporary.push(dir);
  return dir;
}
