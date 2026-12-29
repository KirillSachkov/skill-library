// Git of the library itself. In its own repository the program can save and fetch;
// inside another project that project's rules apply, and the program only reports.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { config, isFlat, LIB, lock, rootOf, saveLock } from './config.mjs';
import { fail } from './errors.mjs';
import { bare, digest, inside, writeJson } from './files.mjs';
import { L } from './lang.mjs';
import { ignoring } from './git-rules.mjs';
import { seen, setSeen } from './seen.mjs';
import { contents, current, holdsKeys, isKept, keys, OWN, PACKS, remember, sourceDir, version, without } from './store.mjs';
import { git, outrun } from './sources.mjs';

// What belongs to a library. In its own repository files that are already in Git are saved too;
// a new file outside these parts stays unpublished until its owner adds it.
const PARTS = ['skills.json', 'skills.lock.json', OWN, PACKS, 'RULES.md', 'captions.json', 'README.md', '.gitignore', '.gitattributes'];
// Flat folders inside the library belong to it as well as your skills.
const parts = () => {
  const flat = Object.keys(config.projects).map(rootOf).filter(at => at && isFlat(at) && inside(at, LIB));
  return [...PARTS, ...flat.map(at => path.relative(LIB, at).replaceAll(path.sep, '/'))];
};

const list = args => git(['ls-files', '-z', ...args], LIB).split('\0').filter(Boolean);

// The status of Git: [{ file, text, code }], the first line apart. text: the name for the windows, with the former one of a renamed file.
function changes(where) {
  const [first, ...rest] = git(['status', '--porcelain', '--branch', '-uall', '-z', '--', ...where], LIB).split('\0').filter(Boolean);
  const found = [];
  while (rest.length) {
    const [code, file] = [rest[0].slice(0, 2), rest.shift().slice(3)];
    found.push({ code, file, text: /[RC]/.test(code) ? `${rest.shift()} -> ${file}` : file });
  }
  return { first, found };
}
// The text of a file as Git of the library has it, the one added with "git add" first. undefined: it has none.
const saved = file => {
  const run = spawnSync('git', ['show', `:./${file}`], { cwd: LIB, maxBuffer: 1 << 28 });
  return run.status || run.error ? undefined : run.stdout;
};

