// What the tab in Herdr asks: one question a process, JSON in the first argument, JSON on stdout.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { ALL, folderOf } from '../clients.mjs';
import * as cfg from '../config.mjs';
import { PACKAGE } from '../device.mjs';
import { files, names, skillAt, stat } from '../files.mjs';
import { mainFolder } from '../folders.mjs';
import { lang } from '../lang.mjs';
import { plan, print } from '../plan.mjs';
import { description, read } from '../skill-file.mjs';
import { answer, run } from '../panel/worker.mjs';

// The folders agents read in one place, the common one first.
const foldersOf = (root, level) => [...new Set([mainFolder(root), ...ALL.map(id => folderOf(id, level)).filter(Boolean).map(rel => path.join(root, rel))])];

// The checkout a folder is in, and the main folder of its project: a worktree has a .git file that names it.
export function checkout(folder) {
  let top = folder;
  while (!stat(path.join(top, '.git'))) {
    if (path.dirname(top) === top) return { top: folder, project: folder };
    top = path.dirname(top);
  }
  if (stat(path.join(top, '.git')).isDirectory()) return { top, project: top };
  const main = fs.readFileSync(path.join(top, '.git'), 'utf8').match(/^gitdir: (.+)[\\/]\.git[\\/]worktrees[\\/]/m)?.[1];
  return { top, project: main ? path.resolve(top, main) : top };
}

// Changes whenever something does that the answer depends on: the list and the texts of the library, the skills in the folders,
// a commit in a project (an edit is taken once it is committed). Reading it costs no plan, so the tab may ask often.
export function stamp(places) {
  const sum = createHash('sha1');
  const see = p => sum.update(`${p} ${stat(p)?.mtimeMs}\n`);
  const inside = dir => {
    see(dir);
    for (const name of names(dir)) [path.join(dir, name), path.join(dir, name, 'SKILL.md')].forEach(see);
  };
  const { library, projects = {} } = cfg.device;
  see(path.join(cfg.DEVICE_DIR, 'device.json'));
  see(path.join(cfg.DEVICE_DIR, 'updates.json'));
  if (library) {
    ['skills.json', 'skills.lock.json', 'captions.json'].forEach(f => see(path.join(library, f)));
    inside(path.join(library, 'skills'));
  }
  foldersOf(cfg.USER, 'global').forEach(inside);
  for (const root of new Set([...Object.values(projects), ...places])) {
    foldersOf(root, 'project').forEach(inside);
    see(path.join(root, '.git', 'logs', 'HEAD'));
  }
  return sum.digest('hex').slice(0, 16);
}

// The skills that lie in one place, whoever put them there.
export function lying(root, level) {
  const seen = new Map();
  for (const dir of foldersOf(root, level))
    for (const name of names(dir)) {
      const at = path.join(dir, name);
      if (seen.has(name) || !skillAt(at)) continue;
      seen.set(name, { name, path: at, description: description(at), byName: /^disable-model-invocation:\s*true/m.test(read(at)) });
    }
  return [...seen.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
}

// The tab reads all of it anew after each change, so what only the big panel shows stays out.
function lean(state) {
  for (const key of ['storage', 'logs', 'readers', 'others', 'allAgents', 'agents', 'sources', 'strangers', 'closed', 'trash', 'log', 'rules']) delete state[key];
  for (const t of state.targets) for (const r of t.rows) for (const key of ['seen', 'spared', 'packs', 'usage']) delete r[key];
  return state;
}

const ASKS = {
  // folder: where the thread on screen works, null when there is none. have: the stamp of what the tab shows already.
  look({ folder, have }) {
    const at = folder ? checkout(folder) : null;
    const now = stamp(at ? [at.top, at.project] : []);
    if (now === have) return { same: true };
    return { stamp: now, lang: cfg.languageHere() ?? lang(), at, here: at && at.top !== cfg.USER ? lying(at.top, 'project') : [], library: lean(run('state', {})) };
  },
  read({ dir }) {
    const body = read(dir).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    return { text: body.slice(0, 60000), files: files(dir).filter(f => f !== 'SKILL.md') };
  },
  diff: data => run('diff', data),
  act: ({ action, with: data }) => run(action, data),
  // A switch: the list is written and the skill takes or leaves its place at once. What else waited there goes on waiting.
  async turn({ target, item, on }) {
    cfg.open();
    const before = new Set(plan(target)[0].todo.map(r => r.name));
    await run('toggle', { target, item, on });
    const p = plan(target)[0];
    const rows = p.todo.filter(r => !before.has(r.name)).map(r => ({ target, name: r.name, fp: print(p, r) }));
    return rows.length ? run('sync', { rows }) : {};
  },
  // The big panel opens the browser itself and ends some time after its page is closed.
  panel() {
    spawn(process.execPath, [path.join(PACKAGE, 'bin', 'skl.mjs'), 'ui'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  },
};

await answer(() => {
  const { ask, ...data } = JSON.parse(process.argv[2]);
  return ASKS[ask](data);
});
