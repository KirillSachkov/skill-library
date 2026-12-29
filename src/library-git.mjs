// Git of the library itself. In its own repository the program can save and fetch;
// inside another project that project's rules apply, and the program only reports.
import fs from 'node:fs';
import path from 'node:path';
import { config, isFlat, LIB, rootOf } from './config.mjs';
import { fail } from './errors.mjs';
import { digest, inside, writeJson } from './files.mjs';
import { L } from './lang.mjs';
import { seen, setSeen } from './seen.mjs';
import { holdsKeys, OWN, PACKS } from './store.mjs';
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
// A name as Git writes it in the status: in quotes when it is not a plain one.
const unquoted = name => (name.startsWith('"') ? name.slice(1, -1).replace(/\\(["\\])/g, '$1') : name);
// The line of .gitignore that keeps one file on this computer.
export const ignoring = file => `/${file.replace(/[*?[\\]| $/g, '\\$&')}`;

// asks: new files with keys. They are not saved until the person says so, and everything else is.
// What Git of the library holds already has been let in, by a consent or by an earlier version of the program: toSave() names it.
// key: of the file with the text it has now; a consent is given to that text. ignore: the line of .gitignore that keeps the file here.
export function state() {
  try {
    const top = git(['rev-parse', '--show-toplevel'], LIB);
    // Not a comparison of paths: Windows writes one folder in two ways (RUNNER~1).
    const own = !git(['rev-parse', '--show-cdup'], LIB);
    const mine = parts();
    const ours = f => mine.some(p => f === p || f.startsWith(`${p}/`));
    const [first, ...dirty] = git(['-c', 'core.quotePath=false', 'status', '--porcelain', '--branch', '-uall', '--', ...(own ? ['.'] : mine)], LIB).split('\n').filter(Boolean);
    const asks = own ? list(['-o', '--exclude-standard', '--', '.']).filter(f => ours(f) && holdsKeys(f)).map(file => ({ file, key: digest(Buffer.concat([Buffer.from(`${file}\0`), fs.readFileSync(path.join(LIB, file))])), ignore: ignoring(file) })) : [];
    const far = word => Number(first.match(new RegExp(`${word} (\\d+)`))?.[1] ?? 0);
    return {
      own,
      project: path.basename(top),
      branch: first.replace(/^## (No commits yet on )?/, '').split('...')[0],
      remote: first.includes('...'),
      ahead: far('ahead'),
      behind: far('behind'),
      dirty: dirty.filter(l => !l.startsWith('??') || (ours(unquoted(l.slice(3))) && !asks.some(a => a.file === unquoted(l.slice(3))))).map(l => l.slice(3)),
      asks,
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
// kept: files with keys that the repository already holds.
export function toSave() {
  const now = separate();
  show(now.asks);
  return { ...now, kept: list(['-c']).filter(holdsKeys) };
}
// Files that no commit has: ignored ones and those that wait for a word. Whoever deletes the folder loses them.
export const onlyHere = () => list(['-o', '--', OWN, PACKS]).filter(f => !/(^|\/)(\.DS_Store$|__pycache__\/)/.test(f));
// accept: the keys of the files that the person lets in.
export function save(message, accept = []) {
  const now = separate();
  const held = now.asks.filter(a => !accept.includes(a.key));
  show(held);
  if (now.dirty.length || held.length < now.asks.length) {
    git(['add', '-u'], LIB);
    git(['add', '--', ...parts().filter(p => fs.existsSync(path.join(LIB, p))), ...held.map(a => `:(exclude,literal)${a.file}`)], LIB);
    git(['commit', '-q', '-m', message], LIB);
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
// The program's own records alone, as a commit of their own: what was sent is known only after the library is saved.
export function saveRecords(message) {
  if (state().dirty.includes(RECORDS)) {
    git(['add', '--', RECORDS], LIB);
    git(['commit', '-q', '-m', message, '--', RECORDS], LIB);
  }
  const now = state();
  if (now.remote && now.ahead) git(['push', '-q'], LIB);
}
