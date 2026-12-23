// Файлы, папки и ссылки. Про библиотеку этот файл ничего не знает.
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

// Имена скиллов в папке: всё, где есть SKILL.md, и все ссылки, даже сломанные.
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
      if (e.name === '.git' || e.name === '.DS_Store') return [];
      return e.isDirectory() ? files(dir, rel) : [rel];
    })
    .sort();
}

// Отпечаток содержимого: одинаковый у одинаковых папок на любом компьютере.
export function hash(dir) {
  const sum = createHash('sha256');
  for (const f of files(dir)) {
    const at = path.join(dir, f);
    let body = stat(at).isSymbolicLink() ? Buffer.from(fs.readlinkSync(at)) : fs.readFileSync(at);
    // Git на Windows меняет концы строк. Файлы с нулевым байтом – не текст, их не трогаем.
    if (!body.includes(0)) body = Buffer.from(body.toString('utf8').replaceAll('\r\n', '\n'));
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
  // junction работает в Windows без прав администратора, но только с полным путём
  const address = process.platform === 'win32' ? to : path.relative(base, fs.realpathSync(to));
  fs.symlinkSync(address, at, 'junction');
}

export function brokenLink(p) {
  const s = stat(p);
  if (!s) return false;
  if (s.isSymbolicLink()) return !real(p);
  // Git без поддержки ссылок кладёт вместо ссылки маленький файл с адресом.
  const address = new RegExp(`^[^\\n]*/${path.basename(p).replaceAll('.', '\\.')}\\s*$`);
  return s.isFile() && s.size < 1024 && address.test(fs.readFileSync(p, 'utf8'));
}

// Временные папки исчезают вместе с программой.
const temporary = [];
process.on('exit', () => temporary.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

export function temporaryDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporary.push(dir);
  return dir;
}
