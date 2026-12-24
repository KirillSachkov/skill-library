// Looks at a repository or a folder: which skills it holds, before anything is installed.
import path from 'node:path';
import { lock } from './config.mjs';
import { fail } from './errors.mjs';
import { files, skillAt } from './files.mjs';
import { L } from './lang.mjs';
import { open as findings } from './scan.mjs';
import { details, flaws, declaredName } from './skill-file.mjs';
import { fetchSource, head, readAddress, skillsIn, withNotices } from './sources.mjs';
import { keys, originOf } from './store.mjs';

// { source, commit, skills: [{ name, ref, description, flaws, findings, have, dir }] }
export function look(address, only) {
  const { folder, source, name } = readAddress(address);
  const all = new Set(keys().flatMap(key => [key, originOf(key)?.from]));
  const wanted = only ?? (name && name !== '*' ? [name] : null);
  if (folder) return { folder, skills: inFolder(folder).filter(s => !wanted || wanted.includes(s.name)).map(s => about(s.dir, s.name, s.name, all)) };
  const commit = lock.sources[source] ?? head(source);
  const repo = fetchSource(source, commit);
  const skills = [];
  const broken = [];
  for (const n of skillsIn(repo)) {
    if (wanted && !wanted.includes(n)) continue;
    try {
      skills.push(about(withNotices(source, commit, n), n, `${source}@${n}`, all));
    } catch (e) {
      broken.push({ name: n, why: e.message });
    }
  }
  const missing = wanted?.filter(n => ![...skills, ...broken].some(s => s.name === n)) ?? [];
  if (missing.length)
    fail(
      L(`${source}: no skill ${missing.join(', ')} at ${commit.slice(0, 8)}`, `${source}: нет скилла ${missing.join(', ')} в версии ${commit.slice(0, 8)}`) +
        (lock.sources[source] ? L(`. It may be newer: skl update ${source}`, `. Возможно, он появился позже: skl update ${source}`) : ''),
      'no-skill',
    );
  return { source, commit, skills, broken };
}

const about = (dir, name, ref, all) => ({
  name,
  ref,
  description: details(dir).description,
  flaws: flaws(dir, name),
  findings: findings(ref, dir),
  have: all.has(ref),
  dir,
});

function inFolder(folder) {
  if (skillAt(folder)) return [{ name: declaredName(folder) ?? path.basename(folder), dir: folder }];
  return files(folder)
    .filter(f => f.endsWith('/SKILL.md') && !f.includes('node_modules/'))
    .map(f => ({ dir: path.join(folder, path.dirname(f)), name: path.posix.basename(path.posix.dirname(f)) }))
    .filter((s, i, list) => list.findIndex(x => x.name === s.name) === i);
}
