// Общие части ответов в терминале.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';
import { stat } from './files.mjs';
import { linkFolders, mainFolder } from './folders.mjs';
import { git } from './sources.mjs';
import { msg } from './texts.mjs';

// Чужой порядок: проект показываем, но не сверяем и не меняем.
export const untouched = target => (config.untouched ?? []).includes(target.id);

export function label(target) {
  if (target.id === 'global') return msg.global();
  return target.id === '.' ? 'home' : path.basename(target.root);
}

export function table(rows) {
  if (!rows.length) return;
  const width = rows[0].map((_, i) => Math.max(...rows.map(r => r[i].length)));
  for (const r of rows)
    console.log(
      '  ' +
        r
          .map((c, i) => c.padEnd(width[i]))
          .join('  ')
          .trimEnd(),
    );
}

// Один совет на все скиллы, которым он подходит.
export function advise(rows) {
  for (const advice of new Set(rows.map(r => r.advice).filter(Boolean))) {
    const same = rows.filter(r => r.advice === advice).map(r => r.name);
    const text = same.length === 1 ? advice.replace(/<имя>|<name>/g, same[0]) : advice;
    console.log(`  → ${same.join(', ')}: ${text}`);
  }
}

// Что в папках скиллов ещё не закоммичено и в какой ветке проект: sync пишет в чужой репозиторий.
export function gitNote(target) {
  if (target.id === 'global' || !fs.existsSync(path.join(target.root, '.git'))) return null;
  try {
    const folders = [mainFolder(target.root), ...linkFolders(target).map(f => f.dir)].filter(p => stat(p));
    const dirty = git(['status', '--porcelain', '--', ...folders], target.root);
    const branch = git(['branch', '--show-current'], target.root) || msg.noBranch();
    const notes = [];
    if (dirty) notes.push(msg.uncommitted());
    if (!['main', 'master'].includes(branch)) notes.push(msg.branch(branch));
    return notes.join(', ') || null;
  } catch {
    return null;
  }
}
