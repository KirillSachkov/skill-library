// New versions of someone's skills: shown first, then exactly the shown commit is accepted.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DEVICE_DIR, LIB, lock, readJson } from './config.mjs';
import { fail } from './errors.mjs';
import { hash, writeJson } from './files.mjs';
import { known } from './actions.mjs';
import { inUse } from './journal.mjs';
import { L } from './lang.mjs';
import { parse } from './packs.mjs';
import { open as findings } from './scan.mjs';
import { fetchSource, head, isManual, remember, skillsIn, sourceDir, withNotices } from './sources.mjs';
import { msg } from './texts.mjs';

const FILE = path.join(DEVICE_DIR, 'updates.json');
export const shown = () => {
  const all = readJson(FILE, {})[LIB] ?? {};
  return Object.fromEntries(
    Object.entries(all).filter(([s, u]) => lock.sources[s] === u.from && (u.back || lock.skipped?.[s] !== u.to)),
  );
};
const save = list => writeJson(FILE, { ...readJson(FILE, {}), [LIB]: list });

const skillsOf = source => known().filter(ref => ref.includes('@')).map(parse).filter(s => s.source === source);

// Compares every source with its latest version and remembers what was shown.
export function look(only, back) {
  if (only && !lock.sources[only]) fail(msg.noSource(only, Object.keys(lock.sources).join(', ')));
  if (back && !lock.before[only]) fail(only ? msg.noPrevious(only) : msg.nameSource());
  const list = shown();
  const failed = [];
  for (const [source, from] of Object.entries(lock.sources)) {
    if (only && source !== only) continue;
    delete list[source];
    try {
      const to = back ? lock.before[source] : head(source);
      if (to !== from) list[source] = { from, to, back: Boolean(back), at: new Date().toISOString(), ...compare(source, from, to) };
    } catch (e) {
      failed.push({ source, why: String(e.stderr || e.message).trim().split('\n').at(-1) });
    }
  }
  save(list);
  return { list: shown(), failed };
}

function compare(source, from, to) {
  const skills = [];
  for (const { ref, name } of skillsOf(source)) {
    const before = withNotices(source, from, name);
    let after;
    try {
      after = withNotices(source, to, name);
    } catch {
      skills.push({ ref, name, gone: true });
      continue;
    }
    if (hash(before) === hash(after)) continue;
    skills.push({ ref, name, patch: patch(before, after), findings: findings(ref, after) });
  }
  const had = new Set(skillsIn(fetchSource(source, from)));
  return { skills, added: skillsIn(fetchSource(source, to)).filter(n => !had.has(n)) };
}

// Changed lines only: [{ file, lines: ['-old', '+new', ' same', '@'] }]
function patch(before, after) {
  const cwd = path.dirname(before);
  const out = spawnSync('git', ['diff', '--no-index', '--no-color', '--no-ext-diff', '-U1', before, after], { cwd, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout;
  return out
    .split(/^diff --git .*$/m)
    .slice(1)
    .map(part => {
      const names = [...part.matchAll(/^(?:---|\+\+\+) (?:"?[ab]\/?)?(.*?)"?\t?$/gm)].map(m => m[1]).filter(n => n !== '/dev/null' && n !== 'dev/null').map(n => (process.platform === 'win32' ? n.replace(/\\+/g, '/') : n));
      const file = names.length ? names.at(-1).split(`/${path.basename(before)}/`).pop() : L('binary file', 'двоичный файл');
      const body = part.slice(Math.max(0, part.search(/^@@/m)));
      const lines = /^@@/m.test(part) ? body.split('\n').filter(l => l && !l.startsWith('\\')).map(l => (l.startsWith('@@') ? '@' : l)) : [];
      return { file, lines: lines.slice(1, 200) };
    });
}

// Prepares all versions first and writes after: an error does not leave a half.
export function accept(only) {
  const list = shown();
  const sources = Object.keys(list).filter(s => !only || s === only);
  if (!sources.length) fail(L('Look at the changes first: skl update', 'Сначала посмотри изменения: skl update'));
  const used = inUse();
  const prints = [];
  for (const source of sources)
    for (const skill of skillsOf(source)) {
      try {
        prints.push([skill, hash(withNotices(source, list[source].to, skill.name))]);
      } catch (e) {
        if (used.has(skill.ref)) fail(msg.removedByAuthor(e.message, skill.name));
      }
    }
  for (const source of sources) {
    lock.before[source] = lock.sources[source];
    lock.sources[source] = list[source].to;
    if (lock.skipped) delete lock.skipped[source];
  }
  for (const [skill, value] of prints) {
    const versions = lock.skills[skill.ref] ?? [];
    lock.skills[skill.ref] = [value, ...versions.filter(v => v !== value)];
    if (lock.manual) delete lock.manual[skill.ref];
    if (isManual(skill)) remember(skill, hash(sourceDir(skill)));
  }
  return sources;
}

export function skip(source) {
  const update = shown()[source] ?? fail(L('Look at the changes first: skl update', 'Сначала посмотри изменения: skl update'));
  lock.skipped = { ...lock.skipped, [source]: update.to };
}
export const forgetShown = () => fs.rmSync(FILE, { force: true });
