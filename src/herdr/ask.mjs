// What the tab in Herdr asks: one question a process, JSON in the first argument, JSON on stdout.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import * as act from '../actions.mjs';
import { ALL, folderOf } from '../clients.mjs';
import * as skills from '../commands/skills.mjs';
import * as cfg from '../config.mjs';
import { packageVersion, PACKAGE } from '../device.mjs';
import { files, names, skillAt, stat, writeWhole } from '../files.mjs';
import { WIDTH } from '../flow-picture.mjs';
import { mainFolder } from '../folders.mjs';
import { lang } from '../lang.mjs';
import { plan, print } from '../plan.mjs';
import { visible } from '../safe.mjs';
import { RULES } from '../scan.mjs';
import { pastStand } from '../stand.mjs';
import { description, read } from '../skill-file.mjs';
import { answer, run } from '../panel/worker.mjs';
import { pictures } from './place.mjs';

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
  const sum = createHash('sha1').update(packageVersion());
  const see = p => sum.update(`${p} ${stat(p)?.mtimeMs}\n`);
  const inside = dir => {
    see(dir);
    for (const name of names(dir)) [path.join(dir, name), path.join(dir, name, 'SKILL.md')].forEach(see);
  };
  const { library, projects = {} } = cfg.device;
  see(path.join(cfg.DEVICE_DIR, 'device.json'));
  see(path.join(cfg.DEVICE_DIR, 'updates.json'));
  if (library) {
    ['skills.json', 'skills.lock.json', 'captions.json', '.gitignore', '.git/index', '.git/logs/HEAD'].forEach(f => see(path.join(library, f)));
    const far = path.join(library, '.git', 'logs', 'refs', 'remotes', 'origin');
    if (stat(far)) fs.readdirSync(far).forEach(name => see(path.join(far, name)));
    inside(path.join(library, 'skills'));
    // A published pack is behind after an edit of any file it is built from, at any depth.
    for (const dir of ['skills', 'packs'].map(d => path.join(library, d))) if (stat(dir)?.isDirectory()) files(dir).forEach(f => see(path.join(dir, f)));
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

// The answer of the last time for each folder: while nothing has changed the tab gets it without a plan, also after a restart of Herdr.
const KEEP = 20;
const shelf = () => path.join(cfg.CACHE_DIR, 'herdr');
const slot = folder => path.join(shelf(), `${createHash('sha1').update(folder ?? '').digest('hex').slice(0, 16)}.json`);
function kept(folder, now) {
  try {
    const text = fs.readFileSync(slot(folder), 'utf8');
    return text.startsWith(`{"stamp":"${now}"`) ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}
function keep(folder, answer) {
  try {
    writeWhole(slot(folder), JSON.stringify(answer));
    const old = fs.readdirSync(shelf()).map(f => path.join(shelf(), f)).sort((a, b) => stat(b).mtimeMs - stat(a).mtimeMs).slice(KEEP);
    old.forEach(f => fs.rmSync(f, { force: true }));
  } catch {
    // Without the cache the tab is only slower.
  }
}

function lean(state) {
  for (const t of state.targets) for (const r of t.rows) for (const key of ['seen', 'spared', 'packs', 'usage']) delete r[key];
  return state;
}

// What will happen in the folders because of one switch, in every place: a pack that comes to all projects takes their own copies away,
// and gives them back when it leaves. Work that waited before goes on waiting.
const rowsOf = places => places.flatMap(p => p.rows.filter(r => r.todo || r.code === 'twin-early').map(r => ({ p, r, key: `${p.target.id}\0${r.name}\0${r.todo ?? r.code}` })));
function following(target, turn) {
  // Only what stands globally reaches the other places.
  const only = target === 'global' ? undefined : target;
  const before = new Set(rowsOf(plan(only)).map(x => x.key));
  const after = () => rowsOf(plan(only)).filter(x => !before.has(x.key));
  turn();
  return after();
}

const ASKS = {
  // folder: where the thread on screen works, null when there is none. have: the stamp of what the tab shows already.
  look({ folder, have }) {
    const at = folder ? checkout(folder) : null;
    const now = stamp(at ? [at.top, at.project] : []);
    if (now === have) return { same: true };
    const last = kept(folder, now);
    if (last) return last;
    const answer = { stamp: now, lang: cfg.languageHere() ?? lang(), at, here: at && at.top !== cfg.USER ? lying(at.top, 'project') : [], library: lean(run('state', { lean: true })) };
    keep(folder, answer);
    return answer;
  },
  read({ dir }) {
    const body = read(dir).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    return { text: body.slice(0, 60000), files: files(dir).filter(f => f !== 'SKILL.md') };
  },
  diff: data => run('diff', data),
  // The scheme of a pack: the pictures of the panel, each as a file that the window can draw.
  flow({ id }) {
    const { pictures: drawn, ...flow } = run('flow', { id });
    const all = Object.entries(drawn ?? {}).flatMap(([route, by]) => Object.entries(by).map(([look, svg]) => ({ route, look, svg })));
    const paths = pictures(all.map(x => x.svg));
    return { ...flow, pictures: all.map(({ route, look, svg }, i) => ({ route, look, path: paths[i], height: Number(svg.match(/ height="(\d+)"/)[1]) })), width: WIDTH };
  },
  act: ({ action, with: data }) => run(action, data),
  // A switch: the list is written and the skills take or leave their places at once.
  async turn({ target, item, on }) {
    cfg.open();
    // A copy that goes once its global twin stands is taken away by the sync itself.
    const rows = following(target, () => run('toggle', { target, item, on })).filter(({ r }) => r.todo);
    return rows.length ? run('sync', { rows: rows.map(({ p, r }) => ({ target: p.target.id, name: r.name, fp: print(p, r) })) }) : {};
  },
  // The same switch, only thought through: nothing is written.
  foresee({ target, item, on }) {
    cfg.open();
    const rows = following(target, () => (on ? act.addItem(target, act.entry(item)) : act.dropItem(target, item)));
    const by = new Map();
    for (const { p, r } of rows) {
      const at = by.get(p.target.id) ?? by.set(p.target.id, { id: p.target.id, comes: [], goes: [] }).get(p.target.id);
      (r.todo === 'install' ? at.comes : at.goes).push(r.name);
    }
    return { places: [...by.values()] };
  },
  // What a repository holds. It is only downloaded and checked, like `skl get`.
  source({ address }) {
    cfg.open();
    const { data } = skills.get([address], {});
    fs.rmSync(data.folder, { recursive: true, force: true });
    return { skills: data.skills.map(({ name, ref, description, flaws, findings, have }) => ({ name, ref, description, flaws: flaws || null, have, findings: findings.map(f => ({ level: f.level, file: visible(f.file), title: RULES[f.rule][1]() })) })) };
  },
  // The same way as from a terminal: written down, checked and put in place. agree: the person has seen what the check found.
  add({ target, refs, agree }) {
    const done = spawnSync(process.execPath, [path.join(PACKAGE, 'bin', 'skl.mjs'), 'add', target, ...refs, '--apply', '--json', ...(agree ? ['--accept'] : [])], { cwd: PACKAGE, encoding: 'utf8', windowsHide: true });
    // 1: something else still waits for a decision.
    if (![0, 1].includes(done.status)) throw new Error(JSON.parse(done.stdout || '{}').error ?? (done.stderr || done.stdout).trim());
  },
  // The big panel opens the browser itself and ends some time after its page is closed.
  // page: where it opens, as packs/team/publish.
  panel({ page }) {
    spawn(process.execPath, [path.join(PACKAGE, 'bin', 'skl.mjs'), 'ui', ...(/^[\w@./-]+$/.test(page ?? '') ? [page] : [])], { cwd: PACKAGE, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  },
};

await answer(async () => {
  pastStand();
  const { ask, ...data } = JSON.parse(process.argv[2]);
  const result = await ASKS[ask](data);
  // then: the folder on screen. What was done and what it has led to come in one answer.
  return data.then === undefined ? result : { ...result, now: ASKS.look({ folder: data.then }) };
});
