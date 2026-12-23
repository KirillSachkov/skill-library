#!/usr/bin/env node
// Библиотека скиллов. Нужны только Node.js 20+ и Git. Команды: node skills.mjs help
// Скрипт меняет только папки скиллов, skills.json и skills.lock.json. Убирает только то, что сам поставил. Ручные правки не трогает.
// Сообщения на двух языках: L(английский, русский), см. lang.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ask, folderOf, known, title } from './agents.mjs';
import { L, lang, setLang } from './lang.mjs';

const LIB = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const HOME = path.dirname(LIB);
const USER = process.env.SKILLS_USER_DIR || os.homedir();
const LOCK = path.join(LIB, 'skills.lock.json');
const PENDING = path.join(os.tmpdir(), `skills-update-${createHash('sha256').update(LIB).digest('hex').slice(0, 12)}.json`);
const fail = (message, code) => { throw Object.assign(new Error(message), { reason: code }); };
const readJson = (file, empty) => {
  if (!fs.existsSync(file) && empty) return empty;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fail(`${file}: ${e.message}`); }
};
const stop = e => { console.error(`${L('Failed', 'Не получилось')}: ${String(e.stderr || e.message).trim()}`); process.exitCode = 2; };
let config, lock;
try {
  config = readJson(path.join(LIB, 'skills.json'));
  setLang(config.lang);
  lock = { sources: {}, before: {}, skills: {}, placed: {}, ...readJson(LOCK, {}) };
  for (const id of config.agents ?? []) if (!known(id) && !config.folders?.[id]) fail(L(`skills.json: unknown agent ${id}. Add its skill folder to folders, see README.md`, `skills.json: незнакомый агент ${id}. Добавь его папку скиллов в folders, см. README.ru.md`));
} catch (e) { stop(e); process.exit(); }
const AGENTS = config.agents ?? ['claude-code'];
const saveLock = () => {
  const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(LOCK, JSON.stringify({ sources: sorted(lock.sources), before: sorted(lock.before), skills: sorted(lock.skills), placed: sorted(lock.placed) }, null, 2) + '\n');
};

// --- Скиллы и паки

function checkSource(source) {
  const key = value => value.toLowerCase().replace(/^(https|ssh):\/\/(git@)?github\.com\//, '').replace(/\/$/, '').replace(/\.git$/, '');
  if (config.retiredSources?.some(old => key(old) === key(source))) fail(L(`${source}: this source is retired, name the author's repository`, `${source}: источник выведен из использования, укажи репозиторий автора`));
}

function parse(ref) {
  const at = ref.lastIndexOf('@');
  const own = ref.startsWith('own/');
  const name = own ? ref.slice(4) : ref.slice(at + 1);
  const source = own ? null : ref.slice(0, at);
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) fail(L(`Not a skill reference: ${ref}`, `Непонятный скилл: ${ref}`));
  if (!own && !/^([\w.-]+\/[\w.-]+|(https|ssh|file):\/\/\S+)$/.test(source)) fail(L(`Not a source: ${ref}. Use owner/repo@name, https://…@name or ssh://git@host/owner/repo@name`, `Непонятный источник: ${ref}. Подходят владелец/репозиторий@имя, https://…@имя и ssh://git@сервер/владелец/репозиторий@имя`));
  if (source) checkSource(source);
  return { ref, own, name, source };
}

// Раскрывает паки и добавляет скиллы, без которых выбранные не работают.
// "-имя" или "-ссылка" убирает скилл: у проекта свой вариант или два пака спорят за имя.
function expand(items) {
  const out = new Map(), rivals = new Map(), without = new Map(), needed = new Map();
  for (const item of items.filter(i => i.startsWith('-'))) without.set(item.slice(1), false);
  const add = (ref, pack, by) => {
    const skill = parse(ref);
    const cut = [ref, skill.name].find(k => without.has(k));
    if (cut) { without.set(cut, true); if (by) needed.set(skill.name, parse(by).name); return; }
    if (out.has(ref)) { if (pack) out.get(ref).packs.add(pack); return; }
    out.set(ref, { ...skill, packs: new Set(pack ? [pack] : []) });
    for (const need of config.needs?.[ref] ?? []) add(need, pack, ref);
  };
  for (const item of items.filter(i => !i.startsWith('-'))) {
    if (/[/@]/.test(item)) add(item, null);
    else for (const ref of (config.packs?.[item] ?? fail(L(`No pack ${item}`, `Нет пака ${item}`))).skills) add(ref, item);
  }
  // Первым идёт пак, где скилл назван прямо, а не пришёл по связи.
  const direct = (pack, ref) => config.packs[pack].skills.includes(ref);
  for (const s of out.values()) s.packs = new Set([...s.packs].sort((a, b) => direct(b, s.ref) - direct(a, s.ref)));
  for (const name of new Set([...out.values()].map(x => x.name))) {
    const same = [...out.values()].filter(x => x.name === name);
    if (same.length > 1) { rivals.set(name, same); same.forEach(x => out.delete(x.ref)); }
  }
  return { skills: out, rivals, needed, idle: [...without].filter(([, used]) => !used).map(([k]) => k) };
}

function targetId(only) {
  const ids = Object.keys(config.projects ?? {});
  if (only === 'global' || ids.includes(only)) return only;
  const full = path.isAbsolute(only) || /[\\/]/.test(only);
  const root = full && (real(path.resolve(only)) ?? path.resolve(only));
  const matches = ids.filter(id => {
    const dir = path.resolve(HOME, id);
    return full ? (real(dir) ?? dir) === root : path.basename(dir) === only;
  });
  if (matches.length > 1) fail(L(`Several projects are named ${only}. Give the path: ${matches.join(', ')}`, `Несколько проектов с именем ${only}. Укажи путь: ${matches.join(', ')}`));
  return matches[0];
}

const GLOBAL = Symbol('global');
function targets(only) {
  const all = [{ id: 'global', root: USER, items: config.global ?? [] },
    ...Object.entries(config.projects ?? {}).map(([id, items]) => ({ id, root: path.resolve(HOME, id), items }))];
  const id = only && targetId(only);
  const chosen = only ? all.filter(t => t.id === id) : all;
  if (!chosen.length) fail(L(`skills.json has no target ${only}. It has: ${all.map(t => t.id).join(', ')}`, `В skills.json нет цели ${only}. Есть: ${all.map(t => t.id).join(', ')}`));
  const everywhere = expand(config.global ?? []).skills;
  return chosen.map(t => {
    const { skills: want, rivals, needed, idle } = expand(t.items);
    if (t.id !== 'global') for (const s of everywhere.values()) {
      // Глобальный скилл в проекте не повторяем, а другой с тем же именем агент увидел бы вторым.
      want.delete(s.ref);
      const other = [...want.values()].find(w => w.name === s.name);
      if (other) { rivals.set(s.name, [{ ...s, packs: new Set([GLOBAL]) }, other]); want.delete(other.ref); }
    }
    return { ...t, want, everywhere, rivals, needed, idle };
  });
}

// --- Папки

const stat = p => { try { return fs.lstatSync(p); } catch { return null; } };
const real = p => { try { return fs.realpathSync(p); } catch { return null; } };
const names = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => !n.startsWith('.') && (stat(path.join(dir, n))?.isSymbolicLink() || fs.existsSync(path.join(dir, n, 'SKILL.md')))) : []);
const ownDir = name => path.join(LIB, 'own', name);

