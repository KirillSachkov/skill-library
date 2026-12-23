// update: показывает, что изменилось у авторов, и с --apply принимает ровно показанное.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { config, LIB, lock, readJson, saveLock } from '../config.mjs';
import { fail } from '../errors.mjs';
import { files, hash } from '../files.mjs';
import { expand, parse } from '../packs.mjs';
import { head, remember, withNotices } from '../sources.mjs';
import { msg } from '../texts.mjs';

// Показанные, но ещё не принятые версии: { источник: коммит }. У каждой библиотеки свой файл.
const id = createHash('sha256').update(LIB).digest('hex').slice(0, 12);
const PENDING = path.join(os.tmpdir(), `skills-update-${id}.json`);

export function update(only, { apply, back }) {
  if (only && !lock.sources[only]) fail(msg.noSource(only, Object.keys(lock.sources).join(', ')));
  if (apply) return accept(only);
  if (back && !lock.before[only]) fail(only ? msg.noPrevious(only) : msg.nameSource());
  return preview(only, back);
}

function preview(only, back) {
  const pending = {};
  for (const [source, commit] of Object.entries(lock.sources)) {
    if (only && source !== only) continue;
    const next = back ? lock.before[source] : head(source);
    if (next === commit) {
      console.log(`${source}: ${msg.noNewVersions()}`);
      continue;
    }
    pending[source] = next;
    console.log(`\n${source}: ${commit.slice(0, 8)} → ${next.slice(0, 8)}`);
    if (!source.includes('://')) console.log(`  https://github.com/${source}/compare/${commit}...${next}`);
    showChanges(source, commit, next);
  }
  if (!Object.keys(pending).length) return;
  fs.writeFileSync(PENDING, JSON.stringify(pending));
  console.log(`\n${msg.toAccept()}: node skills.mjs update --apply`);
}

// Какие файлы изменились в скиллах, которые мы уже ставили.
function showChanges(source, commit, next) {
  const read = (dir, f) =>
    fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : null;
  for (const { name } of Object.keys(lock.skills)
    .map(parse)
    .filter(s => s.source === source)) {
    let to;
    try {
      to = withNotices(source, next, name);
    } catch {
      console.log(`  ${name}: ${msg.authorRemoved()}`);
      continue;
    }
    const from = withNotices(source, commit, name);
    if (hash(from) === hash(to)) continue;
    const changed = [...new Set([...files(from), ...files(to)])].filter(f => read(from, f) !== read(to, f));
    console.log(`  ${name}: ${changed.join(', ')}`);
  }
}

function accept(only) {
  const shown = Object.entries(readJson(PENDING, {}));
  const pending = Object.fromEntries(
    shown.filter(([source]) => Object.hasOwn(lock.sources, source) && (!only || source === only)),
  );
  const sources = Object.keys(pending);
  if (!sources.length) fail(msg.lookFirst());

  // Сначала готовим все версии, потом записываем: ошибка не оставит половину.
  const prints = newPrints(pending);
  for (const source of sources) lock.before[source] = lock.sources[source];
  Object.assign(lock.sources, pending);
  for (const [ref, value] of prints) remember(ref, value);
  saveLock();
  fs.rmSync(PENDING);
  console.log(msg.accepted(sources.join(', ')));
}

function newPrints(pending) {
  const used = usedRefs();
  const prints = new Map();
  for (const { ref, source, name } of Object.keys(lock.skills).map(parse)) {
    if (!pending[source]) continue;
    try {
      prints.set(ref, hash(withNotices(source, pending[source], name)));
    } catch (e) {
      if (used.has(ref)) fail(msg.removedByAuthor(e.message, name));
    }
  }
  return prints;
}

function usedRefs() {
  const rows = [config.global ?? [], ...Object.values(config.projects ?? {})];
  return new Set(
    rows
      .map(expand)
      .flatMap(({ skills, rivals }) => [...skills.keys(), ...[...rivals.values()].flat().map(s => s.ref)]),
  );
}
