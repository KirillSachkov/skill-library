// Whose a skill is when the library does not follow its author. Its text and the records say it, not its name.
//   lock.authors – key → owner/repo@name: the lock of "npx skills" in the project it was taken from has named the author
//   lock.doubts  – key → owner/repo@name: nobody knows, but it was taken from a clone of that repository, or the text is much like that author's skill
// Neither is an origin: nothing is updated from there, but a published pack does not call such a skill the person's own.
// Without both a folder that somebody has put into the library by hand is asked about once: cameByHand() of src/store.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { config, LIB, lock, USER } from './config.mjs';
import { bare, files, hash, real, skillAt, stat } from './files.mjs';
import { copiesIn, mainFolder } from './folders.mjs';
import { isNotice } from './licenses.mjs';
import { recordedAddress, targets } from './packs.mjs';
import { holdsPassword, withoutUser } from './safe.mjs';
import { declaredName } from './skill-file.mjs';
import { plainUrl, remoteOf, url } from './sources.mjs';
import { authorship, cameByHand, current, keys, line, nameOf, setHand, sourceDir, version } from './store.mjs';

// --- What "npx skills" has written down

const LOCKS = ['skills-lock.json', path.join('.agents', '.skill-lock.json')];
export function knownSource(root, name) {
  for (const file of LOCKS.map(f => path.join(root, f))) {
    if (!fs.existsSync(file)) continue;
    try {
      const source = addressIn(JSON.parse(fs.readFileSync(file, 'utf8')).skills?.[name]);
      if (source) return source;
    } catch {
      /* someone's broken file */
    }
  }
  return null;
}
// A folder of the author's own computer names nobody.
function addressIn({ source, sourceUrl } = {}) {
  for (const text of [source, sourceUrl]) {
    if (typeof text !== 'string' || holdsPassword(text)) continue;
    const plain = text.replace(/^(?:https?:\/\/|(?:ssh:\/\/)?git@)github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i, '$1');
    if (/^[\w.-]+\/[\w.-]+$/.test(plain) && !plain.startsWith('.')) return plain;
    if (/^(https|ssh):\/\/\S+$/.test(plain)) return plain;
  }
  return null;
}
// The same for a folder anywhere: its project is somewhere above. A project ends where its Git does. The home folder is not a project
// of everything in it: its lock tells about the skills of agents, ~/.agents and ~/.claude.
export function sourceAt(folder, name = path.basename(folder)) {
  const names = [...new Set([path.basename(folder), name, skillAt(folder) && declaredName(folder)])].filter(Boolean);
  for (const start of new Set([path.resolve(folder), real(folder)].filter(Boolean)))
    for (let at = path.dirname(start), left = 40; left; at = path.dirname(at), left--) {
      const home = real(at) === real(USER);
      const said = (!home || path.relative(at, start).startsWith('.')) && names.map(n => [n, knownSource(at, n)]).find(([, s]) => s);
      if (said) return `${said[1]}@${said[0]}`;
      if (home || stat(path.join(at, '.git')) || path.dirname(at) === at) break;
    }
  return null;
}