// asks: files with keys that Git of the library does not have yet: new ones, and a key written into a file that had none. They are
// not saved until the person says so, and everything else is. What Git holds already has been let in, by a consent or by an earlier
// version of the program: keptKeys() names it. So has what the person has added with "git add", in the text that was added.
// key: of the file with the text it has now; a consent is given to that text. held: Git has an earlier text of it.
// ignore: the line of .gitignore that keeps the file here.
export function state() {
  try {
    const top = git(['rev-parse', '--show-toplevel'], LIB);
    // Not a comparison of paths: Windows writes one folder in two ways (RUNNER~1).
    const own = !git(['rev-parse', '--show-cdup'], LIB);
    const mine = parts();
    const ours = f => mine.some(p => f === p || f.startsWith(`${p}/`));
    const { first, found } = changes(own ? ['.'] : mine);
    const newKey = ({ code, file }) => (code === '??' ? ours(file) && holdsKeys(file) : code[1] === 'M' && holdsKeys(file) && !holdsKeys(file, () => saved(file)));
    const waits = own ? found.filter(newKey) : [];
    const far = word => Number(first.match(new RegExp(`${word} (\\d+)`))?.[1] ?? 0);
    return {
      own,
      project: path.basename(top),
      branch: first.replace(/^## (No commits yet on )?/, '').split('...')[0],
      remote: first.includes('...'),
      ahead: far('ahead'),
      behind: far('behind'),
      dirty: found.filter(c => !waits.includes(c) && (c.code !== '??' || ours(c.file))).map(c => c.text),
      asks: waits.map(({ code, file }) => ({ file, held: code !== '??', key: digest(Buffer.concat([Buffer.from(`${file}\0`), contents(path.join(LIB, file)) ?? Buffer.alloc(0)])), ignore: ignoring(file) })),
    };
  } catch {
    return null;
  }
}

function separate() {
  const now = state();
  if (!now) fail(L('The library is not in Git yet: run git init in its folder', 'Библиотека ещё не в Git: выполни git init в её папке'));
  if (!now.own)
    fail(
      L(
        `The library lives inside ${now.project}. Save and fetch it by that project's rules, for example ask its agent`,
        `Библиотека лежит внутри проекта ${now.project}. Сохраняй и забирай её по правилам этого проекта, например попроси его агента`,
      ),
    );
  return now;
}

// Two computers may have saved different things. Git joins them; the program's own records are joined here by their keys.
// When the same decision or the same lines were changed twice, nothing is written and the files are named.
const RECORDS = 'skills.lock.json';
export function pull() {
  if (separate().dirty.length) fail(L('The library has unsaved changes. Save them first: skl save --apply', 'В библиотеке есть несохранённое. Сначала сохрани: skl save --apply'));
  git(['fetch', '-q'], LIB);
  sparing();
  try {
    git(['merge', '--no-edit', '-q', '@{upstream}'], LIB);
  } catch (e) {
    const open = git(['diff', '--name-only', '--relative', '--diff-filter=U'], LIB).split('\n').filter(Boolean);
    if (open.length !== 1 || open[0] !== RECORDS) {
      if (open.length) git(['merge', '--abort'], LIB);
      fail(open.length ? L(`Both computers changed the same place: ${open.filter(f => f !== RECORDS).join(', ')}. Merge it with Git in ${LIB}: git pull --no-rebase`, `Оба компьютера изменили одно место: ${open.filter(f => f !== RECORDS).join(', ')}. Слей его средствами Git в ${LIB}: git pull --no-rebase`) : String(e.stderr || e.message).trim());
    }
    const [base, ours, theirs] = [1, 2, 3].map(n => JSON.parse(git(['show', `:${n}:./${RECORDS}`], LIB)));
    writeJson(path.join(LIB, RECORDS), joined(base, ours, theirs));
    git(['add', '--', RECORDS], LIB);
    git(['commit', '-q', '--no-edit'], LIB);
  }
  return state();
}
// Git replaces a file that it ignores without a word, and that file is the only one of its kind.
function sparing() {
  const come = git(['diff', '--name-only', '-z', '--relative', '--diff-filter=d', 'HEAD...@{upstream}'], LIB).split('\0').filter(f => f && fs.existsSync(path.join(LIB, f)));
  if (!come.length) return;
  const here = new Set(list(['-o']));
  const same = f => git(['hash-object', '--', f], LIB) === git(['rev-parse', `@{upstream}:./${f}`], LIB);
  const lost = come.filter(f => here.has(f) && !same(f));
  // Outside the library: in it the file would be one more to save.
  const aside = f => {
    const name = path.join(path.dirname(LIB), f.split('/').slice(1).join('-') || f);
    return ['.mine', ...Array.from({ length: 99 }, (_, i) => `.mine${i + 2}`)].map(end => name + end).find(at => !fs.existsSync(at));
  };
  const way = lost.map(f => `  mv "${path.join(LIB, f)}" "${aside(f)}"`).join('\n');
  if (lost.length) fail(L(`Another computer has saved files that stand here too, with another text and outside Git: ${lost.join(', ')}. Yours would be lost. Put it aside, then repeat skl pull:\n${way}`, `Другой компьютер сохранил файлы, которые есть и здесь, с другим текстом и мимо Git: ${lost.join(', ')}. Твой текст пропал бы. Отложи его и повтори skl pull:\n${way}`));
}
function joined(base, ours, theirs) {
  const all = {};
  for (const group of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    const [b, o, t] = [base, ours, theirs].map(x => x[group]);
    if (typeof (o ?? t) !== 'object') {
      all[group] = o ?? t;
      continue;
    }
    all[group] = {};
    for (const key of [...new Set([...Object.keys(o ?? {}), ...Object.keys(t ?? {})])].sort()) {
      const [was, mine, other] = [b?.[key], o?.[key], t?.[key]].map(v => JSON.stringify(v));
      const both = mine && other && mine !== was && other !== was;
      const value = ['versions', 'hidden'].includes(group) && mine && other ? [...new Set([...o[key], ...t[key]])] : group === 'published' && both ? newer(o[key], t[key]) : mine === was ? t?.[key] : o?.[key];
      if (value !== undefined) all[group][key] = value;
    }
  }
  return all;
}

// Both computers have sent the pack: the commit that stands later in the repository is the present one.
// A sending that broke off is remembered while it may still be the last.
export function newer(ours, theirs) {
  const at = record => record?.number ?? 0;
  const later = (a, b) => (at(b) > at(a) ? b : a);
  const { next, ...record } = later(ours, theirs);
  const open = later(ours.next, theirs.next);
  return at(open) > at(record) ? { ...record, next: open } : record;
}

// The questions the person has been shown: --accept answers these and no others.
export const shownKeys = () => seen('save') ?? [];
const show = asks => void ((asks.length || shownKeys().length) && setSeen('save', asks.length ? asks.map(a => a.key) : undefined));
// Files with keys that the repository of the library holds already.
export function keptKeys(asks = state()?.asks ?? []) {
  return list(['-c']).filter(f => holdsKeys(f) && !asks.some(a => a.file === f));
}
export function toSave() {
  const now = separate();
  show(now.asks);
  return { ...now, kept: keptKeys(now.asks) };
}
const JUNK = /(^|\/)(\.DS_Store$|__pycache__\/)/;
const sorted = o => Object.fromEntries(Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
// Files that no commit has: ignored ones and those that wait for a word. Whoever deletes the folder loses them.
export const onlyHere = () => list(['-o', '--', OWN, PACKS]).filter(f => !JUNK.test(f));
// accept: the keys of the files that the person lets in.
export function save(message, accept = []) {
  const now = separate();
  const held = now.asks.filter(a => !accept.includes(a.key));
  show(held);
  if (now.dirty.length || held.length < now.asks.length) {
    notePartial(held);
    const but = held.map(a => `:(exclude,literal)${a.file}`);
    // In an empty repository a path matches nothing, and Git calls that an error.
    if (list(['-c']).length) git(['add', '-u', '--', '.', ...but], LIB);
    git(['add', '--', ...parts().filter(p => fs.existsSync(path.join(LIB, p))), ...but], LIB);
    if (git(['diff', '--cached', '--name-only'], LIB)) git(['commit', '-q', '-m', message], LIB);
  }
  if (now.remote)
    try {
      git(['push', '-q'], LIB);
    } catch (e) {
      if (!outrun(e)) throw e;
      fail(L('Another computer has saved the library meanwhile. What you have is saved here, nothing is sent yet. First fetch the other changes: skl pull. Then repeat: skl save --apply', 'За это время библиотеку сохранил другой компьютер. Твоё сохранено здесь, но ещё не отправлено. Сначала забери его изменения: skl pull. Потом повтори: skl save --apply'), 'behind');
    }
  return state();
}
// Writes lock.partial: what another computer gets of a skill when a part of it stays here. See the store.
// Of the earlier texts only the latest are asked about, those this computer still has: another one may stand in a project.
const LATEST = 10;
function notePartial(held) {
  const away = new Map();
  const add = (file, body) => {
    const [, key, ...rest] = file.split('/');
    if (rest.length) away.set(key, [...(away.get(key) ?? []), { file: rest.join('/'), body }]);
  };
  list(['-o', '-i', '--exclude-standard', '--', OWN]).filter(f => !JUNK.test(f)).forEach(f => add(f));
  held.filter(a => a.file.startsWith(`${OWN}/`)).forEach(a => add(a.file, a.held ? saved(a.file) : undefined));
  const known = new Set(Object.values(lock.versions).flat());
  const next = Object.fromEntries(Object.entries(lock.partial ?? {}).filter(([value]) => known.has(value)));
  for (const key of keys()) {
    const now = current(key);
    delete next[now];
    const files = away.get(key);
    if (!files) continue;
    remember(key, now, sourceDir(key));
    const gone = files.filter(f => f.body === undefined);
    for (const value of lock.versions[key].slice(0, LATEST).filter(v => !next[v] && isKept(v))) {
      const text = without(version(key, value), value === now ? files : gone);
      if (text !== value) next[value] = { text, without: gone.map(f => f.file.normalize('NFC')).sort() };
    }
  }
  // A file that this Git holds by now comes to every computer, so a library that lacks it has lost it by a deletion.
  const inGit = new Set(list(['-c', '--', OWN]).map(f => f.normalize('NFC')));
  for (const [key, values] of Object.entries(lock.versions))
    for (const v of values) if (next[v]?.without.some(f => inGit.has(`${OWN}/${key}/${f}`))) next[v] = { ...next[v], without: next[v].without.filter(f => !inGit.has(`${OWN}/${key}/${f}`)) };
  if (JSON.stringify(sorted(next)) === JSON.stringify(sorted(lock.partial))) return;
  lock.partial = bare(next);
  saveLock();
}
// The program's own records alone, as a commit of their own: what was sent is known only after the library is saved.
export function saveRecords(message) {
  if (state().dirty.includes(RECORDS)) {
    git(['add', '--', RECORDS], LIB);
    git(['commit', '-q', '-m', message, '--', RECORDS], LIB);
  }
  const now = state();
  if (now.remote && now.ahead) git(['push', '-q'], LIB);
}
