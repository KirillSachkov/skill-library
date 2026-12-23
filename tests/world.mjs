// A small world for one test: a person's home folder, a library, two projects and an author's repository.
// Nothing outside the temporary folder is read or written.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const PACKAGE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const SKL = path.join(PACKAGE, 'bin', 'skl.mjs');
const GIT = ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'init.defaultBranch=main'];
export const git = (cwd, ...args) => execFileSync('git', [...GIT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
export const read = file => fs.readFileSync(file, 'utf8');
export const exists = file => fs.existsSync(file);
export const isLink = file => fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
export function skill(folder, body = 'v1', head = '') {
  write(path.join(folder, 'SKILL.md'), `---\nname: ${path.basename(folder)}\ndescription: Skill ${path.basename(folder)}\n${head}---\n${body}\n`);
}
export function repository(dir, remote) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q');
  git(dir, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  if (remote) git(dir, 'remote', 'add', 'origin', remote);
  return dir;
}
export function commit(dir) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'x', '--allow-empty');
  return git(dir, 'rev-parse', 'HEAD');
}

export function world(t, { library = 'inside' } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'skl-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const w = {
    root,
    user: path.join(root, 'user'),
    hub: path.join(root, 'work', 'hub'),
    shop: path.join(root, 'work', 'shop'),
    site: path.join(root, 'work', 'site'),
    author: path.join(root, 'author'),
    config: path.join(root, 'config'),
    lang: 'en',
    path: process.env.PATH,
  };
  // "inside": the library is a folder of the hub project, "own": it has its own repository.
  w.lib = library === 'inside' ? path.join(w.hub, 'skills') : path.join(root, 'work', 'library');
  w.src = pathToFileURL(w.author).href;
  fs.mkdirSync(w.user, { recursive: true });
  for (const dir of [w.hub, w.shop, w.site]) repository(dir, `https://github.com/me/${path.basename(dir)}.git`);
  if (library !== 'inside') repository(w.lib);
  skill(path.join(w.lib, 'own', 'wiki'));
  repository(w.author);
  for (const name of ['build', 'test', 'plan']) skill(path.join(w.author, 'skills', 'dev', name), `${name} v1`);
  write(path.join(w.author, 'LICENSE'), 'MIT\n');
  commit(w.author);

  w.settings = {
    version: 2,
    packs: { dev: { title: 'Code', when: 'code is written', skills: [`${w.src}@build`] } },
    needs: { [`${w.src}@build`]: [`${w.src}@test`] },
    global: [],
    projects: { hub: { remote: 'me/hub', use: ['own/wiki'] }, shop: { remote: 'me/shop', use: ['dev'] } },
  };
  w.device = { library: w.lib, agents: ['codex', 'claude-code'], projects: { hub: w.hub, shop: w.shop } };
  w.save = () => write(path.join(w.lib, 'skills.json'), JSON.stringify(w.settings));
  w.saveDevice = () => write(path.join(w.config, 'device.json'), JSON.stringify(w.device));
  w.json = () => JSON.parse(read(path.join(w.lib, 'skills.json')));
  w.lock = () => JSON.parse(read(path.join(w.lib, 'skills.lock.json')));
  w.use = id => (id === 'global' ? w.json().global : w.json().projects[id]?.use);
  w.save();
  w.saveDevice();

  w.env = () => ({
    ...process.env,
    PATH: w.path,
    SKL_HOME: w.user,
    SKL_CONFIG_DIR: w.config,
    SKL_CACHE_DIR: path.join(root, 'cache'),
    SKL_LANG: w.lang,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
  });
  // Runs the command and checks its exit code: skl(['status'], 1)
  w.skl = (args, code = 0) => {
    const run = spawnSync(process.execPath, [SKL, ...args], { cwd: root, encoding: 'utf8', env: w.env() });
    const text = run.stdout + run.stderr;
    assert.equal(run.status, code, `skl ${args.join(' ')}\n${text}`);
    return text;
  };
  w.data = (args, code = 0) => JSON.parse(w.skl([...args, '--json'], code));
  w.ready = () => {
    w.skl(['get', `${w.src}@build`]);
    w.skl(['sync', '--apply']);
  };
  w.publish = (name, body) => {
    skill(path.join(w.author, 'skills', 'dev', name), body);
    return commit(w.author);
  };
  w.at = (dir, name) => path.join(dir, '.agents', 'skills', name);
  w.claude = (dir, name) => path.join(dir, '.claude', 'skills', name);
  // Both folders show one skill; returns its text.
  w.installed = (dir, name) => {
    assert.equal(fs.realpathSync(w.at(dir, name)), fs.realpathSync(w.claude(dir, name)));
    return read(path.join(w.at(dir, name), 'SKILL.md'));
  };
  // Another author with a skill named build.
  w.rival = () => {
    const other = repository(path.join(root, 'other'));
    skill(path.join(other, 'skills', 'build'), 'other v1');
    commit(other);
    return `${pathToFileURL(other).href}@build`;
  };
  return w;
}
export { assert, fs, path };
