// One road for everything that comes from outside: look at a repository or a folder, then take the chosen skills.
import path from 'node:path';
import { config, lock } from './config.mjs';
import { addItem, takeFolder } from './actions.mjs';
import { fail } from './errors.mjs';
import { files, skillAt } from './files.mjs';
import { L } from './lang.mjs';
import { parse } from './packs.mjs';
import { accept, open as findings } from './scan.mjs';
import { details, flaws, declaredName } from './skill-file.mjs';
import { fetchSource, head, readAddress, skillsIn, withNotices } from './sources.mjs';
import { known } from './actions.mjs';

// { source, commit, skills: [{ name, ref, description, flaws, findings, have, dir }] }
export function look(address, only) {
  const { folder, source, name } = readAddress(address);
  const all = new Set(known());
  const wanted = only ?? (name && name !== '*' ? [name] : null);
  if (folder) return { folder, skills: inFolder(folder).filter(s => !wanted || wanted.includes(s.name)).map(s => about(s.dir, s.name, `own/${s.name}`, all)) };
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

// Inside decide(): puts the chosen skills into the library and on the rows of targets and packs.
export function take(found, { targets = [], packs = [], agree = false }) {
  const risky = found.skills.filter(s => s.findings.some(f => f.level === 'stop'));
  if (risky.length && !agree)
    fail(
      L(
        `Stopped by the check: ${risky.map(s => s.name).join(', ')}. Read these skills; to install them anyway add --accept`,
        `Остановлено проверкой: ${risky.map(s => s.name).join(', ')}. Прочитай эти скиллы; поставить всё равно – с --accept`,
      ),
      'findings',
    );
  if (agree) for (const s of risky) accept(s.ref, s.findings);
  if (found.source) lock.sources[found.source] ??= found.commit;
  const refs = found.skills.map(s => parse(s.ref).ref);
  if (found.folder) for (const s of found.skills) if (!s.have) takeFolder(s.dir, s.name);
  for (const id of targets) for (const ref of refs) addItem(id, ref);
  for (const name of packs) config.packs[name].skills = [...new Set([...config.packs[name].skills, ...refs])];
  if (found.source) config.shelf = [...new Set([...(config.shelf ?? []), ...refs])];
  return refs;
}
