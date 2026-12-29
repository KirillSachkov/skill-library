// News of the text a skill came from: a new version by its author, or a changed common skill for a version of it.
// Shown first, then exactly what was shown is taken. The person's own edits stay: both texts are merged.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DEVICE_DIR, LIB, lock, readJson } from './config.mjs';
import { fail } from './errors.mjs';
import { hash, writeJson } from './files.mjs';
import { follow, news } from './foreign.mjs';
import { L } from './lang.mjs';
import { recordedAddress } from './packs.mjs';
import { isCalled } from './safe.mjs';
import { open as findings } from './scan.mjs';
import { fetchSource, head, reason, skillsIn, withNotices } from './sources.mjs';
import { current, draft, has, keys, merge, openClash, remember, sourceDir, stage, startOf, version } from './store.mjs';
import { msg } from './texts.mjs';

const FILE = path.join(DEVICE_DIR, 'updates.json');
const fresh = (id, u) => (u.common ? lock.origins[id]?.base === u.from && has(u.common) && current(u.common) === u.to : lock.sources[id] === u.from);
export const shown = () => {
  const all = readJson(FILE, {})[LIB] ?? {};
  return Object.fromEntries(Object.entries(all).filter(([id, u]) => fresh(id, u) && (u.back || lock.skipped?.[id] !== u.to)));
};
const save = list => writeJson(FILE, { ...readJson(FILE, {}), [LIB]: list });

// Skills that came from one repository.
const skillsOf = source =>
  keys()
    .filter(key => lock.origins[key]?.from.includes('/'))
    .map(key => ({ key, ...lock.origins[key], ...recordedAddress(lock.origins[key].from) }))
    .filter(s => s.source === source);
// Versions of a common skill that has changed since they were made.
const behind = () =>
  keys()
    .map(key => ({ key, from: lock.origins[key]?.from, base: lock.origins[key]?.base }))
    .filter(v => v.from && !v.from.includes('/') && v.base && has(v.from) && current(v.from) !== v.base && hasNews(v));
// Another computer does not have the files that stay here, so its fingerprint of the same text is another one.
// Without a fingerprint of the open files and without the earlier text only the records tell that the present one is later.
function hasNews({ key, from, base }) {
  const { open } = lock.origins[key];
  if (open) return startOf(from).open !== open;
  return Boolean(version(from, base)) || (lock.versions[from] ?? []).includes(current(from));
}

// only: an address as it is written or as it is shown, with a password hidden, or the key of a version.
const called = only => Object.keys(lock.sources).filter(source => isCalled(source, only));
// Compares every source with its latest version and remembers what was shown.
export function look(only, back) {
  const versions = behind().filter(v => !only || v.key === only);
  if (only && !called(only).length && !has(only)) fail(msg.noSource(only, Object.keys(lock.sources).join(', ')));
  if (back && !(only && called(only).some(source => lock.before[source]))) fail(only ? msg.noPrevious(only) : msg.nameSource());
  const list = shown();
  const failed = [];
  for (const [source, from] of Object.entries(lock.sources)) {
    if ((only && !isCalled(source, only)) || (back && !lock.before[source])) continue;
    delete list[source];
    try {
      const to = back ? lock.before[source] : head(source);
      if (to !== from || skillsOf(source).some(s => s.commit !== to && !s.gone)) list[source] = { from, to, back: Boolean(back), at: new Date().toISOString(), ...compare(source, from, to) };
    } catch (e) {
      failed.push({ source, why: reason(e) });
    }
  }
  for (const key of Object.keys(list)) if (list[key].common && (!only || key === only)) delete list[key];
  for (const { key, from, base } of versions) {
    // When the text it started from is not kept any more, the version is compared with the common skill whole.
    const before = version(from, base);
    list[key] = { common: from, from: base, to: current(from), ...(!before && { lost: true }), at: new Date().toISOString(), added: [], skills: [{ ref: key, name: key, patch: patch(before ?? sourceDir(key), sourceDir(from)), findings: [], ...join(key, before, sourceDir(from)) }] };
  }
  save(list);
  const seen = shown();
  return { list: Object.fromEntries(Object.entries(seen).filter(([id]) => !only || isCalled(id, only))), failed };
}

// Whether the person has edited the skill and whether both changes fit together.
function join(key, before, after) {
  if (before && hash(before) === current(key)) return { edited: false, clash: [] };
  return { edited: true, clash: merge(key, before, sourceDir(key), after).clash };
}

