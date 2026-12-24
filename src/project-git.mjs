// The Git of a project: which branch it is on and what is not committed in its skill folders.
import fs from 'node:fs';
import path from 'node:path';
import { LIB } from './config.mjs';
import { inside, real, stat } from './files.mjs';
import { linkFolders, mainFolder } from './folders.mjs';
import { git } from './sources.mjs';
import { msg } from './texts.mjs';

// sync writes to someone's repository, so the person sees its state first.
export function gitState(target) {
  if (target.id === 'global' || !target.root) return null;
  const top = target.parent ? undefined : path.join(target.root, '.git');
  if (top && !fs.existsSync(top)) return null;
  try {
    const folders = [mainFolder(target.root), ...linkFolders(target).map(f => f.dir)].filter(p => stat(p));
    const [first, ...dirty] = git(['status', '--porcelain', '--branch', '--', ...(folders.length ? folders : ['.agents/skills'])], target.root)
      .split('\n')
      .filter(Boolean);
    const branch = first.replace(/^## (No commits yet on )?/, '').split('...')[0];
    return { branch: branch.startsWith('HEAD ') ? null : branch, dirty: dirty.map(l => l.slice(3)) };
  } catch {
    return null;
  }
}

export function gitNote(target) {
  const state = gitState(target);
  if (!state) return null;
  const notes = [];
  if (state.dirty.length) notes.push(msg.uncommitted());
  if (!state.branch) notes.push(msg.noBranch());
  else if (!['main', 'master'].includes(state.branch)) notes.push(msg.branch(state.branch));
  return notes.join(', ') || null;
}

// An edit belongs to the project once it is committed on its main branch. Until then it is somebody's work in progress:
// branches meet in the project's own Git, and the library takes what came out of it.
export function accepted(target, folder) {
  const root = target.root;
  if (target.id === 'global' || inside(real(root) ?? root, LIB)) return true;
  const ask = args => {
    try {
      return git(args, root);
    } catch {
      return null;
    }
  };
  const branch = ask(['branch', '--show-current']);
  if (branch === null) return true;
  if (ask(['status', '--porcelain', '-uall', '--', folder])) return false;
  if (['main', 'master'].includes(branch) || `origin/${branch}` === ask(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])) return true;
  const all = (ask(['for-each-ref', '--format=%(refname:short)', 'refs/heads/main', 'refs/heads/master', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main', 'refs/remotes/origin/master']) ?? '').trim();
  return Boolean(branch) && !all;
}
