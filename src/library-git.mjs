// Git of the library itself. In its own repository the program can save and fetch;
// inside another project that project's rules apply, and the program only reports.
import fs from 'node:fs';
import path from 'node:path';
import { LIB } from './config.mjs';
import { fail } from './errors.mjs';
import { real } from './files.mjs';
import { L } from './lang.mjs';
import { git } from './sources.mjs';

const PARTS = ['skills.json', 'skills.lock.json', 'own', 'RULES.md', 'captions.json', 'README.md', '.gitignore'];

export function state() {
  try {
    const top = real(git(['rev-parse', '--show-toplevel'], LIB));
    const parts = PARTS.filter(p => fs.existsSync(path.join(LIB, p)));
    const [first, ...dirty] = git(['status', '--porcelain', '--branch', '-uall', '--', ...PARTS], LIB).split('\n').filter(Boolean);
    const far = word => Number(first.match(new RegExp(`${word} (\\d+)`))?.[1] ?? 0);
    return {
      own: top === LIB,
      project: path.basename(top),
      branch: first.replace(/^## (No commits yet on )?/, '').split('...')[0],
      remote: first.includes('...'),
      ahead: far('ahead'),
      behind: far('behind'),
      dirty: dirty.map(l => l.slice(3)),
      parts,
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
    git(['add', '--', ...now.parts], LIB);
    git(['commit', '-q', '-m', message, '--', ...PARTS.filter(p => git(['ls-files', '--', p], LIB) || now.parts.includes(p))], LIB);
  }
  if (now.remote) git(['push', '-q'], LIB);
  return state();
}
