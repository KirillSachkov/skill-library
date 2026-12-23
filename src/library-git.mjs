// Git of the library itself. In its own repository the program can save and fetch;
// inside another project that project's rules apply, and the program only reports.
import fs from 'node:fs';
import path from 'node:path';
import { LIB } from './config.mjs';
import { fail } from './errors.mjs';
import { L } from './lang.mjs';
import { git } from './sources.mjs';

// What belongs to a library. In its own repository files that are already in Git are saved too;
// a new file outside these parts stays unpublished until its owner adds it.
const PARTS = ['skills.json', 'skills.lock.json', 'own', 'RULES.md', 'captions.json', 'README.md', '.gitignore', '.gitattributes'];

export function state() {
  try {
    const top = git(['rev-parse', '--show-toplevel'], LIB);
    // Not a comparison of paths: Windows writes one folder in two ways (RUNNER~1).
    const own = !git(['rev-parse', '--show-cdup'], LIB);
    const [first, ...dirty] = git(['status', '--porcelain', '--branch', '-uall', '--', ...(own ? ['.'] : PARTS)], LIB).split('\n').filter(Boolean);
    const far = word => Number(first.match(new RegExp(`${word} (\\d+)`))?.[1] ?? 0);
    return {
      own,
      project: path.basename(top),
      branch: first.replace(/^## (No commits yet on )?/, '').split('...')[0],
      remote: first.includes('...'),
      ahead: far('ahead'),
      behind: far('behind'),
      dirty: dirty.filter(l => !l.startsWith('??') || PARTS.includes(l.slice(3).replace(/^"/, '').split('/')[0])).map(l => l.slice(3)),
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

export function pull() {
  separate();
  git(['pull', '--ff-only', '-q'], LIB);
  return state();
}

export const toSave = () => separate();
export function save(message) {
  const now = separate();
  if (now.dirty.length) {
    git(['add', '-u'], LIB);
    git(['add', '--', ...PARTS.filter(p => fs.existsSync(path.join(LIB, p)))], LIB);
    git(['commit', '-q', '-m', message], LIB);
  }
  if (now.remote) git(['push', '-q'], LIB);
  return state();
}
