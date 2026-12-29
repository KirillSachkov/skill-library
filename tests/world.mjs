// A small world for one test: a person's home folder, a library, two projects and an author's repository.
// Nothing outside the temporary folder is read or written.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { hash } from '../src/files.mjs';
import { mit } from '../src/licenses.mjs';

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
  const name = path.basename(folder).split('@')[0];
  write(path.join(folder, 'SKILL.md'), `---\nname: ${name}\ndescription: Skill ${name}\n${head}---\n${body}\n`);
}
// Every test begins with the same repositories, and on Windows to start Git is most of their price. So Git makes each kind once for
// a test file, and the tests get copies from memory: nothing stays on the disk.
function mold(make) {
  let parts;
  return dir => {
    if (!parts) {
      const at = fs.mkdtempSync(path.join(os.tmpdir(), 'skl-test-'));
      try {
        make(at);
        parts = fs.readdirSync(at, { recursive: true, withFileTypes: true }).map(e => {
          const from = path.join(e.parentPath ?? e.path, e.name);
          return { to: path.relative(at, from), body: e.isDirectory() ? null : fs.readFileSync(from) };
        });
      } finally {
        fs.rmSync(at, { recursive: true, force: true, maxRetries: 5 });
      }
    }
    fs.mkdirSync(dir, { recursive: true });
    for (const { to, body } of parts.filter(p => !p.body)) fs.mkdirSync(path.join(dir, to), { recursive: true });
    for (const { to, body } of parts) if (body) fs.writeFileSync(path.join(dir, to), body);
  };
}
const empty = mold(at => {
  git(at, 'init', '-q', '--template=');
  git(at, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  // Git makes this folder with its template, and a rule of one computer is written there.
  fs.mkdirSync(path.join(at, '.git', 'info'), { recursive: true });
});
export function repository(dir, remote) {
  // A repository that is there already stays what it is.
  if (exists(path.join(dir, '.git'))) git(dir, 'init', '-q');
  else empty(dir);
  if (remote) fs.appendFileSync(path.join(dir, '.git', 'config'), `[remote "origin"]\n\turl = ${remote}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`);
  return dir;
}
export function commit(dir) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'x', '--allow-empty');
  return head(dir);
}
// The commit of a repository, read from its files where they say it.
function head(dir) {
  const at = path.join(dir, '.git');
  const ref = fs.lstatSync(at, { throwIfNoEntry: false })?.isDirectory() && read(path.join(at, 'HEAD')).match(/^ref: (.+)/)?.[1];
  return ref && exists(path.join(at, ref)) ? read(path.join(at, ref)).trim() : git(dir, 'rev-parse', 'HEAD');
}
// The repository of an author: three skills and a license, committed.
const authored = mold(at => {
  repository(at);
  for (const name of ['build', 'test', 'plan']) skill(path.join(at, 'skills', 'dev', name), `${name} v1`);
  write(path.join(at, 'LICENSE'), 'MIT\n');
  commit(at);
});

const insteadOf = github =>
  Object.entries(github).reduce((env, [name, at], i) => ({ ...env, GIT_CONFIG_COUNT: String(i + 1), [`GIT_CONFIG_KEY_${i}`]: `url.${at}.insteadOf`, [`GIT_CONFIG_VALUE_${i}`]: `https://github.com/${name}.git` }), {});

const temporary = root => Object.fromEntries(['TMPDIR', 'TEMP', 'TMP'].map(name => [name, path.join(root, 'tmp')]));

