#!/usr/bin/env node
// Библиотека скиллов. Нужны только Node.js 20+ и Git.
//
//   node skills.mjs status [цель] [--check]  что стоит и что расходится с skills.json, с --check расхождение – ошибка
//   node skills.mjs status [цель] --json     то же для программ
//   node skills.mjs get <скилл>...           скачать чужие скиллы, чтобы прочитать до установки
//   node skills.mjs add цель <пак|скилл>...  [--apply]  показать, что поставится, с --apply записать в skills.json и поставить
//   node skills.mjs drop цель <пак|скилл>... [--apply]  так же убрать
//   node skills.mjs sync [цель] [--apply]    показать план, с --apply выполнить его
//   node skills.mjs update [источник] [--apply]  что изменилось у авторов, с --apply принять показанное
//   node skills.mjs update источник --back   показать возврат к прежней версии, затем update --apply
//   node skills.mjs agents [цель]            спросить самих агентов, какие скиллы они видят
//   node skills.mjs map [файл.html] [--fast] страница в браузере, с --fast без опроса агентов
//   node skills.mjs export <новая папка>     раздача для другого человека: только то, что названо в share
//
// Цель: global, "." (сам home) или путь проекта из skills.json. Без цели – все.
// Скилл: own/имя, владелец/репозиторий@имя или https://…@имя. Минус перед именем или ссылкой убирает скилл из паков проекта.
// Скрипт меняет только папки скиллов и skills.lock.json. Убирает только то, что сам поставил. Ручные правки не трогает.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ask, title } from './agents.mjs';

const LIB = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const HOME = path.dirname(LIB);
const USER = process.env.SKILLS_USER_DIR || os.homedir();
const LOCK = path.join(LIB, 'skills.lock.json');
const PENDING = path.join(os.tmpdir(), `skills-update-${createHash('sha256').update(LIB).digest('hex').slice(0, 12)}.json`);
const fail = message => { throw new Error(message); };
const readJson = (file, empty) => {
  if (!fs.existsSync(file) && empty) return empty;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fail(`${file}: ${e.message}`); }
};
const config = readJson(path.join(LIB, 'skills.json'));
const lock = { sources: {}, before: {}, skills: {}, placed: {}, ...readJson(LOCK, {}) };
const saveLock = () => {
  const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(LOCK, JSON.stringify({ sources: sorted(lock.sources), before: sorted(lock.before), skills: sorted(lock.skills), placed: sorted(lock.placed) }, null, 2) + '\n');
};

// --- Скиллы и паки

