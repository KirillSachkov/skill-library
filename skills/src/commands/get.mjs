// get: скачивает чужие скиллы, чтобы прочитать их до установки, и записывает версию источника.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lock, saveLock } from '../config.mjs';
import { fail } from '../errors.mjs';
import { expand } from '../packs.mjs';
import { flaws } from '../skill-file.mjs';
import { head, withNotices } from '../sources.mjs';
import { msg, states } from '../texts.mjs';

export function get(refs) {
  if (!refs.length) fail(msg.nameSkills());
  const { skills, rivals } = expand(refs);
  if (rivals.size) fail(msg.oneAtATime([...rivals.keys()].join(', ')));
  // Эту папку не убираем: её читают после команды.
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-read-'));
  for (const skill of skills.values()) {
    if (skill.own) continue;
    const from = download(skill);
    fs.cpSync(from, path.join(out, skill.name), { recursive: true });
    console.log(`${skill.name}  ${skill.source}  ${lock.sources[skill.source].slice(0, 8)}`);
    const bad = flaws(from, skill.name);
    if (bad) console.log(`  ${states.flawed(bad)}`);
  }
  saveLock();
  console.log(`\n${msg.readBefore()}: ${out}`);
}

function download({ source, name }) {
  const pinned = lock.sources[source];
  lock.sources[source] ??= head(source);
  try {
    return withNotices(source, lock.sources[source], name);
  } catch (e) {
    if (!pinned || e.reason !== 'no-skill') throw e;
    return fail(msg.maybeNewer(e.message, pinned.slice(0, 8), source));
  }
}