// root: a folder that stays, for a stand (tests/stand.mjs).
export function world(t, { library = 'inside', root } = {}) {
  if (root) fs.mkdirSync(root, { recursive: true });
  root = fs.realpathSync(root ?? fs.mkdtempSync(path.join(os.tmpdir(), 'skl-test-')));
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
    // More variables for the command, for one test.
    vars: {},
    // Repositories that Git finds here in place of GitHub: { 'ann/skills': 'file:///…' }. The program knows only the public address.
    github: {},
    path: process.env.PATH,
  };
  // "inside": the library is a folder of the hub project, "own": it has its own repository.
  w.lib = library === 'inside' ? path.join(w.hub, 'skills') : path.join(root, 'work', 'library');
  w.src = pathToFileURL(w.author).href;
  for (const dir of [w.user, path.join(root, 'tmp')]) fs.mkdirSync(dir, { recursive: true });
  for (const dir of [w.hub, w.shop, w.site]) repository(dir, `https://github.com/me/${path.basename(dir)}.git`);
  if (library !== 'inside') repository(w.lib);
  skill(path.join(w.lib, 'skills', 'wiki'));
  authored(w.author);
  const first = head(w.author);

  // The library already has two skills of the author; plan is known to nobody yet.
  const taken = {};
  for (const name of ['build', 'test']) {
    const at = path.join(w.lib, 'skills', name);
    fs.cpSync(path.join(w.author, 'skills', 'dev', name), at, { recursive: true });
    fs.copyFileSync(path.join(w.author, 'LICENSE'), path.join(at, 'LICENSE'));
    taken[name] = { from: `${w.src}@${name}`, commit: first, base: hash(at) };
  }
  w.settings = {
    version: 4,
    packs: { dev: { when: 'code is written', skills: ['build'] } },
    needs: { build: ['test'] },
    global: [],
    projects: { hub: { remote: 'me/hub', skills: ['wiki'] }, shop: { remote: 'me/shop', skills: ['pack:dev'] } },
  };
  // wiki was made by the program: a skill without such a trace was put here by hand, and a publication asks whose it is.
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ version: 4, sources: { [w.src]: first }, before: {}, origins: taken, versions: { wiki: ['0'.repeat(16)] } }));
  w.device = { library: w.lib, agents: ['codex', 'claude-code'], projects: { hub: w.hub, shop: w.shop } };
  w.save = () => write(path.join(w.lib, 'skills.json'), JSON.stringify(w.settings));
  w.saveDevice = () => write(path.join(w.config, 'device.json'), JSON.stringify(w.device));
  w.json = () => JSON.parse(read(path.join(w.lib, 'skills.json')));
  w.lock = () => JSON.parse(read(path.join(w.lib, 'skills.lock.json')));
  // These folders stand for skills that a command has made, like wiki.
  w.made = (...keys) => {
    const lock = w.lock();
    for (const key of keys) lock.versions[key] ??= ['0'.repeat(16)];
    write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  };
  w.use = id => (id === 'global' ? w.json().global : w.json().projects[id]?.skills);
  w.save();
  w.saveDevice();

  w.env = () => ({
    ...process.env,
    PATH: w.path,
    SKL_HOME: w.user,
    SKL_CONFIG_DIR: w.config,
    SKL_CACHE_DIR: path.join(root, 'cache'),
    SKL_LANG: w.lang,
    // What a command leaves in the temporary folder, as "skl get" does, goes with the world.
    ...temporary(root),
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
    ...insteadOf(w.github),
    ...w.vars,
  });
  // Runs the command and checks its exit code: skl(['status'], 1)
  w.skl = (args, code = 0, cwd = root) => {
    const run = spawnSync(process.execPath, [SKL, ...args], { cwd, encoding: 'utf8', env: w.env() });
    const text = run.stdout + run.stderr;
    assert.equal(run.status, code, `skl ${args.join(' ')}\n${text}`);
    return text;
  };
  // The person has read the plan and lets out everything it has shown: --accept takes nothing else.
  w.agree = args => {
    spawnSync(process.execPath, [SKL, ...args], { cwd: root, env: w.env() });
    return w.skl([...args, '--accept', '--apply']);
  };
  w.data = (args, code = 0) => JSON.parse(w.skl([...args, '--json'], code));
  w.ready = () => w.skl(['sync', '--apply']);
  // The same library as version 3 wrote it: it kept the person's skills only, those of authors were named by an address.
  w.third = change => {
    const old = {
      version: 3,
      packs: { dev: { when: 'code is written', skills: [`${w.src}@build`] } },
      needs: { [`${w.src}@build`]: [`${w.src}@test`] },
      global: [],
      projects: { hub: { remote: 'me/hub', use: ['skills/wiki'] }, shop: { remote: 'me/shop', use: ['dev'] } },
    };
    for (const name of ['build', 'test']) fs.rmSync(path.join(w.lib, 'skills', name), { recursive: true, force: true });
    change?.(old);
    write(path.join(w.lib, 'skills.json'), JSON.stringify(old));
    write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ version: 3, sources: { [w.src]: first }, before: {}, skills: {}, placed: {} }));
    return old;
  };
  // What a project's own Git would hold: the edit is made and committed on main.
  w.edit = (dir, name, body) => {
    skill(w.at(dir, name), body);
    commit(dir);
  };
  w.library = key => read(path.join(w.lib, 'skills', key, 'SKILL.md'));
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
  // An empty repository somewhere else, in place of GitHub. files() – what lies there: path → text.
  w.remote = (name = 'public', branch = 'main') => {
    const dir = path.join(root, 'remote', `${name}.git`);
    fs.mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-q', '--bare', '-b', branch);
    const list = () => git(dir, 'ls-tree', '-r', '--name-only', 'HEAD').split('\n');
    return {
      dir,
      to: pathToFileURL(dir).href,
      list,
      read: file => git(dir, 'show', `HEAD:${file}`),
      log: () => git(dir, 'log', '--format=%s').split('\n').filter(Boolean),
      git: (...args) => git(dir, ...args),
      // Somebody else changes the repository.
      change(edit) {
        const at = fs.mkdtempSync(path.join(root, 'clone-'));
        git(at, 'clone', '-q', pathToFileURL(dir).href, '.');
        edit(at);
        commit(at);
        git(at, 'push', '-q', 'origin', 'HEAD');
      },
    };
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
export const MIT = mit(2020, 'Ann Author');

// The order of the pack "team": ten steps, two routes, conditions, ways back and one way past. test stays out of it.
const said = (en, ru) => ({ en, ru });
export const FLOW = {
  format: 1,
  routes: [
    { id: 'full', name: said('Full', 'Полный'), about: said('everything that is not small', 'всё, что не маленькая правка') },
    { id: 'small', name: said('Small', 'Малый'), about: said('one place, without a new rule for people', 'одно место, без нового правила для людей') },
  ],
  steps: [
    { id: 'talk', name: said('Agree on what will change', 'Договориться, что изменится'), who: 'person', if: said('it is not decided yet', 'это ещё не решено') },
    { id: 'task', name: said('Write the task down', 'Записать задачу'), who: 'agent', skills: ['wiki'] },
    { id: 'build', name: said('Write a test, then the code', 'Написать тест, потом код'), who: 'agent', skills: ['build'] },
    { id: 'look', name: said('Walk the changed path once', 'Пройти изменённый путь один раз'), who: 'agent' },
    { id: 'review', name: said('Read the code with fresh eyes', 'Прочитать код свежим взглядом'), who: 'subagent', skills: ['wiki', 'build'], routes: ['full'], back: { to: 'build', when: said('a mistake is found', 'нашлась ошибка') } },
    { id: 'checks', name: said('Wait for green checks', 'Дождаться зелёных проверок'), who: 'agent', next: { to: 'word', when: said('only a text has changed', 'менялся только текст') }, back: { to: 'build', when: said('a check is red', 'проверка красная') } },
    { id: 'verify', name: said('Try it in the running program', 'Попробовать в работающей программе'), who: 'subagent', skills: ['wiki'], if: said('the change reaches the program', 'изменение доходит до программы'), back: { to: 'build', when: said('something does not work', 'что-то не работает') } },
    { id: 'gate', name: said('Decide whether you are needed', 'Решить, нужен ли ты'), who: 'subagent', routes: ['full'] },
    { id: 'word', name: said('Say “merge it”', 'Сказать «вливай»'), who: 'person', back: { to: 'task', when: said('you want it another way', 'нужно иначе') } },
    { id: 'release', name: said('Release and look where people use it', 'Выпустить и посмотреть там, где этим пользуются'), who: 'agent', skills: ['wiki'] },
  ],
};
// A flow as a person writes it: a step in a line.
export const flowText = flow => `{\n  "format": ${flow.format},\n  "routes": [\n${(flow.routes ?? []).map(r => `    ${JSON.stringify(r)}`).join(',\n')}\n  ],\n  "steps": [\n${flow.steps.map(s => `    ${JSON.stringify(s)}`).join(',\n')}\n  ]\n}\n`;


// The pack "team": wiki is the person's own, build belongs to the author and needs test.
// The author has a public address: a skill from a folder of this computer is not let into a published pack.
export function team(t, options) {
  const w = world(t, options);
  write(path.join(w.author, 'LICENSE'), MIT);
  const now = commit(w.author);
  w.github['ann/skills'] = w.src;
  w.src = 'ann/skills';
  const lock = w.lock();
  lock.sources = { [w.src]: now };
  for (const name of ['build', 'test']) {
    const at = path.join(w.lib, 'skills', name);
    write(path.join(at, 'LICENSE'), MIT);
    Object.assign(lock.origins[name], { from: `${w.src}@${name}`, commit: now, base: hash(at) });
  }
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  w.settings.packs.team = { when: 'a team writes code', skills: ['wiki', 'build', 'test'] };
  w.save();
  w.flow = (flow = FLOW) => write(path.join(w.lib, 'packs/team/flow.json'), typeof flow === 'string' ? flow : flowText(flow));
  w.pub = (...args) => w.skl(['pack', 'publish', 'team', ...args]);
  w.stop = (...args) => w.skl(['pack', 'publish', 'team', ...args], 1);
  w.wiki = text => skill(path.join(w.lib, 'skills/wiki'), text);
  w.mark = () => w.json().packs.team.publish;
  return w;
}
// A small GitHub: Git goes to a folder in place of https://github.com, and "gh" answers the way the real one does.
export function fakeGithub(w, { login = true } = {}) {
  const home = path.join(w.root, 'github');
  const bin = path.join(w.root, 'bin');
  write(path.join(w.root, 'gitconfig'), `[url "file://${home}/"]\n\tinsteadOf = https://github.com/\n`);
  Object.assign(w.vars, { GIT_CONFIG_GLOBAL: path.join(w.root, 'gitconfig') });
  write(path.join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const [area, action, name, ...rest] = process.argv.slice(2);
const die = (code, text) => (console.error(text), process.exit(code));
if (!${login}) die(4, 'To get started with GitHub CLI, please run:  gh auth login');
const dir = path.join(${JSON.stringify(home)}, name + '.git');
if (area === 'repo' && action === 'view') {
  if (!fs.existsSync(dir)) die(1, "GraphQL: Could not resolve to a Repository with the name '" + name + "'. (repository)");
  console.log(JSON.stringify({ visibility: fs.readFileSync(path.join(dir, 'visibility'), 'utf8') }));
} else if (area === 'repo' && action === 'create') {
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', dir]);
  fs.writeFileSync(path.join(dir, 'visibility'), rest.includes('--private') ? 'PRIVATE' : 'PUBLIC');
} else die(1, 'unknown command');
`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  w.path = `${bin}${path.delimiter}${process.env.PATH}`;
  return { dir: name => path.join(home, `${name}.git`) };
}
export { assert, fs, path };