function files(dir, prefix = '') {
  return fs.readdirSync(path.join(dir, prefix), { withFileTypes: true }).flatMap(e => {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.name === '.git' || e.name === '.DS_Store') return [];
    return e.isDirectory() ? files(dir, rel) : [rel];
  }).sort();
}

function hash(dir) {
  const sum = createHash('sha256');
  for (const f of files(dir)) {
    const at = path.join(dir, f);
    let body = stat(at).isSymbolicLink() ? Buffer.from(fs.readlinkSync(at)) : fs.readFileSync(at);
    if (!body.includes(0)) body = Buffer.from(body.toString('utf8').replaceAll('\r\n', '\n')); // Git на Windows меняет концы строк
    sum.update(`${f}\0${body.length}\0`).update(body);
  }
  return sum.digest('hex').slice(0, 16);
}

function link(to, at) {
  fs.mkdirSync(path.dirname(at), { recursive: true });
  const base = fs.realpathSync(path.dirname(at));
  // junction работает в Windows без прав администратора, но только с полным путём
  fs.symlinkSync(process.platform === 'win32' ? to : path.relative(base, fs.realpathSync(to)), at, 'junction');
}

const inside = (p, dir) => { const rel = path.relative(p.startsWith(dir) ? dir : real(dir) ?? dir, p); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
// Git без поддержки ссылок кладёт вместо ссылки маленький файл с адресом.
const brokenLink = p => {
  const s = stat(p);
  if (!s || s.isSymbolicLink()) return Boolean(s) && !real(p);
  return s.isFile() && s.size < 1024 && new RegExp(`^[^\\n]*/${path.basename(p).replaceAll('.', '\\.')}\\s*$`).test(fs.readFileSync(p, 'utf8'));
};
const skillAt = p => fs.existsSync(path.join(p, 'SKILL.md'));

// Папки, куда клиенту нужны ссылки: своя папка из agents.mjs или folders в skills.json. Остальные читают .agents/skills сами.
// .claude/skills смотрим всегда: там бывают скиллы, поставленные руками.
function linkFolders(target) {
  const level = target.id === 'global' ? 'global' : 'project';
  const custom = id => { const f = config.folders?.[id]; return typeof f === 'string' ? f : f?.[level]; };
  const used = AGENTS.map(id => ({ agent: id, rel: config.folders?.[id] ? custom(id) : folderOf(id), use: true })).filter(f => f.rel);
  if (!AGENTS.includes('claude-code')) used.push({ agent: 'claude-code', rel: folderOf('claude-code'), use: false });
  const main = path.join(target.root, '.agents', 'skills');
  return used.map(f => ({ ...f, dir: path.resolve(target.root, f.rel) })).filter(f => {
    if (!inside(f.dir, target.root)) fail(L(`skills.json: folder of ${f.agent} must stay inside the project or the home folder`, `skills.json: папка ${f.agent} должна быть внутри проекта или домашней папки`));
    return f.dir !== main;
  });
}

// Что можно убрать без потерь: ссылку или копию версии, которая есть в библиотеке или у автора.
function removable(p, name) {
  const s = stat(p);
  if (!s || brokenLink(p)) return true;
  if (!s.isSymbolicLink() && (!s.isDirectory() || inside(real(p), LIB) || stat(path.join(p, '.git')))) return false;
  const known = Object.entries(lock.skills).flatMap(([ref, list]) => (parse(ref).name === name ? list : []));
  return real(p) === real(ownDir(name)) || known.includes(hash(real(p)));
}

function remove(p, name) {
  if (!removable(p, name)) fail(L(`${p}: holds something the library does not have, not deleting it`, `${p}: здесь есть то, чего нет в библиотеке, не удаляю`));
  if (stat(p)?.isSymbolicLink()) fs.unlinkSync(p);
  else fs.rmSync(p, { recursive: true, force: true });
}

// Копия готовится рядом и встаёт на место целиком.
function copy(from, to, name) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const next = fs.mkdtempSync(path.join(path.dirname(to), '.skill-'));
  try {
    fs.cpSync(from, next, { recursive: true, verbatimSymlinks: true });
    remove(to, name);
    fs.renameSync(next, to);
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
  }
}

// --- Чужие репозитории

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim();
const url = source => (source.includes('://') ? source : `https://github.com/${source}.git`);
// Проект сам ведёт этот скилл, а библиотека раздаёт его копии другим.
function authored(root, name) {
  const sources = Object.keys(lock.skills).filter(ref => ref.includes('@') && parse(ref).name === name).map(ref => parse(ref).source);
  if (!sources.length || !fs.existsSync(path.join(root, '.git'))) return false;
  const plain = u => u.replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '');
  try { const remote = plain(git(['remote', 'get-url', 'origin'], root)); return sources.some(s => plain(url(s)) === remote); } catch { return false; }
}
const head = source => git(['ls-remote', url(source), 'HEAD']).split(/\s/)[0] || fail(L(`${source}: latest version not found`, `${source}: не нашёл последнюю версию`));
const fetched = new Map();
const temporary = [];
process.on('exit', () => temporary.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

function fetchSource(source, commit) {
  const key = `${source} ${commit}`;
  if (!fetched.has(key)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-'));
    temporary.push(dir);
    git(['init', '-q'], dir);
    git(['fetch', '-q', '--depth', '1', url(source), commit], dir);
    git(['-c', 'core.autocrlf=false', '-c', 'core.symlinks=false', 'checkout', '-q', 'FETCH_HEAD'], dir);
    fetched.set(key, dir);
  }
  return fetched.get(key);
}

function findSkill(repo, name) {
  let found = files(repo).filter(f => f.endsWith('/SKILL.md') && path.posix.basename(path.posix.dirname(f)) === name);
  const single = path.join(repo, 'SKILL.md');
  if (!found.length && fs.existsSync(single) && new RegExp(`^name:\\s*["']?${name.replaceAll('.', '\\.')}["']?\\s*$`, 'm').test(fs.readFileSync(single, 'utf8'))) return repo;
  if (!found.length) fail(L(`No skill ${name} in the repository`, `Скилла ${name} нет в репозитории`), 'no-skill');
  // Авторы держат рядом копии для разных клиентов (.claude/skills, .cursor/skills): оригинал – вне скрытых папок.
  const open = found.filter(f => !f.split('/').some(part => part.startsWith('.')));
  if (open.length === 1 || new Set(found.map(f => hash(path.join(repo, path.dirname(f))))).size === 1) found = [open[0] ?? found[0]];
  if (found.length > 1) fail(L(`Skill ${name} is in several folders: ${found.join(', ')}`, `Скилл ${name} найден в нескольких папках: ${found.join(', ')}`));
  return path.join(repo, path.dirname(found[0]));
}

// Ссылки из чужого репозитория выгружены текстом с адресом. Те, что ведут внутрь него, заменяем содержимым, остальные оставляем текстом.
function resolveLinks(repo, skill, out) {
  const base = fs.realpathSync(repo);
  for (const line of git(['ls-files', '-s', '-z'], repo).split('\0')) {
    const [, mode, file] = line.match(/^(\d+) \S+ \d\t([\s\S]+)$/) ?? [];
    const at = mode === '120000' && path.join(base, file);
    if (!at || !inside(at, skill)) continue;
    const to = real(path.resolve(path.dirname(at), fs.readFileSync(at, 'utf8')));
    const rel = to && path.relative(base, to).split(path.sep);
    if (!rel || ['', '..', '.git'].includes(rel[0]) || path.isAbsolute(rel[0]) || inside(at, to)) continue;
    const place = path.join(out, path.relative(real(skill), at));
    fs.rmSync(place, { force: true });
    fs.cpSync(to, place, { recursive: true });
  }
}

// Чужой скилл вместе с лицензией автора: без неё копию нельзя передавать дальше.
const prepared = new Map();
function withNotices(source, commit, name) {
  const key = `${source} ${commit} ${name}`;
  if (!prepared.has(key)) {
    const repo = fetchSource(source, commit), skill = findSkill(repo, name);
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'skills-')), name);
    temporary.push(path.dirname(out));
    fs.cpSync(skill, out, { recursive: true, verbatimSymlinks: true, filter: f => path.basename(f) !== '.git' });
    resolveLinks(repo, skill, out);
    for (const e of fs.readdirSync(repo, { withFileTypes: true })) {
      if (e.isFile() && /^(licen[sc]e|notice|copying)/i.test(e.name) && !fs.existsSync(path.join(out, e.name))) fs.copyFileSync(path.join(repo, e.name), path.join(out, e.name));
    }
    prepared.set(key, out);
  }
  return prepared.get(key);
}