function checkSource(source) {
  const key = value => value.toLowerCase().replace(/^(https|ssh):\/\/(git@)?github\.com\//, '').replace(/\/$/, '').replace(/\.git$/, '');
  if (config.retiredSources?.some(old => key(old) === key(source))) fail(`${source}: источник выведен из использования, укажи репозиторий автора`);
}

function parse(ref) {
  const at = ref.lastIndexOf('@');
  const own = ref.startsWith('own/');
  const name = own ? ref.slice(4) : ref.slice(at + 1);
  const source = own ? null : ref.slice(0, at);
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) fail(`Непонятный скилл: ${ref}`);
  if (!own && !/^([\w.-]+\/[\w.-]+|(https|ssh|file):\/\/\S+)$/.test(source)) fail(`Непонятный источник: ${ref}`);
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
    else for (const ref of (config.packs?.[item] ?? fail(`Нет пака ${item}`)).skills) add(ref, item);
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

function targets(only) {
  const all = [{ id: 'global', root: USER, items: config.global ?? [] },
    ...Object.entries(config.projects ?? {}).map(([id, items]) => ({ id, root: path.resolve(HOME, id), items }))];
  const chosen = only ? all.filter(t => t.id === only || path.basename(t.root) === only) : all;
  if (!chosen.length) fail(`В skills.json нет цели ${only}. Есть: ${all.map(t => t.id).join(', ')}`);
  const everywhere = expand(config.global ?? []).skills;
  return chosen.map(t => {
    const { skills: want, rivals, needed, idle } = expand(t.items);
    if (t.id !== 'global') for (const s of everywhere.values()) {
      // Глобальный скилл в проекте не повторяем, а другой с тем же именем агент увидел бы вторым.
      want.delete(s.ref);
      const other = [...want.values()].find(w => w.name === s.name);
      if (other) { rivals.set(s.name, [{ ...s, packs: new Set(['глобально']) }, other]); want.delete(other.ref); }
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

const inside = (p, dir) => { const rel = path.relative(real(dir) ?? dir, p); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
// Git без поддержки ссылок кладёт вместо ссылки маленький файл с адресом.
const brokenLink = p => {
  const s = stat(p);
  if (!s || s.isSymbolicLink()) return Boolean(s) && !real(p);
  return s.isFile() && s.size < 1024 && new RegExp(`^[^\\n]*/${path.basename(p).replaceAll('.', '\\.')}\\s*$`).test(fs.readFileSync(p, 'utf8'));
};
const skillAt = p => fs.existsSync(path.join(p, 'SKILL.md'));

// Что можно убрать без потерь: ссылку или копию версии, которая есть в библиотеке или у автора.
function removable(p, name) {
  const s = stat(p);
  if (!s || brokenLink(p)) return true;
  if (!s.isSymbolicLink() && (!s.isDirectory() || inside(real(p), LIB) || stat(path.join(p, '.git')))) return false;
  const known = Object.entries(lock.skills).flatMap(([ref, list]) => (parse(ref).name === name ? list : []));
  return real(p) === real(ownDir(name)) || known.includes(hash(real(p)));
}

function remove(p, name) {
  if (!removable(p, name)) fail(`${p}: здесь есть то, чего нет в библиотеке, не удаляю`);
  if (stat(p)?.isSymbolicLink()) fs.unlinkSync(p);
  else fs.rmSync(p, { recursive: true, force: true });
}

// Копия готовится рядом и встаёт на место целиком.
function copy(from, to, name) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const next = path.join(path.dirname(to), `.${path.basename(to)}.new`);
  fs.rmSync(next, { recursive: true, force: true });
  fs.cpSync(from, next, { recursive: true, verbatimSymlinks: true });
  remove(to, name);
  fs.renameSync(next, to);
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
const head = source => git(['ls-remote', url(source), 'HEAD']).split(/\s/)[0] || fail(`${source}: не нашёл последнюю версию`);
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
  const found = files(repo).filter(f => f.endsWith('/SKILL.md') && path.posix.basename(path.posix.dirname(f)) === name);
  const single = path.join(repo, 'SKILL.md');
  if (!found.length && fs.existsSync(single) && new RegExp(`^name:\\s*["']?${name.replaceAll('.', '\\.')}["']?\\s*$`, 'm').test(fs.readFileSync(single, 'utf8'))) return repo;
  if (found.length !== 1) fail(found.length ? `Скилл ${name} найден в нескольких папках: ${found.join(', ')}` : `Скилла ${name} нет в репозитории`);
  return path.join(repo, path.dirname(found[0]));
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
    for (const e of fs.readdirSync(repo, { withFileTypes: true })) {
      if (e.isFile() && /^(licen[sc]e|notice|copying)/i.test(e.name) && !fs.existsSync(path.join(out, e.name))) fs.copyFileSync(path.join(repo, e.name), path.join(out, e.name));
    }
    prepared.set(key, out);
  }
  return prepared.get(key);
}

const sourceDir = s => {
  if (s.own) return fs.existsSync(path.join(ownDir(s.name), 'SKILL.md')) ? ownDir(s.name) : fail(`Нет папки own/${s.name}`);
  return withNotices(s.source, lock.sources[s.source] ?? fail(`${s.ref}: сначала прочитай его: node skills.mjs get ${s.ref}`), s.name);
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

const edited = 'сравни с оригиналом (own/ или get), нужное перенеси туда, затем удали копию и повтори sync';

function inspect(target) {
  const main = path.join(target.root, '.agents', 'skills');
  const claude = path.join(target.root, '.claude', 'skills');
  const useClaude = (config.agents ?? ['claude-code']).includes('claude-code');
  const rows = [];
  const byName = new Map([...target.want.values()].map(s => [s.name, s]));
  const placed = lock.placed[target.id] ?? [];
  const global = new Map([...target.everywhere.values()].map(s => [s.name, s]));
  const intoLibrary = [main, claude].some(d => real(d) && inside(real(d), LIB));
  for (const name of new Set([...byName.keys(), ...target.rivals.keys(), ...names(main), ...names(claude)])) {
    const s = byName.get(name);
    const at = path.join(main, name);
    const atClaude = path.join(claude, name);
    // Свой скилл в home и глобально – ссылка на оригинал, в проекте – копия.
    const row = { name, skill: s, at, atClaude, state: '', do: null, link: Boolean(s?.own && (target.id === 'global' || target.root === HOME)) };
    rows.push(row);
    try { judge(row); } catch (e) {
      if (/сначала прочитай/.test(e.message)) throw e;
      Object.assign(row, { state: `не прочитался: ${e.message}`, do: null, stop: Boolean(s), warn: true });
    }
  }
  function judge(row) {
    const { name, skill: s, at, atClaude } = row;
    const there = [at, atClaude].filter(p => stat(p));
    const rivals = target.rivals.get(name);
    if (rivals) {
      const from = x => `${x.ref} (${[...x.packs].join(', ') || 'строка проекта'})`;
      row.state = `конфликт имён: ${rivals.map(from).join(' и ')}`;
      row.advice = `оставь один, добавь в строку проекта лишний с минусом: ${rivals.filter(x => !x.packs.has('глобально')).map(x => `"-${x.ref}"`).join(' или ')}`;
      row.stop = true;
      return;
    }
    if (s && !s.own && lock.sources[s.source] && there.some(p => skillAt(p) && !removable(p, name))) knowPlain(s);
    const safe = there.every(p => removable(p, name) || real(p) === real(at) && p !== at && removable(at, name));
    if (intoLibrary && s) { row.state = 'папка скиллов целиком ведёт в библиотеку'; row.stop = true; return; }
    if (!s) {
      const twin = target.id !== 'global' && global.has(name);
      const known = there.length && safe && !there.every(brokenLink);
      const hidden = target.id !== 'global' && useClaude && !real(atClaude);
      row.state = twin ? 'дубль глобального' : target.id === 'global' ? 'не из библиотеки' : hidden ? 'только здесь, не виден Claude Code' : 'только здесь';
      if (twin) {
        // Копию проекта убираем, только когда глобальный скилл действительно стоит у всех агентов.
        const s = global.get(name), at = path.join(USER, '.agents', 'skills', name);
        const everywhere = [at, ...(useClaude ? [path.join(USER, '.claude', 'skills', name)] : [])];
        if (everywhere.some(p => !skillAt(p) || hash(real(p)) !== current(s))) { row.state = 'глобальный ещё не установлен'; row.warn = true; return; }
        if (!there.every(p => skillAt(p) && hash(real(p)) === current(s))) { row.state = 'дубль глобального, содержание другое'; row.warn = true; }
      } else if (!placed.includes(name) && authored(target.root, name)) row.state = 'оригинал библиотеки';
      else if (known && !placed.includes(name)) { row.state = 'из библиотеки, но не в списке'; row.warn = true; }
      if (!intoLibrary && (placed.includes(name) || target.id === 'global' && there.some(p => stat(p).isSymbolicLink() && real(p) === real(ownDir(name))))) {
        if (!twin) row.state = 'убран из списка';
        row.warn = false;
        if (safe) row.do = 'remove';
        else { row.state += ', изменён вручную'; row.stop = true; row.advice = edited; }
      }
      return;
    }
    if (!there.length) { row.state = 'не установлен'; row.do = 'install'; return; }
    if (!safe) { row.state = removable(at, name) ? 'у Claude Code другая версия' : 'изменён вручную'; row.stop = true;
      // Та же версия, что нужна сейчас, но поставлена не скриптом.
      if (there.every(p => !brokenLink(p) && stat(real(p)).isDirectory() && !inside(real(p), LIB) && hash(real(p)) === current(s))) { row.state = 'ок'; row.stop = false; } else {
        const foreign = !placed.includes(name) && target.id !== 'global' && row.state === 'изменён вручную';
        if (foreign) row.state = 'у проекта свой скилл с таким именем';
        row.advice = foreign ? `оставить свой: добавь в строку проекта "-<имя>"; взять общий: сравни, нужное сохрани, убери папку проекта и повтори sync` : edited;
        return;
      } }
    const good = p => real(p) && !brokenLink(p) && (row.link ? real(p) === real(ownDir(name)) : real(p) !== real(ownDir(name)) && hash(real(p)) === current(s));
    if (there.some(p => brokenLink(p))) row.state = 'ссылка никуда не ведёт';
    else if (there.some(p => !good(p))) row.state = there.some(p => hash(real(p)) !== current(s)) ? 'старая версия' : 'подключён иначе';
    else if (!stat(at) || useClaude && real(atClaude) !== real(at)) row.state = 'виден не всем агентам';
    else row.state = 'ок';
    if (row.state !== 'ок') row.do = 'install';
  }
  for (const [name, by] of target.needed) {
    if (!skillAt(path.join(main, name)) && !global.has(name)) rows.push({ name, state: `убран из паков, но нужен для ${by}`, do: null, warn: true, advice: `верни ${name} или убери ${by}` });
  }
  for (const key of target.idle) rows.push({ name: key, state: 'минус ничего не убирает', do: null, warn: true, advice: `удали "-${key}" из строки проекта` });
  return rows.sort((a, b) => (a.name < b.name ? -1 : 1)).map(r => ({ ...r, useClaude }));
}

function install(row) {
  const from = sourceDir(row.skill);
  const value = hash(from);
  remember(row.skill.ref, value);
  if (row.link) { if (real(row.at) !== real(from)) { remove(row.at, row.name); link(from, row.at); } }
  else if (!stat(row.at)?.isDirectory() || hash(row.at) !== value) copy(from, row.at, row.name);
  if (row.useClaude && real(row.atClaude) !== real(row.at)) { remove(row.atClaude, row.name); link(row.at, row.atClaude); }
}

// Что в папках скиллов ещё не закоммичено и в какой ветке проект: sync пишет в чужой репозиторий.
function gitNote(t) {
  if (t.id === 'global' || !fs.existsSync(path.join(t.root, '.git'))) return null;
  try {
    const dirty = git(['status', '--porcelain', '--', ...['.agents/skills', '.claude/skills'].filter(d => stat(path.join(t.root, d)))], t.root).split('\n').filter(Boolean).length;
    const branch = git(['branch', '--show-current'], t.root) || 'без ветки';
    return [dirty && 'в папке скиллов есть незакоммиченное', !['main', 'master'].includes(branch) && `ветка ${branch}`].filter(Boolean).join(', ') || null;
  } catch { return null; }
}
// Один совет на все скиллы, которым он подходит.
function advise(rows) {
  for (const advice of new Set(rows.map(r => r.advice).filter(Boolean))) {
    const same = rows.filter(r => r.advice === advice).map(r => r.name);
    console.log(`  → ${same.join(', ')}: ${advice.replaceAll('<имя>', same.length === 1 ? same[0] : '<имя>')}`);
  }
}

// Чужой порядок: проект показываем, но не сверяем и не меняем.
const untouched = t => (config.untouched ?? []).includes(t.id);
const label = t => (t.id === 'global' ? 'Глобально' : t.id === '.' ? 'home' : path.basename(t.root));

function table(rows) {
  const width = rows[0].map((_, i) => Math.max(...rows.map(r => r[i].length)));
  for (const r of rows) console.log('  ' + r.map((c, i) => c.padEnd(width[i])).join('  ').trimEnd());
}

// --- Команды

function report(only) {
  return {
    agents: config.agents ?? ['claude-code'],
    packs: config.packs ?? {},
    needs: config.needs ?? {},
    sources: lock.sources,
    targets: targets(only).map(t => {
      const exists = fs.existsSync(t.root);
      return { id: t.id, label: label(t), root: t.root, exists, items: t.items, untouched: untouched(t), skills: exists ? inspect(t).map(r => ({ advice: r.advice ?? null,
        name: r.name, ref: r.skill?.ref ?? null, packs: [...(r.skill?.packs ?? [])], state: r.state, todo: r.do, stop: Boolean(r.stop), warn: Boolean(r.warn),
        path: r.at ? (skillAt(r.at) ? r.at : r.atClaude) : null, seen: { agents: Boolean(r.at) && skillAt(r.at), claude: Boolean(r.at) && skillAt(r.atClaude) },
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
    console.log(`\n${label(t)}  ${t.items.join(', ') || 'пусто'}`);
    if (!fs.existsSync(t.root)) { console.log('  проекта нет на этом компьютере'); absent.push(label(t)); continue; }
    const rows = inspect(t);
    if (rows.length) table(rows.map(r => [r.name, r.skill?.ref.replace(/@.*/, '') ?? '–', r.state]));
    if (!untouched(t)) advise(rows);
    const note = !untouched(t) && gitNote(t);
    if (note) console.log(`  Git: ${note}`);
    if (!untouched(t) && rows.some(r => r.do || r.stop || r.warn)) clean = false;
  }
  console.log(clean ? `\nВсё совпадает со skills.json.${absent.length ? ` Не проверено, нет на этом компьютере: ${absent.join(', ')}.` : ''}` : '\nЕсть расхождения. План: node skills.mjs sync');
  if (check && !clean) process.exitCode = 1;
}

// Меняет строку цели в памяти, показывает план и только с --apply записывает skills.json.
function edit(command, [only, ...items], apply) {
  if (!only || !items.length) fail(`Назови цель и скиллы: node skills.mjs ${command} проект пак-или-скилл`);
  let id = only === 'global' ? only : Object.keys(config.projects ??= {}).find(p => p === only || path.basename(path.resolve(HOME, p)) === only);
  if (!id) {
    const root = path.resolve(only);
    if (command !== 'add' || !fs.existsSync(path.join(root, '.git'))) fail(`В skills.json нет цели ${only}. Новый проект назови путём к его репозиторию`);
    id = path.relative(HOME, root).replaceAll(path.sep, '/') || '.';
    config.projects[id] ??= [];
  }
  if (config.untouched?.includes(id)) fail(`${only}: набор этого проекта не меняем`);
  let row = id === 'global' ? (config.global ??= []) : config.projects[id];
  const before = [...row];
  const same = (a, item) => a === item || /[/@]/.test(a) && !a.startsWith('-') && parse(a).name === item;
  for (const item of items) {
    if (command === 'add') {
      const plain = item.replace(/^-/, '');
      const ref = item.startsWith('-') || item in (config.packs ?? {}) || /[/@]/.test(item) ? item : fail(`Нет пака ${item}. Скилл называй полностью: own/${item} или владелец/репозиторий@${item}`);
      row = row.filter(a => a !== (item.startsWith('-') ? plain : `-${item}`) && !(!item.startsWith('-') && /[/@]/.test(item) && a === `-${parse(item).name}`));
      if (!row.includes(ref)) row.push(ref);
    } else {
      const left = row.filter(a => !same(a, item));
      const name = /[/@]/.test(item) ? parse(item).name : item;
      const still = [...expand(left).skills.values()].find(s => s.name === name);
      // Скилл приходит из пака: пак оставляем, скилл исключаем.
      if (left.length === row.length && !still) fail(`${only}: ${item} здесь не из библиотеки`);
      row = still ? [...left, `-${name}`] : left;
    }
  }
  if (id === 'global') config.global = row; else config.projects[id] = row;
  expand(row);
  console.log(`${id}: ${JSON.stringify(before)} → ${JSON.stringify(row)}`);
  const goal = id === 'global' ? undefined : id; // глобальный набор меняет и проекты
  const list = targets(goal).flatMap(t => [...t.want.values(), ...[...t.rivals.values()].flat()]);
  for (const source of new Set(list.map(s => s.source).filter(Boolean))) if (!lock.sources[source]) fail(`${source}: сначала прочитай скилл: node skills.mjs get ${list.find(s => s.source === source).ref}`);
  if (apply) fs.writeFileSync(path.join(LIB, 'skills.json'), JSON.stringify(config, null, 2) + '\n');
  sync(goal, apply);
}

function sync(only, apply) {
  const verbs = { install: 'поставить', remove: 'убрать' };
  let planned = 0, stopped = 0;
  for (const t of targets(only)) {
    if (untouched(t)) continue;
    if (!fs.existsSync(t.root)) { console.log(`\n${label(t)}: проекта нет на этом компьютере, пропускаю`); continue; }
    const rows = inspect(t);
    const todo = rows.filter(r => r.do), stop = rows.filter(r => r.stop), warn = rows.filter(r => r.warn && !r.do && !r.stop);
    planned += todo.length; stopped += stop.length;
    // То, что уже стоит и совпадает, тоже принимаем под управление.
    const matched = rows.filter(r => r.skill && r.state === 'ок' && !lock.placed[t.id]?.includes(r.name));
    if (apply && matched.length) {
      for (const r of matched) remember(r.skill.ref, current(r.skill));
      lock.placed[t.id] = [...(lock.placed[t.id] ?? []), ...matched.map(r => r.name)].sort();
      saveLock();
    }
    if (!todo.length && !stop.length && !warn.length) continue;
    console.log(`\n${label(t)}`);
    table([...todo.map(r => [verbs[r.do], r.name, r.state]), ...stop.map(r => ['не трогаю', r.name, r.state]), ...warn.map(r => ['внимание', r.name, r.state])]);
    advise([...stop, ...warn]);
    const note = todo.length && gitNote(t);
    if (note) console.log(`  Git до установки: ${note}`);
    // До первой записи проверяем, что все источники на месте.
    todo.filter(r => r.do === 'install').forEach(r => sourceDir(r.skill));
    if (!apply) continue;
    for (const r of todo) {
      const placed = new Set(lock.placed[t.id] ?? []);
      if (r.do === 'install') { install(r); placed.add(r.name); }
      else { for (const p of [r.atClaude, r.at]) remove(p, r.name); placed.delete(r.name); }
      lock.placed[t.id] = [...placed].sort();
      saveLock();
    }
  }
  if (!planned) console.log('\nМенять нечего.');
  else console.log(apply ? `\nГотово: ${planned}. Проверь в новом чате.` : '\nЭто план. Выполнить: та же команда с --apply');
  if (stopped) { console.log(`Требуют решения: ${stopped}.`); process.exitCode = 1; }
}

function get(refs) {
  if (!refs.length) fail('Назови скиллы: node skills.mjs get владелец/репозиторий@имя');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-read-'));
  const { skills, rivals } = expand(refs);
  if (rivals.size) fail(`Один скилл за раз: одинаковое имя ${[...rivals.keys()].join(', ')}`);
  for (const ref of skills.values()) {
    if (ref.own) continue;
    lock.sources[ref.source] ??= head(ref.source);
    fs.cpSync(withNotices(ref.source, lock.sources[ref.source], ref.name), path.join(out, ref.name), { recursive: true });
    console.log(`${ref.name}  ${ref.source}  ${lock.sources[ref.source].slice(0, 8)}`);
  }
  saveLock();
  console.log(`\nПрочитай до установки: ${out}`);
}

function update(only, apply, back) {
  if (only && !lock.sources[only]) fail(`Нет источника ${only}. Есть: ${Object.keys(lock.sources).join(', ')}`);
  if (apply) {
    const seen = readJson(PENDING, {});
    const pending = Object.fromEntries(Object.entries(seen).filter(([source]) => Object.hasOwn(lock.sources, source) && (!only || source === only)));
    if (!Object.keys(pending).length) fail('Сначала посмотри изменения: node skills.mjs update');
    const used = new Set([config.global ?? [], ...Object.values(config.projects ?? {})].flatMap(items => { const { skills, rivals } = expand(items); return [...skills.keys(), ...[...rivals.values()].flat().map(x => x.ref)]; }));
    const next = new Map();
    for (const ref of Object.keys(lock.skills)) {
      const s = parse(ref);
      if (pending[s.source]) try { next.set(ref, hash(withNotices(s.source, pending[s.source], s.name))); } catch (e) {
        if (used.has(ref)) fail(`${e.message}. Автор убрал или переименовал ${s.name}: сначала убери его из skills.json. Версии не приняты`);
      }
    }
    for (const source of Object.keys(pending)) lock.before[source] = lock.sources[source];
    Object.assign(lock.sources, pending);
    for (const [ref, value] of next) remember(ref, value);
    saveLock();
    fs.rmSync(PENDING);
    console.log('Версии приняты. Разложить по проектам: node skills.mjs sync');
    return;
  }
  if (back && !lock.before[only]) fail(only ? `${only}: прежняя версия не записана` : 'Назови источник: node skills.mjs update источник --back');
  const pending = {};
  for (const [source, commit] of Object.entries(lock.sources)) {
    if (only && source !== only) continue;
    const next = back ? lock.before[source] : head(source);
    if (next === commit) { console.log(`${source}: новых версий нет`); continue; }
    pending[source] = next;
    console.log(`\n${source}: ${commit.slice(0, 8)} → ${next.slice(0, 8)}`);
    if (!source.includes('://')) console.log(`  https://github.com/${source}/compare/${commit}...${next}`);
    for (const ref of Object.keys(lock.skills)) {
      const s = parse(ref);
      if (s.source !== source) continue;
      let to;
      try { to = withNotices(source, next, s.name); } catch { console.log(`  ${s.name}: автор убрал или переименовал`); continue; }
      const from = withNotices(source, commit, s.name);
      if (hash(from) === hash(to)) continue;
      const both = [...new Set([...files(from), ...files(to)])];
      const text = (d, f) => (fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f), 'utf8') : null);
      console.log(`  ${s.name}: ${both.filter(f => text(from, f) !== text(to, f)).join(', ')}`);
    }
  }
  if (Object.keys(pending).length) {
    fs.writeFileSync(PENDING, JSON.stringify(pending));
    console.log('\nПринять эти версии: node skills.mjs update --apply');
  }
}

// --- Что видят агенты

async function look(only) {
  const all = report().targets.filter(t => t.exists);
  const global = all.find(t => t.id === 'global');
  const chosen = new Set(targets(only).map(t => t.id));
  const placed = t => t.skills.filter(s => s.path && fs.existsSync(path.join(s.path, 'SKILL.md')))
    .map(s => { const { manual } = details(s.path); return { name: s.name, manual: manual.claude || manual.codex }; });
  // Глобальные проверяем в пустой папке, чтобы не примешались скиллы проекта.
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-empty-'));
  temporary.push(empty);
  const places = all.filter(t => chosen.has(t.id)).map(t => ({
    id: t.id, label: t.label, untouched: t.untouched, root: t === global ? empty : t.root,
    skills: [...new Map([...placed(global), ...placed(t)].map(s => [s.name, s])).values()],
  }));
  return { places, rows: await ask(config.agents ?? ['claude-code'], places) };
}

async function agents(only) {
  const { places, rows } = await look(only);
  let bad = false;
  const skipped = new Set();
  for (const place of places) {
    console.log(`\n${place.label}  должно быть видно: ${place.skills.length}`);
    table(rows.filter(r => r.place === place.id).map(r => {
      if (r.absent) { skipped.add(title(r.agent)); return [title(r.agent), 'нет на этом компьютере']; }
      if (!place.untouched && (r.error || r.missing.length || r.twice.length)) bad = true;
      return [title(r.agent), r.error ? `не проверен: ${r.error}` : [`видит ${r.seen}`, r.manual.length && `только по имени ${r.manual.length}`,
        r.missing.length && `НЕ ВИДИТ: ${r.missing.join(', ')}`, r.twice.length && `видит дважды: ${r.twice.join(', ')}`].filter(Boolean).join('; ')];
    }));
  }
  console.log(bad ? '\nЕсть расхождения.' : `\nАгенты видят всё, что стоит.${skipped.size ? ` Не проверены, нет на этом компьютере: ${[...skipped].join(', ')}.` : ''}`);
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
  console.log(`Карта: ${out}`);
  const known = new Set(Object.values(captions.topics).flatMap(Object.keys));
  const bare = [...new Set([...data.targets, ...data.shown].flatMap(t => t.skills.map(s => s.name)))].filter(n => !known.has(n));
  if (bare.length) console.log(`Без короткой подписи в captions.json: ${bare.join(', ')}`);
  if (file) return;
  const [cmd, args] = process.platform === 'darwin' ? ['open', [out]] : process.platform === 'win32' ? ['explorer', [out]] : ['xdg-open', [out]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => console.log('Открой этот файл в браузере.')).unref();
}

// --- Раздача

// Собирает библиотеку для другого человека. Личное не вычищается, а не попадает: берём только названное в share.
function share(to) {
  if (!config.share) fail('В skills.json нет share: назови там паки и скиллы для раздачи');
  const out = path.resolve(to ?? fail('Назови новую папку: node skills.mjs export папка'));
  if (fs.existsSync(out) && (!fs.statSync(out).isDirectory() || fs.readdirSync(out).length)) fail(`${out}: папка не пустая, назови новую`);
  if (inside(out, LIB)) fail('Раздачу собирай вне папки библиотеки');
  const packs = {};
  for (const [name, items] of Object.entries(config.share)) {
    const cut = items.filter(i => i.startsWith('-')).map(i => i.slice(1));
    const refs = items.filter(i => !i.startsWith('-')).flatMap(i => (/[/@]/.test(i) ? [i] : (config.packs?.[i] ?? fail(`Нет пака ${i}`)).skills));
    const { title, when } = config.packs?.[name] ?? {};
    packs[name] = { title: title ?? name, when: when ?? '', skills: [...new Set(refs)].filter(ref => !cut.includes(ref) && !cut.includes(parse(ref).name)) };
  }
  const shared = new Set(Object.values(packs).flatMap(p => p.skills));
  const needs = Object.fromEntries(Object.entries(config.needs ?? {}).filter(([ref]) => shared.has(ref)));
  for (const [ref, list] of Object.entries(needs)) for (const need of list) if (!shared.has(need)) fail(`${ref} вызывает ${need}, а его нет в share`);
  const skills = [...shared].map(parse);
  const captions = readJson(path.join(LIB, 'captions.json'), { topics: {} });
  const topics = Object.fromEntries(Object.entries(captions.topics)
    .map(([topic, list]) => [topic, Object.fromEntries(Object.entries(list).filter(([name]) => skills.some(s => s.name === name)))])
    .filter(([, list]) => Object.keys(list).length));

  const temp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'skills-export-')), 'out');
  temporary.push(path.dirname(temp));
  const lib = path.join(temp, 'skills');
  fs.mkdirSync(path.join(lib, 'icons'), { recursive: true });
  const json = (name, data) => fs.writeFileSync(path.join(lib, name), JSON.stringify(data, null, 2) + '\n');
  fs.copyFileSync(path.join(LIB, 'INSTALL.md'), path.join(temp, 'INSTALL.md'));
  for (const f of ['skills.mjs', 'agents.mjs', 'map.html', 'README.md']) fs.copyFileSync(path.join(LIB, f), path.join(lib, f));
  // Лицевая страница и лицензия раздачи.
  if (fs.existsSync(path.join(LIB, 'share'))) fs.cpSync(path.join(LIB, 'share'), temp, { recursive: true });
  for (const agent of config.agents ?? []) if (fs.existsSync(path.join(LIB, 'icons', `${agent}.svg`))) fs.copyFileSync(path.join(LIB, 'icons', `${agent}.svg`), path.join(lib, 'icons', `${agent}.svg`));
  for (const s of skills) if (s.own) fs.cpSync(sourceDir(s), path.join(lib, 'own', s.name), { recursive: true, dereference: true });
  json('skills.json', { agents: config.agents, packs, needs, global: [], projects: { '.': [] } });
  // Только версии опубликованных источников. История и установки остаются у владельца.
  const sources = Object.fromEntries(skills.filter(s => !s.own && lock.sources[s.source])
    .map(s => [s.source, lock.sources[s.source]]));
  if (Object.keys(sources).length) json('skills.lock.json', { sources, before: {}, skills: {}, placed: {} });
  json('captions.json', { projects: {}, topics });

  // Второй заслон: имена своих проектов и домашняя папка в общих файлах.
  const secret = [USER, os.homedir(), ...Object.keys(config.projects ?? {}).map(id => path.basename(path.resolve(HOME, id))).filter(n => n !== path.basename(HOME)), ...Object.keys(config.shown ?? {}), ...Object.keys(config.closed ?? {})];
  const leaks = files(temp).flatMap(f => { const text = fs.readFileSync(path.join(temp, f), 'utf8'); return secret.filter(w => new RegExp(`(?<![\\w-])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(text)).map(w => `${f}: ${w}`); });
  if (leaks.length) fail(`в раздачу попало личное, ничего не записано:\n  ${[...new Set(leaks)].join('\n  ')}`);

  fs.cpSync(temp, out, { recursive: true });
  for (const [name, p] of Object.entries(packs)) console.log(`${name}: ${p.skills.map(ref => parse(ref).name).join(', ')}`);
  console.log(`\nРаздача: ${out}\nНачало для агента: INSTALL.md`);
}

const [command, ...rest] = process.argv.slice(2);
const flag = name => rest.includes(`--${name}`);
const apply = flag('apply');
const args = rest.filter(a => !a.startsWith('--'));
try {
  if (config.retiredSources?.length) {
    for (const source of Object.keys(lock.sources)) checkSource(source);
    for (const ref of [...Object.keys(lock.skills), ...Object.keys(config.needs ?? {}), ...Object.values(config.needs ?? {}).flat(),
      ...Object.values(config.packs ?? {}).flatMap(p => p.skills), ...Object.values(config.share ?? {}).flat(),
      ...(config.global ?? []), ...Object.values(config.projects ?? {}).flat()]) {
      if (ref.includes('@')) parse(ref.replace(/^-/, ''));
    }
  }
  if (command === 'status') status(args[0], { json: flag('json'), check: flag('check') });
  else if (command === 'sync') sync(args[0], apply);
  else if (command === 'add' || command === 'drop') edit(command, args, apply);
  else if (command === 'get') get(args);
  else if (command === 'update') update(args[0], apply, flag('back'));
  else if (command === 'agents') await agents(args[0]);
  else if (command === 'map') await map(args[0], flag('fast'));
  else if (command === 'export') share(args[0]);
  else console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 18).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
} catch (e) {
  console.error(`Не получилось: ${String(e.stderr || e.message).trim()}`);
  process.exitCode = 2;
}
