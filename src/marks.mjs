// skills.lock.json next to the skills of a project: which version of each skill was put there.
// It travels with the branch, so a copy that lags behind differs from a copy that was edited, on any computer.
import fs from 'node:fs';
import path from 'node:path';
import { writeWhole } from './files.mjs';
import { mainFolder } from './folders.mjs';
import { isFlat } from './config.mjs';
import { current, has, knows } from './store.mjs';

export const fileOf = root => path.join(isFlat(root) ? root : path.dirname(mainFolder(root)), 'skills.lock.json');

// One line for a skill: { key, version }. A file with marks of a Git conflict still answers for the lines without a dispute.
export function read(root) {
  const marks = new Map();
  const doubt = new Set();
  const file = fileOf(root);
  if (!fs.existsSync(file)) return marks;
  for (const [, name, key, version] of fs.readFileSync(file, 'utf8').matchAll(/^\s*"([^"]+)": \{ "from": "([^"]+)", "version": "([0-9a-f]+)" \}/gm)) {
    if (marks.has(name) && marks.get(name).version !== version) doubt.add(name);
    marks.set(name, { key, version });
  }
  for (const name of doubt) marks.delete(name);
  return marks;
}

// The marks this library can answer for. A project may bring marks of another library, or of one that is gone:
// they say nothing about the texts here.
export const trusted = root => new Map([...read(root)].filter(([name, m]) => knows(name, m.version) || (has(m.key) && current(m.key) === m.version)));

export function write(root, marks) {
  const file = fileOf(root);
  if (!marks.size) return fs.rmSync(file, { force: true });
  const lines = [...marks].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, m]) => `    ${JSON.stringify(name)}: { "from": ${JSON.stringify(m.key)}, "version": ${JSON.stringify(m.version)} }`);
  const text = `{\n  "version": 1,\n  "about": "Versions of the skills that Skill Library put here",\n  "skills": {\n${lines.join(',\n')}\n  }\n}\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) writeWhole(file, text);
}
export function set(root, name, mark) {
  const marks = read(root);
  if (mark) marks.set(name, mark);
  else marks.delete(name);
  write(root, marks);
}