const sourceDir = s => {
  if (s.own) return fs.existsSync(path.join(ownDir(s.name), 'SKILL.md')) ? ownDir(s.name) : fail(L(`No folder own/${s.name}`, `Нет папки own/${s.name}`));
  return withNotices(s.source, lock.sources[s.source] ?? fail(L(`${s.ref}: read it first: node skills.mjs get ${s.ref}`, `${s.ref}: сначала прочитай его: node skills.mjs get ${s.ref}`), 'unread'), s.name);
};

// Отпечатки всех версий, которые ставил скрипт. По ним старая версия отличается от ручной правки.
function remember(ref, value) {
  const known = lock.skills[ref] ?? [];
  if (known[0] !== value) lock.skills[ref] = [value, ...known.filter(k => k !== value)];
}
// Тот же скилл, поставленный руками, отличается только лицензией, которую добавляет скрипт: его можно заменить без потерь.
function knowPlain(s) {
  try {
    const value = current(s), plain = hash(findSkill(fetchSource(s.source, lock.sources[s.source]), s.name));
    lock.skills[s.ref] = [...new Set([value, ...(lock.skills[s.ref] ?? []), plain])];
  } catch { /* источник недоступен: решаем по записанным версиям */ }
}
const current = s => (s.own || !lock.skills[s.ref] && lock.sources[s.source] ? hash(sourceDir(s)) : lock.skills[s.ref]?.[0]);

// --- Состояние

const edited = () => L('compare it with the original (own/ or get), move what you need there, then delete the copy and run sync again', 'сравни с оригиналом (own/ или get), нужное перенеси туда, затем удали копию и повтори sync');

// Код состояния – для программ и карты, текст – для человека.
const STATES = {
  ok: () => L('ok', 'ок'),
  local: () => L('only here', 'только здесь'),
  hidden: who => L(`only here, not visible to ${who}`, `только здесь, не виден ${who}`),
  stranger: () => L('not from the library', 'не из библиотеки'),
  original: () => L('library original', 'оригинал библиотеки'),
  twin: () => L('duplicate of a global skill', 'дубль глобального'),
  'twin-early': () => L('the global one is not installed yet', 'глобальный ещё не установлен'),
  'twin-differs': () => L('duplicate of a global skill, different content', 'дубль глобального, содержание другое'),
  unlisted: () => L('from the library, but not listed', 'из библиотеки, но не в списке'),
  dropped: () => L('removed from the list', 'убран из списка'),
  'dropped-edited': () => L('removed from the list, edited by hand', 'убран из списка, изменён вручную'),
  conflict: list => L(`name conflict: ${list}`, `конфликт имён: ${list}`),
  'inside-library': () => L('the whole skills folder leads into the library', 'папка скиллов целиком ведёт в библиотеку'),
  unreadable: why => L(`could not be read: ${why}`, `не прочитался: ${why}`),
  absent: () => L('not installed', 'не установлен'),
  'client-differs': who => L(`${who} has another version`, `у ${who} другая версия`),
  edited: () => L('edited by hand', 'изменён вручную'),
  foreign: () => L("the project has its own skill with this name", 'у проекта свой скилл с таким именем'),
  'broken-link': () => L('the link leads nowhere', 'ссылка никуда не ведёт'),
  old: () => L('old version', 'старая версия'),
  'other-link': () => L('connected differently', 'подключён иначе'),
  partial: () => L('not visible to every agent', 'виден не всем агентам'),
  flawed: what => L(`some agents will skip it: ${what}`, `часть агентов его пропустит: ${what}`),
  needed: by => L(`excluded from the packs, but ${by} needs it`, `убран из паков, но нужен для ${by}`),
  'idle-minus': () => L('this minus removes nothing', 'минус ничего не убирает'),
};
const say = (row, code, detail) => Object.assign(row, { code, state: STATES[code](detail) });