// skills: [{ ref, name, patch, findings, edited, clash, left }] or [{ ref, name, gone: true, left }]. left: it is no longer in the pack of the author.
function compare(source, from, to) {
  const skills = [];
  for (const { key, name, commit, gone } of skillsOf(source)) {
    const before = withNotices(source, commit, name);
    let after;
    try {
      after = withNotices(source, to, name);
    } catch {
      if (!gone) skills.push({ ref: key, name: key, gone: true });
      continue;
    }
    if (hash(before) === hash(after)) continue;
    skills.push({ ref: key, name: key, patch: patch(before, after), findings: findings(key, after), ...join(key, before, after) });
  }
  const had = new Set(skillsIn(fetchSource(source, from)));
  const pack = news(source, from, to);
  // The author may take a skill out of the pack and go on changing it in the repository: its text comes all the same.
  for (const s of skills) if (pack?.gone.some(g => g.key === s.ref)) s.left = true;
  return { skills, added: skillsIn(fetchSource(source, to)).filter(n => !had.has(n)), ...(pack && { pack }) };
}

// Changed lines only: [{ file, lines: ['-old', '+new', ' same', '@'] }]
export function patch(before, after) {
  const cwd = path.dirname(before);
  // Git names files with the whole way to them; the two folders may have different names.
  const ways = [after, before].map(dir => `${dir.replaceAll('\\', '/').replace(/^\//, '')}/`);
  const inFolder = name => {
    const way = ways.find(w => name.includes(w));
    return way ? name.slice(name.indexOf(way) + way.length) : name.split(`/${path.basename(before)}/`).pop();
  };
  const out = spawnSync('git', ['diff', '--no-index', '--no-color', '--no-ext-diff', '-U1', before, after], { cwd, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout;
  return out
    .split(/^diff --git .*$/m)
    .slice(1)
    .map(part => {
      const names = [...part.matchAll(/^(?:---|\+\+\+) (?:"?[ab]\/?)?(.*?)"?\t?$/gm)].map(m => m[1]).filter(n => n !== '/dev/null' && n !== 'dev/null').map(n => (process.platform === 'win32' ? n.replace(/\\+/g, '/') : n));
      const file = names.length ? inFolder(names.at(-1)) : L('binary file', 'двоичный файл');
      const body = part.slice(Math.max(0, part.search(/^@@/m)));
      const lines = /^@@/m.test(part) ? body.split('\n').filter(l => l && !l.startsWith('\\')).map(l => (l.startsWith('@@') ? '@' : l)) : [];
      return { file, lines: lines.slice(1, 200) };
    });
}

// Takes what was shown. A skill where the same lines were changed on both sides keeps its text,
// and the merged one waits in a folder until a person finishes it. all: new skills of packs join them too, every one or those with these addresses.
export function accept(only, all) {
  const list = shown();
  const ids = Object.keys(list).filter(id => !only || isCalled(id, only));
  if (!ids.length) fail(L('Look at the changes first: skl update', 'Сначала посмотри изменения: skl update'));
  const clash = [];
  const packs = [];
  const bring = (key, before, after, origin) => {
    const merged = before && hash(before) === current(key) ? { dir: after, clash: [] } : merge(key, before, sourceDir(key), after, [L('library', 'библиотека'), L('new', 'новое')]);
    if (merged.clash.length) return clash.push({ key, files: merged.clash, dir: openClash(key, merged, { origin }) });
    if (hash(merged.dir) !== current(key)) stage(key, draft(key, merged.dir));
    lock.origins[key] = origin;
  };
  for (const id of ids) {
    const { to, common, from } = list[id];
    if (common) {
      // The next edit of the common skill is told by this text, and nobody else may keep it.
      remember(common, to, sourceDir(common));
      bring(id, version(common, from), sourceDir(common), startOf(common, to));
    }
    else {
      for (const { key, name, commit, from: at } of skillsOf(id)) {
        let after;
        try {
          after = withNotices(id, to, name);
        } catch {
          // The author removed or renamed it: the library keeps its text, and the person has now heard about it.
          lock.origins[key] = { ...lock.origins[key], gone: true };
          continue;
        }
        bring(key, withNotices(id, commit, name), after, { from: at, commit: to, base: hash(after) });
      }
      if (lock.sources[id] !== to) lock.before[id] = lock.sources[id];
      lock.sources[id] = to;
      const pack = follow(id, from, to, all);
      if (pack) packs.push(pack);
    }
    if (lock.skipped) delete lock.skipped[id];
  }
  return { ids, clash, packs };
}

export function skip(only) {
  const ids = Object.keys(shown()).filter(id => isCalled(id, only));
  const from = has(only) && lock.origins[only]?.from;
  const source = from && Object.keys(shown()).find(id => from.startsWith(`${id}@`));
  if (!ids.length && source) fail(L(`${only} comes from ${source}, and a version is skipped for all its skills at once: skl update ${source} --skip`, `${only} приходит из ${source}, а версия пропускается сразу для всех его скиллов: skl update ${source} --skip`));
  if (!ids.length) fail(L('Look at the changes first: skl update', 'Сначала посмотри изменения: skl update'));
  const list = shown();
  lock.skipped = { ...lock.skipped, ...Object.fromEntries(ids.map(id => [id, list[id].to])) };
}