// The repository the folder is a clone of. It may be the person's own, so it only raises a doubt. Projects of the library are the person's.
function clonedFrom(folder, name) {
  for (let at = real(folder), left = 40; at && left && path.dirname(at) !== at; at = path.dirname(at), left--) {
    if (!stat(path.join(at, '.git'))) continue;
    // ssh://git@host:2222/a/b is a page of host, the port is only for SSH.
    const address = (remoteOf(at) ?? '').replace(/^ssh:\/\/([^/:]+):\d+\//, 'ssh://$1/');
    const remote = plainUrl(address);
    const mine = [LIB, ...targets().map(t => t.root)].some(root => root && real(root) === at) || Object.values(config.projects).some(p => p.remote && plainUrl(url(p.remote)).toLowerCase() === remote.toLowerCase());
    const source = mine ? null : addressIn({ source: withoutUser(address.replace(/^(?:ssh:\/\/)?git@([^:/]+)[:/]/, 'https://$1/')).replace(/\.git$/, '') });
    return source && `${source}@${(skillAt(folder) && declaredName(folder)) || name}`;
  }
  return null;
}
// https://github.com/bob of bob/tools. A folder has no owner.
const ownerOf = address => plainUrl(url(address)).toLowerCase().match(/^https?:\/\/[^/]+\/[^/]+(?=\/)/)?.[0] ?? null;

// --- Texts that are alike

// The lines that say something. The head has a line or two in common with half of all skills, and a license belongs to nobody.
const linesOf = new Map();
function lines(dir) {
  const key = hash(dir);
  if (!linesOf.has(key)) {
    const found = new Set();
    for (const file of files(dir).filter(f => !isNotice(path.basename(f)))) {
      const at = path.join(dir, file);
      const body = stat(at).isSymbolicLink() ? Buffer.from([0]) : fs.readFileSync(at);
      if (body.includes(0) || body.length > 1 << 20) continue;
      const text = body.toString('utf8').replaceAll('\r\n', '\n');
      for (const l of (file === 'SKILL.md' ? text.replace(/^---\n[\s\S]*?\n---/, '') : text).split('\n')) if (/[\p{L}\p{N}]/u.test(l)) found.add(l.trim());
    }
    linesOf.set(key, found);
  }
  return linesOf.get(key);
}
// How much of the smaller text stands in the other one, by the length of the lines: a heading weighs little.
const weight = list => list.reduce((sum, l) => sum + l.length, 0);
function likeness(a, b) {
  const [x, y] = [lines(a), lines(b)];
  const both = [...x].filter(l => y.has(l));
  if (both.length < Math.min(3, x.size, y.size)) return 0;
  return weight(both) / Math.min(weight([...x]), weight([...y])) || 0;
}
const ALIKE = 0.4;
// The author whose skill in the library this text is most like, by its present text or by the one the author gave.
function alike(key) {
  const mine = sourceDir(key);
  let best = { from: null, share: ALIKE };
  for (const other of keys()) {
    const from = other !== key && !line(other).includes(key) && (authorship(other)?.from ?? recorded(lock.authors, other));
    if (!from) continue;
    const base = authorship(other)?.base;
    for (const text of [sourceDir(other), base && base !== current(other) ? version(other, base) : null].filter(Boolean)) {
      const share = likeness(mine, text);
      if (share >= best.share) best = { from, share };
    }
  }
  return best.from;
}

// --- The answer

// A version of a skill is whose the skill is.
const recorded = (records, key) => line(key).map(k => records?.[k]).find(Boolean) ?? null;

// The projects of this computer: one of them may have got the skill from its author before the library took it from there.
// A copy that stands there with another text is another skill.
function named(key) {
  const name = nameOf(key);
  for (const target of targets()) {
    if (!target.root || !stat(target.root)) continue;
    const from = sourceAt(path.join(mainFolder(target.root), name));
    if (!from) continue;
    const { looked, aside } = copiesIn(target, name);
    const there = [...looked, ...aside.map(a => a.at)].filter(skillAt).map(real);
    if (!there.length || there.some(at => hash(at) === current(key) || likeness(at, sourceDir(key)) >= ALIKE)) return from;
  }
  return null;
}

// { from, sure } or null when the library follows the author or nothing speaks against the person's own work. from: null – there is nobody to name.
// to: where the pack goes. A repository of the same owner is not somebody else's.
export function claimed(key, to) {
  if (authorship(key)) return null;
  const known = recorded(lock.authors, key) ?? line(key).map(named).find(Boolean);
  if (known) return { from: known, sure: true };
  const doubt = recorded(lock.doubts, key) ?? line(key).map(alike).find(Boolean);
  const owner = doubt && ownerOf(recordedAddress(doubt).source);
  if (doubt) return owner && owner === ownerOf(to) ? null : { from: doubt, sure: false };
  return line(key).some(cameByHand) ? { from: null, sure: false } : null;
}
// The person has said that the skill is theirs, or that they may pass it on: for every address, so nobody asks again.
export const ownWork = key => line(key).filter(cameByHand).forEach(k => setHand(k, 'mine'));

// A skill has just come from a folder. What is known about its author now is written down: later the project may be gone,
// and the skill it is like may be deleted or renamed.
export function noteAuthor(key, folder) {
  if (lock.origins[key]) return;
  const from = sourceAt(folder, nameOf(key));
  const doubt = from ? null : (alike(key) ?? clonedFrom(folder, nameOf(key)));
  if (from) lock.authors = bare({ ...lock.authors, [key]: from });
  if (doubt) lock.doubts = bare({ ...lock.doubts, [key]: doubt });
}