// Требования agentskills.io, без которых строгие клиенты пропускают скилл молча.
function flaws(dir, name) {
  const head = front(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'));
  const own = head.match(/^name:[ \t]*(.*)$/m)?.[1].replace(/\s+#.*$/, '').trim().replace(/^(["'])(.*)\1$/, '$2');
  const about = describe(head);
  return [
    !own ? L('no name', 'нет name') : own !== name && L(`name is ${own}, the folder is ${name}`, `name – ${own}, папка – ${name}`),
    (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) && L('the name allows a–z, 0–9 and single hyphens, up to 64 characters', 'в имени допустимы a–z, 0–9 и одиночные дефисы, до 64 знаков'),
    !about ? L('no description', 'нет description') : about.length > 1024 && L(`description is ${about.length} characters, the limit is 1024`, `description – ${about.length} знаков, предел 1024`),
  ].filter(Boolean).join('; ');
}
const fixFlaws = () => L('fix it in own/; for a third-party skill keep a corrected copy in own/ under another name', 'исправь в own/, а от чужого скилла держи исправленную копию в own/ под другим именем');

function inspect(target) {
  const main = path.join(target.root, '.agents', 'skills');
  const folders = linkFolders(target);
  const rows = [];
  const byName = new Map([...target.want.values()].map(s => [s.name, s]));
  const placed = lock.placed[target.id] ?? [];
  const global = new Map([...target.everywhere.values()].map(s => [s.name, s]));
  const dirs = [main, ...folders.map(f => f.dir)];
  const intoLibrary = dirs.some(d => real(d) && inside(real(d), LIB));
  for (const name of new Set([...byName.keys(), ...target.rivals.keys(), ...dirs.flatMap(names)])) {
    const s = byName.get(name);
    const links = folders.map(f => ({ ...f, at: path.join(f.dir, name) }));
    // Свой скилл в home и глобально – ссылка на оригинал, в проекте – копия.
    const row = { name, skill: s, at: path.join(main, name), links, code: '', state: '', do: null, link: Boolean(s?.own && (target.id === 'global' || target.root === HOME)) };
    rows.push(row);
    try { judge(row); } catch (e) {
      if (e.reason === 'unread') throw e;
      Object.assign(say(row, 'unreadable', e.message), { do: null, stop: Boolean(s), warn: true });
    }
  }
  function judge(row) {
    const { name, skill: s, at, links } = row;
    const there = [at, ...links.map(l => l.at)].filter(p => stat(p));
    const rivals = target.rivals.get(name);
    if (rivals) {
      const from = x => `${x.ref} (${[...x.packs].map(p => (p === GLOBAL ? L('global', 'глобально') : p)).join(', ') || L('project row', 'строка проекта')})`;
      say(row, 'conflict', rivals.map(from).join(L(' and ', ' и ')));
      const minus = rivals.filter(x => !x.packs.has(GLOBAL)).map(x => `"-${x.ref}"`).join(L(' or ', ' или '));
      row.advice = L(`keep one, add the other to the project row with a minus: ${minus}`, `оставь один, добавь в строку проекта лишний с минусом: ${minus}`);
      row.stop = true;
      return;
    }
    if (s && !s.own && lock.sources[s.source] && there.some(p => skillAt(p) && !removable(p, name))) knowPlain(s);
    const safe = there.every(p => removable(p, name) || real(p) === real(at) && p !== at && removable(at, name));
    if (intoLibrary && s) { say(row, 'inside-library'); row.stop = true; return; }
    if (!s) {
      const twin = target.id !== 'global' && global.has(name);
      const known = there.length && safe && !there.every(brokenLink);
      const blind = target.id === 'global' ? [] : AGENTS.filter(id => !skillAt(links.find(l => l.agent === id)?.at ?? at));
      if (target.id === 'global') say(row, 'stranger');
      else if (blind.length) say(row, 'hidden', blind.map(title).join(', '));
      else say(row, 'local');
      if (twin) {
        say(row, 'twin');
        // Копию проекта убираем, только когда глобальный скилл действительно стоит у всех агентов.
        const s = global.get(name);
        const everywhere = [path.join(USER, '.agents', 'skills', name), ...linkFolders({ id: 'global', root: USER }).filter(f => f.use).map(f => path.join(f.dir, name))];
        if (everywhere.some(p => !skillAt(p) || hash(real(p)) !== current(s))) { say(row, 'twin-early').warn = true; return; }
        if (!there.every(p => skillAt(p) && hash(real(p)) === current(s))) say(row, 'twin-differs').warn = true;
      } else if (!placed.includes(name) && authored(target.root, name)) say(row, 'original');
      else if (known && !placed.includes(name)) say(row, 'unlisted').warn = true;
      if (!intoLibrary && (placed.includes(name) || target.id === 'global' && there.some(p => stat(p).isSymbolicLink() && real(p) === real(ownDir(name))))) {
        if (!twin) say(row, 'dropped');
        row.warn = false;
        if (safe) row.do = 'remove';
        else { if (!twin) say(row, 'dropped-edited'); row.stop = true; row.advice = edited(); }
      }
      return;
    }
    if (!there.length) { say(row, 'absent').do = 'install'; return; }
    if (!safe) {
      // Та же версия, что нужна сейчас, но поставлена не скриптом.
      if (!there.every(p => !brokenLink(p) && stat(real(p)).isDirectory() && !inside(real(p), LIB) && hash(real(p)) === current(s))) {
        row.stop = true;
        const other = links.find(l => stat(l.at) && !removable(l.at, name));
        const foreign = !placed.includes(name) && target.id !== 'global' && !removable(at, name);
        if (foreign) say(row, 'foreign');
        else if (removable(at, name) && other) say(row, 'client-differs', title(other.agent));
        else say(row, 'edited');
        row.advice = foreign ? L('to keep it, add "-<name>" to the project row; to take the shared one, compare them, save what you need, delete the project folder and run sync again', 'оставить свой: добавь в строку проекта "-<имя>"; взять общий: сравни, нужное сохрани, убери папку проекта и повтори sync') : edited();
        return;
      }
    }
    const good = p => real(p) && !brokenLink(p) && (row.link ? real(p) === real(ownDir(name)) : real(p) !== real(ownDir(name)) && hash(real(p)) === current(s));
    if (there.some(p => brokenLink(p))) say(row, 'broken-link');
    else if (there.some(p => !good(p))) say(row, there.some(p => hash(real(p)) !== current(s)) ? 'old' : 'other-link');
    else if (!stat(at) || links.some(l => l.use && real(l.at) !== real(at))) say(row, 'partial');
    else say(row, 'ok');
    if (row.code !== 'ok') { row.do = 'install'; return; }
    const bad = flaws(real(at), name);
    if (bad) Object.assign(say(row, 'flawed', bad), { warn: true, advice: fixFlaws() });
  }
  for (const [name, by] of target.needed) {
    if (!skillAt(path.join(main, name)) && !global.has(name)) rows.push(say({ name, do: null, warn: true, advice: L(`bring ${name} back or remove ${by}`, `верни ${name} или убери ${by}`) }, 'needed', by));
  }
  for (const key of target.idle) rows.push(say({ name: key, do: null, warn: true, advice: L(`delete "-${key}" from the project row`, `удали "-${key}" из строки проекта`) }, 'idle-minus'));
  return rows.sort((a, b) => (a.name < b.name ? -1 : 1));
}

function install(row) {
  const from = sourceDir(row.skill);
  const value = hash(from);
  remember(row.skill.ref, value);
  if (row.link) { if (real(row.at) !== real(from)) { remove(row.at, row.name); link(from, row.at); } }
  else if (!stat(row.at)?.isDirectory() || hash(row.at) !== value) copy(from, row.at, row.name);
  for (const l of row.links) if (l.use && real(l.at) !== real(row.at)) { remove(l.at, row.name); link(row.at, l.at); }
}

// Что в папках скиллов ещё не закоммичено и в какой ветке проект: sync пишет в чужой репозиторий.
function gitNote(t) {
  if (t.id === 'global' || !fs.existsSync(path.join(t.root, '.git'))) return null;
  try {
    const dirty = git(['status', '--porcelain', '--', ...[path.join(t.root, '.agents', 'skills'), ...linkFolders(t).map(f => f.dir)].filter(stat)], t.root).split('\n').filter(Boolean).length;
    const branch = git(['branch', '--show-current'], t.root) || L('no branch', 'без ветки');
    return [dirty && L('the skills folder has uncommitted files', 'в папке скиллов есть незакоммиченное'), !['main', 'master'].includes(branch) && L(`branch ${branch}`, `ветка ${branch}`)].filter(Boolean).join(', ') || null;
  } catch { return null; }
}
// Один совет на все скиллы, которым он подходит.
function advise(rows) {
  for (const advice of new Set(rows.map(r => r.advice).filter(Boolean))) {
    const same = rows.filter(r => r.advice === advice).map(r => r.name);
    console.log(`  → ${same.join(', ')}: ${same.length === 1 ? advice.replace(/<имя>|<name>/g, same[0]) : advice}`);
  }
}

// Чужой порядок: проект показываем, но не сверяем и не меняем.
const untouched = t => (config.untouched ?? []).includes(t.id);
const label = t => (t.id === 'global' ? L('Global', 'Глобально') : t.id === '.' ? 'home' : path.basename(t.root));

function table(rows) {
  if (!rows.length) return;
  const width = rows[0].map((_, i) => Math.max(...rows.map(r => r[i].length)));
  for (const r of rows) console.log('  ' + r.map((c, i) => c.padEnd(width[i])).join('  ').trimEnd());
}

// --- Команды

function report(only) {
  return {
    lang: lang(),
    agents: AGENTS,
    packs: config.packs ?? {},
    needs: config.needs ?? {},
    sources: lock.sources,
    targets: targets(only).map(t => {
      const exists = fs.existsSync(t.root);
      return { id: t.id, label: label(t), root: t.root, exists, items: t.items, untouched: untouched(t), skills: exists ? inspect(t).map(r => ({ advice: r.advice ?? null,
        name: r.name, ref: r.skill?.ref ?? null, packs: [...(r.skill?.packs ?? [])], code: r.code, state: r.state, todo: r.do, stop: Boolean(r.stop), warn: Boolean(r.warn),
        path: r.at ? [r.at, ...r.links.map(l => l.at)].find(skillAt) ?? r.at : null,
        seen: Object.fromEntries(AGENTS.map(id => [id, Boolean(r.at) && skillAt(r.links.find(l => l.agent === id)?.at ?? r.at)])),
      })) : [] };
    }),
  };
}

function status(only, { json, check }) {
  if (json) {
    const data = report(only);
    console.log(JSON.stringify(data, null, 2));
    if (check && data.targets.some(t => !t.untouched && t.skills.some(s => s.todo || s.stop || s.warn))) process.exitCode = 1;
    return;
  }
  let clean = true;
  const absent = [];
  for (const t of targets(only)) {
    console.log(`\n${label(t)}  ${t.items.join(', ') || L('empty', 'пусто')}`);
    if (!fs.existsSync(t.root)) { console.log(`  ${L('the project is not on this computer', 'проекта нет на этом компьютере')}`); absent.push(label(t)); continue; }
    const rows = inspect(t);
    if (rows.length) table(rows.map(r => [r.name, r.skill?.ref.replace(/@.*/, '') ?? '–', r.state]));
    if (!untouched(t)) advise(rows);
    const note = !untouched(t) && gitNote(t);
    if (note) console.log(`  Git: ${note}`);
    if (!untouched(t) && rows.some(r => r.do || r.stop || r.warn)) clean = false;
  }
  const rest = absent.length ? L(` Not checked, not on this computer: ${absent.join(', ')}.`, ` Не проверено, нет на этом компьютере: ${absent.join(', ')}.`) : '';
  console.log(`\n${clean ? L('Everything matches skills.json.', 'Всё совпадает со skills.json.') + rest : L('There are differences. Plan: node skills.mjs sync', 'Есть расхождения. План: node skills.mjs sync')}`);
  if (check && !clean) process.exitCode = 1;
}

// Меняет строку цели в памяти, показывает план и только с --apply записывает skills.json.
function edit(command, [only, ...items], apply) {
  if (!only || !items.length) fail(L(`Name a target and skills: node skills.mjs ${command} project pack-or-skill`, `Назови цель и скиллы: node skills.mjs ${command} проект пак-или-скилл`));
  config.projects ??= {};
  let id = targetId(only);
  if (!id) {
    const root = real(path.resolve(only)) ?? path.resolve(only);
    if (command !== 'add' || !fs.existsSync(path.join(root, '.git'))) fail(L(`skills.json has no target ${only}. Name a new project by the path to its Git repository`, `В skills.json нет цели ${only}. Новый проект назови путём к его репозиторию Git`));
    id = path.relative(HOME, root).replaceAll(path.sep, '/') || '.';
    if (path.isAbsolute(id)) fail(L('The library and the project are on different drives. Keep them on one drive so that paths stay portable.', 'Библиотека и проект на разных дисках. Для переносимых путей размести их на одном диске.'));
    config.projects[id] ??= [];
  }
  if (config.untouched?.includes(id)) fail(L(`${only}: this project is listed in untouched`, `${only}: набор этого проекта не меняем`));
  let row = id === 'global' ? (config.global ??= []) : config.projects[id];
  const before = [...row];
  const had = expand(before).skills;
  const same = (a, item) => a === item || /[/@]/.test(a) && !a.startsWith('-') && parse(a).name === item;
  for (const item of items) {
    if (command === 'add') {
      const plain = item.replace(/^-/, '');
      const ref = item.startsWith('-') || item in (config.packs ?? {}) || /[/@]/.test(item) ? item : fail(L(`No pack ${item}. Name a skill in full: own/${item} or owner/repo@${item}`, `Нет пака ${item}. Скилл называй полностью: own/${item} или владелец/репозиторий@${item}`));
      row = row.filter(a => a !== (item.startsWith('-') ? plain : `-${item}`) && !(!item.startsWith('-') && /[/@]/.test(item) && a === `-${parse(item).name}`));
      if (!row.includes(ref)) row.push(ref);
    } else {
      const left = row.filter(a => !same(a, item));
      const name = /[/@]/.test(item) ? parse(item).name : item;
      const still = [...expand(left).skills.values()].find(s => s.name === name);
      // Скилл приходит из пака: пак оставляем, скилл исключаем.
      if (left.length === row.length && !still) fail(L(`${only}: ${item} does not come from the library here`, `${only}: ${item} здесь не из библиотеки`));
      row = still ? [...left, `-${name}`] : left;
    }
  }
  if (id === 'global') config.global = row; else config.projects[id] = row;
  const has = expand(row).skills;
  console.log(`${id}: ${JSON.stringify(before)} → ${JSON.stringify(row)}`);
  const goal = id === 'global' ? undefined : id; // глобальный набор убирает и возвращает копии в проектах
  const list = targets(goal).flatMap(t => [...t.want.values(), ...[...t.rivals.values()].flat()]);
  for (const source of new Set(list.map(s => s.source).filter(Boolean))) if (!lock.sources[source]) { const { ref } = list.find(s => s.source === source); fail(L(`${source}: read the skill first: node skills.mjs get ${ref}`, `${source}: сначала прочитай скилл: node skills.mjs get ${ref}`)); };
  if (apply) fs.writeFileSync(path.join(LIB, 'skills.json'), JSON.stringify(config, null, 2) + '\n');
  // В проектах трогаем только то, что сменило уровень: остальные отложенные изменения ждут своего sync.
  const moved = new Set([...had.values(), ...has.values()].filter(s => had.has(s.ref) !== has.has(s.ref)).map(s => s.name));
  sync(goal, apply, id === 'global' ? (t, name) => t.id === 'global' || moved.has(name) : undefined);
}

function sync(only, apply, concerns = () => true) {
  const verbs = { install: L('install', 'поставить'), remove: L('remove', 'убрать') };
  let planned = 0, stopped = 0;
  for (const t of targets(only)) {
    if (untouched(t)) continue;
    if (!fs.existsSync(t.root)) { console.log(`\n${label(t)}: ${L('the project is not on this computer, skipping', 'проекта нет на этом компьютере, пропускаю')}`); continue; }
    const rows = inspect(t).filter(r => concerns(t, r.name));
    const todo = rows.filter(r => r.do), stop = rows.filter(r => r.stop), warn = rows.filter(r => r.warn && !r.do && !r.stop);
    planned += todo.length; stopped += stop.length;
    // То, что уже стоит и совпадает, тоже принимаем под управление.
    const matched = rows.filter(r => r.skill && ['ok', 'flawed'].includes(r.code) && !lock.placed[t.id]?.includes(r.name));
    if (apply && matched.length) {
      for (const r of matched) remember(r.skill.ref, current(r.skill));
      lock.placed[t.id] = [...(lock.placed[t.id] ?? []), ...matched.map(r => r.name)].sort();
      saveLock();
    }
    if (!todo.length && !stop.length && !warn.length) continue;
    console.log(`\n${label(t)}`);
    table([...todo.map(r => [verbs[r.do], r.name, r.state]), ...stop.map(r => [L('leave alone', 'не трогаю'), r.name, r.state]), ...warn.map(r => [L('attention', 'внимание'), r.name, r.state])]);
    advise([...stop, ...warn]);
    const note = todo.length && gitNote(t);
    if (note) console.log(`  ${L('Git before installing', 'Git до установки')}: ${note}`);
    // До первой записи проверяем, что все источники на месте.
    const bad = todo.filter(r => r.do === 'install').map(r => ({ name: r.name, what: flaws(sourceDir(r.skill), r.name), advice: fixFlaws() })).filter(r => r.what);
    if (bad.length) { table(bad.map(r => [L('attention', 'внимание'), r.name, STATES.flawed(r.what)])); advise(bad); }
    if (!apply) continue;
    for (const r of todo) {
      const placed = new Set(lock.placed[t.id] ?? []);
      if (r.do === 'install') { install(r); placed.add(r.name); }
      else { for (const p of [...r.links.map(l => l.at), r.at]) remove(p, r.name); placed.delete(r.name); }
      lock.placed[t.id] = [...placed].sort();
      saveLock();
    }
  }
  if (!planned) console.log(`\n${L('Nothing to change.', 'Менять нечего.')}`);
  else console.log(`\n${apply ? L(`Done: ${planned}. Check in a new chat.`, `Готово: ${planned}. Проверь в новом чате.`) : L('This is the plan. To carry it out, repeat the command with --apply', 'Это план. Выполнить: та же команда с --apply')}`);
  if (stopped) { console.log(L(`Need a decision: ${stopped}.`, `Требуют решения: ${stopped}.`)); process.exitCode = 1; }
}

function get(refs) {
  if (!refs.length) fail(L('Name the skills: node skills.mjs get owner/repo@name', 'Назови скиллы: node skills.mjs get владелец/репозиторий@имя'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-read-'));
  const { skills, rivals } = expand(refs);
  if (rivals.size) fail(L(`One at a time, these share a name: ${[...rivals.keys()].join(', ')}`, `Один скилл за раз: одинаковое имя ${[...rivals.keys()].join(', ')}`));
  for (const ref of skills.values()) {
    if (ref.own) continue;
    const pinned = lock.sources[ref.source];
    lock.sources[ref.source] ??= head(ref.source);
    let from;
    try { from = withNotices(ref.source, lock.sources[ref.source], ref.name); } catch (e) {
      if (!pinned || e.reason !== 'no-skill') throw e;
      fail(L(`${e.message} at the recorded version ${pinned.slice(0, 8)}. It may be newer: node skills.mjs update ${ref.source}`, `${e.message} в записанной версии ${pinned.slice(0, 8)}. Возможно, он появился позже: node skills.mjs update ${ref.source}`));
    }
    fs.cpSync(from, path.join(out, ref.name), { recursive: true });
    console.log(`${ref.name}  ${ref.source}  ${lock.sources[ref.source].slice(0, 8)}`);
    const bad = flaws(from, ref.name);
    if (bad) console.log(`  ${STATES.flawed(bad)}`);
  }
  saveLock();
  console.log(`\n${L('Read before installing', 'Прочитай до установки')}: ${out}`);
}

function update(only, apply, back) {
  if (only && !lock.sources[only]) fail(L(`No source ${only}. There are: ${Object.keys(lock.sources).join(', ')}`, `Нет источника ${only}. Есть: ${Object.keys(lock.sources).join(', ')}`));
  if (apply) {
    const seen = readJson(PENDING, {});
    const pending = Object.fromEntries(Object.entries(seen).filter(([source]) => Object.hasOwn(lock.sources, source) && (!only || source === only)));
    if (!Object.keys(pending).length) fail(L('Look at the changes first: node skills.mjs update', 'Сначала посмотри изменения: node skills.mjs update'));
    const used = new Set([config.global ?? [], ...Object.values(config.projects ?? {})].flatMap(items => { const { skills, rivals } = expand(items); return [...skills.keys(), ...[...rivals.values()].flat().map(x => x.ref)]; }));
    const next = new Map();
    for (const ref of Object.keys(lock.skills)) {
      const s = parse(ref);
      if (pending[s.source]) try { next.set(ref, hash(withNotices(s.source, pending[s.source], s.name))); } catch (e) {
        if (used.has(ref)) fail(L(`${e.message}. The author removed or renamed ${s.name}: remove it from skills.json first. No versions accepted`, `${e.message}. Автор убрал или переименовал ${s.name}: сначала убери его из skills.json. Версии не приняты`));
      }
    }
    for (const source of Object.keys(pending)) lock.before[source] = lock.sources[source];
    Object.assign(lock.sources, pending);
    for (const [ref, value] of next) remember(ref, value);
    saveLock();
    fs.rmSync(PENDING);
    const list = Object.keys(pending).join(', ');
    console.log(L(`Versions accepted: ${list}. To place them in projects: node skills.mjs sync`, `Версии приняты: ${list}. Разложить по проектам: node skills.mjs sync`));
    return;
  }
  if (back && !lock.before[only]) fail(only ? L(`${only}: no previous version recorded`, `${only}: прежняя версия не записана`) : L('Name the source: node skills.mjs update source --back', 'Назови источник: node skills.mjs update источник --back'));
  const pending = {};
  for (const [source, commit] of Object.entries(lock.sources)) {
    if (only && source !== only) continue;
    const next = back ? lock.before[source] : head(source);
    if (next === commit) { console.log(`${source}: ${L('no new versions', 'новых версий нет')}`); continue; }
    pending[source] = next;
    console.log(`\n${source}: ${commit.slice(0, 8)} → ${next.slice(0, 8)}`);
    if (!source.includes('://')) console.log(`  https://github.com/${source}/compare/${commit}...${next}`);
    for (const ref of Object.keys(lock.skills)) {
      const s = parse(ref);
      if (s.source !== source) continue;
      let to;
      try { to = withNotices(source, next, s.name); } catch { console.log(`  ${s.name}: ${L('the author removed or renamed it', 'автор убрал или переименовал')}`); continue; }
      const from = withNotices(source, commit, s.name);
      if (hash(from) === hash(to)) continue;
      const both = [...new Set([...files(from), ...files(to)])];
      const text = (d, f) => (fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f), 'utf8') : null);
      console.log(`  ${s.name}: ${both.filter(f => text(from, f) !== text(to, f)).join(', ')}`);
    }
  }
  if (Object.keys(pending).length) {
    fs.writeFileSync(PENDING, JSON.stringify(pending));
    console.log(`\n${L('To accept these versions', 'Принять эти версии')}: node skills.mjs update --apply`);
  }
}

// --- Что видят агенты

async function look(only) {
  const all = report().targets.filter(t => t.exists);
  const global = all.find(t => t.id === 'global');
  const chosen = new Set(targets(only).map(t => t.id));
  const placed = t => t.skills.filter(s => s.path && fs.existsSync(path.join(s.path, 'SKILL.md')))
    .map(s => { const { manual } = details(s.path); return { name: s.name, manual: manual.claude || manual.codex, seen: s.seen }; });
  // Глобальные проверяем в пустой папке, чтобы не примешались скиллы проекта.
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-empty-'));
  temporary.push(empty);
  const places = all.filter(t => chosen.has(t.id)).map(t => ({
    id: t.id, label: t.label, untouched: t.untouched, root: t === global ? empty : t.root,
    skills: [...new Map([...placed(global), ...placed(t)].map(s => [s.name, s])).values()],
  }));
  return { places, rows: await ask(AGENTS, places) };
}

async function agents(only) {
  const { places, rows } = await look(only);
  let bad = false;
  const skipped = new Set();
  for (const place of places) {
    console.log(`\n${place.label}  ${L('expected to be visible', 'должно быть видно')}: ${place.skills.length}`);
    table(rows.filter(r => r.place === place.id).map(r => {
      if (r.absent) { skipped.add(title(r.agent)); return [title(r.agent), L('not on this computer', 'нет на этом компьютере')]; }
      if (!place.untouched && (r.error || r.missing.length || r.twice.length)) bad = true;
      return [title(r.agent), r.error ? L(`not checked: ${r.error}`, `не проверен: ${r.error}`) : [L(`sees ${r.seen}`, `видит ${r.seen}`) + (r.folders ? L(' (by folders, not asked)', ' (по папкам, без опроса)') : ''), r.manual.length && L(`by name only ${r.manual.length}`, `только по имени ${r.manual.length}`),
        r.missing.length && L(`DOES NOT SEE: ${r.missing.join(', ')}`, `НЕ ВИДИТ: ${r.missing.join(', ')}`), r.twice.length && L(`sees twice: ${r.twice.join(', ')}`, `видит дважды: ${r.twice.join(', ')}`)].filter(Boolean).join('; ')];
    }));
  }
  if (!rows.some(r => !r.absent)) {
    console.log(L('No agent could be checked. Check agents in skills.json and PATH.', 'Не удалось проверить ни одного агента. Проверь agents в skills.json и PATH.'));
    process.exitCode = 1;
    return;
  }
  const rest = skipped.size ? L(` Not checked, not on this computer: ${[...skipped].join(', ')}.`, ` Не проверены, нет на этом компьютере: ${[...skipped].join(', ')}.`) : '';
  console.log(`\n${bad ? L('There are differences.', 'Есть расхождения.') : L('The agents see everything that is installed.', 'Агенты видят всё, что стоит.') + rest}`);
  if (bad) process.exitCode = 1;
}

// --- Карта

const front = text => text.replaceAll('\r\n', '\n').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
const describe = head => (head.match(/^description:[ \t]*(.*(?:\n[ \t]+.*)*)/m)?.[1] ?? '').replace(/^[>|][+-]?\s*/, '').replace(/\s+/g, ' ').trim().replace(/^(["'])(.*)\1$/, '$2');

function details(dir) {
  const text = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8');
  const codex = path.join(dir, 'agents', 'openai.yaml');
  return {
    description: describe(front(text)), text, hash: hash(real(dir)),
    // Скилл с ручным вызовом агент сам не выбирает.
    manual: { claude: /^disable-model-invocation:\s*true/m.test(front(text)), codex: fs.existsSync(codex) && /allow_implicit_invocation:\s*false/.test(fs.readFileSync(codex, 'utf8')) },
  };
}

// Когда скилл открывали последний раз: по локальным журналам Claude Code и Codex, приблизительно.
const DAYS = 28;
function lastOpened() {
  const since = Date.now() - DAYS * 864e5, dates = {}, logs = [];
  const walk = dir => { for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) walk(at);
    else if (e.name.endsWith('.jsonl')) { const time = fs.statSync(at).mtimeMs; if (time > since) logs.push([at, time]); }
  } };
  for (const dir of ['.claude/projects', '.codex/sessions']) walk(path.join(USER, dir));
  const times = new Map(logs);
  const pattern = '"name":"Skill","input":\\{"skill":"[a-z0-9:-]+|<command-name>/[a-z0-9:-]+|"(?:name":"(?:Read|Bash)|type":"(?:function_call|custom_tool_call|local_shell_call))".{0,3000}?skills/[a-z0-9-]+/SKILL\\.md';
  try {
    for (let i = 0; i < logs.length; i += 200) {
      const found = spawnSync('rg', ['--no-config', '-oN', '--with-filename', '--null', '--no-messages', pattern, ...logs.slice(i, i + 200).map(l => l[0])], { encoding: 'utf8', maxBuffer: 1 << 29 });
      if (found.error) return null;
      for (const line of found.stdout.split('\n')) {
        const [file, match] = line.split('\0');
        const name = match?.match(/([a-z0-9-]+)(?:\/SKILL\.md)?$/)?.[1];
        if (name && times.get(file) > (dates[name] ?? 0)) dates[name] = times.get(file);
      }
    }
  } catch { return null; }
  return logs.length ? dates : null;
}

async function map(file, fast) {
  const data = report();
  for (const t of data.targets) t.skills = t.skills.filter(s => s.path && fs.existsSync(path.join(s.path, 'SKILL.md'))).map(s => ({ ...s, ...details(s.path) }));
  // Папки, которые читает другой агент: показываем, но не меняем.
  data.shown = Object.entries(config.shown ?? {}).map(([label, dirs]) => ({ label, skills: dirs.flatMap(d => names(path.resolve(HOME, d)).map(n => path.resolve(HOME, d, n)))
    .filter(p => fs.existsSync(path.join(p, 'SKILL.md'))).map(p => ({ name: path.basename(p), path: p, ...details(p) })) }));
  const captions = readJson(path.join(LIB, 'captions.json'), { projects: {}, topics: {} });
  const icons = fs.existsSync(path.join(LIB, 'icons')) ? fs.readdirSync(path.join(LIB, 'icons')).filter(f => f.endsWith('.svg')) : [];
  data.icons = Object.fromEntries(icons.map(f => [f.slice(0, -4), fs.readFileSync(path.join(LIB, 'icons', f), 'utf8')]));
  data.agents = data.agents.map(id => ({ id, title: title(id) }));
  // Доступ показываем по ответам самих агентов, с --fast – по папкам.
  Object.assign(data, { captions, live: fast ? null : (await look()).rows });
  Object.assign(data, { closed: config.closed ?? {}, opened: lastOpened(), days: DAYS });
  const out = path.resolve(file ?? path.join(os.tmpdir(), 'skills-map.html'));
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  fs.writeFileSync(out, fs.readFileSync(path.join(LIB, 'map.html'), 'utf8').replace('/*DATA*/null', () => json));
  console.log(`${L('Map', 'Карта')}: ${out}`);
  const known = new Set(Object.values(captions.topics).flatMap(Object.keys));
  const bare = [...new Set([...data.targets, ...data.shown].flatMap(t => t.skills.map(s => s.name)))].filter(n => !known.has(n));
  if (bare.length) console.log(`${L('No short caption in captions.json', 'Без короткой подписи в captions.json')}: ${bare.join(', ')}`);
  if (file) return;
  const [cmd, args] = process.platform === 'darwin' ? ['open', [out]] : process.platform === 'win32' ? ['explorer', [out]] : ['xdg-open', [out]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => console.log(L('Open this file in a browser.', 'Открой этот файл в браузере.'))).unref();
}

// --- Раздача

// Собирает библиотеку для другого человека. Копируем файлы по фиксированному списку.
function share(to) {
  const out = path.resolve(to ?? fail(L('Name a new folder: node skills.mjs export folder', 'Назови новую папку: node skills.mjs export папка')));
  if (fs.existsSync(out) && (!fs.statSync(out).isDirectory() || fs.readdirSync(out).length)) fail(L(`${out}: the folder is not empty, name a new one`, `${out}: папка не пустая, назови новую`));
  if (inside(out, LIB)) fail(L('Export outside the library folder', 'Раздачу собирай вне папки библиотеки'));
  const temp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'skills-export-')), 'out');
  temporary.push(path.dirname(temp));
  const lib = path.join(temp, 'skills');
  fs.mkdirSync(path.join(lib, 'icons'), { recursive: true });
  const json = (name, data) => fs.writeFileSync(path.join(lib, name), JSON.stringify(data, null, 2) + '\n');
  for (const f of ['INSTALL.md', 'INSTALL.ru.md']) fs.copyFileSync(path.join(LIB, f), path.join(temp, f));
  for (const f of ['skills.mjs', 'agents.mjs', 'lang.mjs', 'map.html', 'README.md', 'README.ru.md']) fs.copyFileSync(path.join(LIB, f), path.join(lib, f));
  // Только файлы механизма. Содержимое пользовательского реестра остаётся на устройстве.
  for (const file of ['README.md', 'README.ru.md', 'LICENSE', 'tests/portable.test.mjs', '.github/workflows/portable.yml']) {
    const src = path.join(LIB, 'share', file);
    if (fs.existsSync(src)) {
      fs.mkdirSync(path.dirname(path.join(temp, file)), { recursive: true });
      fs.copyFileSync(src, path.join(temp, file));
    }
  }
  const manager = path.join(lib, 'own', 'skill-library');
  fs.mkdirSync(manager, { recursive: true });
  fs.copyFileSync(path.join(ownDir('skill-library'), 'SKILL.md'), path.join(manager, 'SKILL.md'));
  const agents = ['codex', 'claude-code', 'opencode', 'dsh'];
  for (const agent of agents) fs.copyFileSync(path.join(LIB, 'icons', agent + '.svg'), path.join(lib, 'icons', agent + '.svg'));
  json('skills.json', { agents, packs: {}, needs: {}, global: [], projects: { '.': [] } });
  json('captions.json', { projects: {}, topics: {} });

  // Второй заслон: имена своих проектов и домашняя папка в общих файлах.
  const secret = [USER, os.homedir(), ...Object.keys(config.projects ?? {}).map(id => path.basename(path.resolve(HOME, id))).filter(n => n !== path.basename(HOME)), ...Object.keys(config.shown ?? {}), ...Object.keys(config.closed ?? {})];
  const leaks = files(temp).flatMap(f => { const text = fs.readFileSync(path.join(temp, f), 'utf8'); return secret.filter(w => new RegExp(`(?<![\\w-])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(text)).map(w => `${f}: ${w}`); });
  if (leaks.length) fail(`${L('private data got into the export, nothing written', 'в раздачу попало личное, ничего не записано')}:\n  ${[...new Set(leaks)].join('\n  ')}`);

  fs.cpSync(temp, out, { recursive: true });
  console.log(`\n${L('Export', 'Раздача')}: ${out}\n${L('Start for an agent', 'Начало для агента')}: INSTALL.md`);
}

const HELP = () => L(`Skill library. Needs only Node.js 20+ and Git.

  node skills.mjs status [target] [--check]  what is installed and what differs from skills.json; --check makes a difference an error
  node skills.mjs status [target] --json     the same for programs
  node skills.mjs get <skill>...             download third-party skills to read before installing
  node skills.mjs add target <pack|skill>...  [--apply]  show what will be installed; --apply writes skills.json and installs
  node skills.mjs drop target <pack|skill>... [--apply]  the same for removal
  node skills.mjs sync [target] [--apply]    show the plan; --apply carries it out
  node skills.mjs update [source] [--apply]  what authors changed; --apply accepts what was shown
  node skills.mjs update source --back       show the return to the previous version, then update --apply
  node skills.mjs agents [target]            ask the agents themselves which skills they see
  node skills.mjs map [file.html] [--fast]   a page in the browser; --fast does not ask the agents
  node skills.mjs export <new folder>        the program and the single managing skill

Target: global, "." (the folder that holds the library) or a project path from skills.json. No target means all of them.
Skill: own/name, owner/repo@name or https://…@name. A minus before a name or reference excludes the skill from the project's packs.
The program changes only skill folders, skills.json and skills.lock.json. It removes only what it installed and leaves manual edits alone.`,
`Библиотека скиллов. Нужны только Node.js 20+ и Git.

  node skills.mjs status [цель] [--check]  что стоит и что расходится с skills.json, с --check расхождение – ошибка
  node skills.mjs status [цель] --json     то же для программ
  node skills.mjs get <скилл>...           скачать чужие скиллы, чтобы прочитать до установки
  node skills.mjs add цель <пак|скилл>...  [--apply]  показать, что поставится, с --apply записать в skills.json и поставить
  node skills.mjs drop цель <пак|скилл>... [--apply]  так же убрать
  node skills.mjs sync [цель] [--apply]    показать план, с --apply выполнить его
  node skills.mjs update [источник] [--apply]  что изменилось у авторов, с --apply принять показанное
  node skills.mjs update источник --back   показать возврат к прежней версии, затем update --apply
  node skills.mjs agents [цель]            спросить самих агентов, какие скиллы они видят
  node skills.mjs map [файл.html] [--fast] страница в браузере, с --fast без опроса агентов
  node skills.mjs export <новая папка>     механизм и единственный управляющий скилл

Цель: global, "." (папка, где лежит библиотека) или путь проекта из skills.json. Без цели – все.
Скилл: own/имя, владелец/репозиторий@имя или https://…@имя. Минус перед именем или ссылкой убирает скилл из паков проекта.
Программа меняет только папки скиллов, skills.json и skills.lock.json. Убирает только то, что сама поставила. Ручные правки не трогает.`);

const FLAGS = { status: ['json', 'check'], get: [], add: ['apply'], drop: ['apply'], sync: ['apply'], update: ['apply', 'back'], agents: [], map: ['fast'], export: [] };
const [command, ...rest] = process.argv.slice(2);
const flag = name => rest.includes(`--${name}`);
const apply = flag('apply');
const args = rest.filter(a => !a.startsWith('--'));
try {
  if (config.retiredSources?.length) {
    for (const source of Object.keys(lock.sources)) checkSource(source);
    for (const ref of [...Object.keys(lock.skills), ...Object.keys(config.needs ?? {}), ...Object.values(config.needs ?? {}).flat(),
      ...Object.values(config.packs ?? {}).flatMap(p => p.skills),
      ...(config.global ?? []), ...Object.values(config.projects ?? {}).flat()]) {
      if (ref.includes('@')) parse(ref.replace(/^-/, ''));
    }
  }
  if (!command || ['help', '--help', '-h'].includes(command) || flag('help')) { console.log(HELP()); process.exit(); }
  if (!Object.hasOwn(FLAGS, command)) fail(L(`no command ${command}. List: node skills.mjs help`, `нет команды ${command}. Список: node skills.mjs help`));
  const odd = rest.find(a => a.startsWith('--') && !FLAGS[command].includes(a.slice(2)));
  if (odd) fail(L(`${command} has no option ${odd}`, `у ${command} нет параметра ${odd}`));
  if (command === 'status') status(args[0], { json: flag('json'), check: flag('check') });
  else if (command === 'sync') sync(args[0], apply);
  else if (command === 'add' || command === 'drop') edit(command, args, apply);
  else if (command === 'get') get(args);
  else if (command === 'update') update(args[0], apply, flag('back'));
  else if (command === 'agents') await agents(args[0]);
  else if (command === 'map') await map(args[0], flag('fast'));
  else if (command === 'export') share(args[0]);
} catch (e) { stop(e); }
