// Чужие репозитории: скачать точную версию, найти в ней скилл и узнать его потом по отпечатку.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lock } from './config.mjs';
import { fail } from './errors.mjs';
import { files, hash, inside, real, skillAt, temporaryDir } from './files.mjs';
import { ownDir } from './folders.mjs';
import { parse } from './packs.mjs';
import { msg } from './texts.mjs';

export const git = (args, cwd) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim();

const url = source => (source.includes('://') ? source : `https://github.com/${source}.git`);

export const head = source =>
  git(['ls-remote', url(source), 'HEAD']).split(/\s/)[0] || fail(msg.noLatest(source));

// Проект сам ведёт этот скилл, а библиотека раздаёт его копии другим.
export function authored(root, name) {
  const sources = Object.keys(lock.skills)
    .filter(ref => ref.includes('@') && parse(ref).name === name)
    .map(ref => parse(ref).source);
  if (!sources.length || !fs.existsSync(path.join(root, '.git'))) return false;
  const plain = u => u.replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '');
  try {
    const remote = plain(git(['remote', 'get-url', 'origin'], root));
    return sources.some(s => plain(url(s)) === remote);
  } catch {
    return false;
  }
}

// --- Скачать

const fetched = new Map();
function fetchSource(source, commit) {
  const key = `${source} ${commit}`;
  if (!fetched.has(key)) {
    const dir = temporaryDir('skills-');
    git(['init', '-q'], dir);
    git(['fetch', '-q', '--depth', '1', url(source), commit], dir);
    git(['-c', 'core.autocrlf=false', '-c', 'core.symlinks=false', 'checkout', '-q', 'FETCH_HEAD'], dir);
    fetched.set(key, dir);
  }
  return fetched.get(key);
}

function findSkill(repo, name) {
  const found = files(repo).filter(
    f => f.endsWith('/SKILL.md') && path.posix.basename(path.posix.dirname(f)) === name,
  );
  if (!found.length) return isSingleSkill(repo, name) ? repo : fail(msg.noSkill(name), 'no-skill');
  if (found.length === 1) return path.join(repo, path.dirname(found[0]));

  // Авторы держат рядом копии для разных клиентов (.claude/skills, .cursor/skills): оригинал – вне скрытых папок.
  const open = found.filter(f => !f.split('/').some(part => part.startsWith('.')));
  const identical = () => new Set(found.map(f => hash(path.join(repo, path.dirname(f))))).size === 1;
  if (open.length !== 1 && !identical()) fail(msg.severalFolders(name, found.join(', ')));
  return path.join(repo, path.dirname(open[0] ?? found[0]));
}

// Весь репозиторий – один скилл.
function isSingleSkill(repo, name) {
  const file = path.join(repo, 'SKILL.md');
  const title = new RegExp(`^name:\\s*["']?${name.replaceAll('.', '\\.')}["']?\\s*$`, 'm');
  return fs.existsSync(file) && title.test(fs.readFileSync(file, 'utf8'));
}

// Ссылки из чужого репозитория выгружены текстом с адресом.
// Те, что ведут внутрь него, заменяем содержимым, остальные оставляем текстом.
function resolveLinks(repo, skill, out) {
  const base = fs.realpathSync(repo);
  for (const line of git(['ls-files', '-s', '-z'], repo).split('\0')) {
    const [, mode, file] = line.match(/^(\d+) \S+ \d\t([\s\S]+)$/) ?? [];
    const at = mode === '120000' && path.join(base, file);
    if (!at || !inside(at, skill)) continue;
    const to = real(path.resolve(path.dirname(at), fs.readFileSync(at, 'utf8')));
    const rel = to && path.relative(base, to).split(path.sep);
    const outside = !rel || ['', '..', '.git'].includes(rel[0]) || path.isAbsolute(rel[0]);
    if (outside || inside(at, to)) continue;
    const place = path.join(out, path.relative(real(skill), at));
    fs.rmSync(place, { force: true });
    fs.cpSync(to, place, { recursive: true });
  }
}

// Чужой скилл вместе с лицензией автора: без неё копию нельзя передавать дальше.
const prepared = new Map();
export function withNotices(source, commit, name) {
  const key = `${source} ${commit} ${name}`;
  if (!prepared.has(key)) {
    const repo = fetchSource(source, commit);
    const skill = findSkill(repo, name);
    const out = path.join(temporaryDir('skills-'), name);
    fs.cpSync(skill, out, {
      recursive: true,
      verbatimSymlinks: true,
      filter: f => path.basename(f) !== '.git',
    });
    resolveLinks(repo, skill, out);
    for (const e of fs.readdirSync(repo, { withFileTypes: true })) {
      const isNotice = e.isFile() && /^(licen[sc]e|notice|copying)/i.test(e.name);
      const to = path.join(out, e.name);
      if (isNotice && !fs.existsSync(to)) fs.copyFileSync(path.join(repo, e.name), to);
    }
    prepared.set(key, out);
  }
  return prepared.get(key);
}

// Папка, из которой скилл ставится: своя или скачанная.
export function sourceDir(skill) {
  if (skill.own) return skillAt(ownDir(skill.name)) ? ownDir(skill.name) : fail(msg.noOwn(skill.name));
  const commit = lock.sources[skill.source] ?? fail(msg.readFirst(skill.ref), 'unread');
  return withNotices(skill.source, commit, skill.name);
}

// --- Узнать версию

// lock.skills хранит отпечатки всех версий, которые ставила программа, последняя – первой.
// По ним старая версия отличается от ручной правки.
export function remember(ref, value) {
  const versions = lock.skills[ref] ?? [];
  if (versions[0] !== value) lock.skills[ref] = [value, ...versions.filter(v => v !== value)];
}

// Отпечаток версии, которая должна стоять сейчас.
export function current(skill) {
  const unknown = !lock.skills[skill.ref] && lock.sources[skill.source];
  return skill.own || unknown ? hash(sourceDir(skill)) : lock.skills[skill.ref]?.[0];
}

// Тот же скилл, поставленный руками, отличается только лицензией, которую добавляет программа:
// его можно заменить без потерь.
export function knowPlain(skill) {
  try {
    const value = current(skill);
    const plain = hash(findSkill(fetchSource(skill.source, lock.sources[skill.source]), skill.name));
    lock.skills[skill.ref] = [...new Set([value, ...(lock.skills[skill.ref] ?? []), plain])];
  } catch {
    /* источник недоступен: решаем по записанным версиям */
  }
}
