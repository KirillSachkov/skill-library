// The library can be taken off a computer and come back: the agents keep their skills, then everything is as before.
import test from 'node:test';
import { assert, commit, fs, git, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;

// Everything the agents see: files with their text, links with where they lead.
function seen(...roots) {
  const out = {};
  const walk = (dir, base) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const at = path.join(dir, name);
      if (name === '.git') continue;
      const s = fs.lstatSync(at);
      if (s.isSymbolicLink()) out[path.join(base, name)] = `-> ${fs.existsSync(at) ? path.relative(path.dirname(roots[0]), fs.realpathSync(at)) : 'nowhere'}`;
      else if (s.isDirectory()) walk(at, path.join(base, name));
      else out[path.join(base, name)] = read(at);
    }
  };
  for (const r of roots) walk(r, path.basename(r));
  return out;
}

const DEAD = '-> nowhere';

// A library in use: skills everywhere and in projects, a pack, choices of agents and mode, a folder for a server.
function inUse(t) {
  const w = world(t, { library: 'own' });
  const lib = path.join(w.user, 'skill-library');
  fs.renameSync(w.lib, lib);
  Object.assign(w, { lib });
  skill(path.join(lib, 'skills', 'solo'));
  w.settings = {
    ...w.settings,
    global: ['wiki'],
    projects: { hub: { remote: 'me/hub', skills: ['solo'] }, shop: { remote: 'me/shop', skills: ['pack:dev'] }, site: { remote: 'me/site', skills: [] } },
  };
  w.device = { ...w.device, library: lib, skip: ['site'] };
  w.save();
  w.saveDevice();
  w.skl(['get', `${w.src}@plan`]);
  w.skl(['add', 'global', `${w.src}@plan`, '--apply']);
  w.ready();
  w.skl(['mode', 'plan', 'name', '--apply']);
  w.skl(['only', 'solo', 'claude-code', '--apply']);
  // Git for Windows saves a link in the library as a folder, and a clone needs a sync there.
  if (process.platform !== 'win32') {
    fs.mkdirSync(path.join(lib, 'server'));
    w.skl(['add', path.join(lib, 'server'), 'wiki', '--flat', '--apply']);
  }
  w.skl(['sync', '--apply']);
  w.skl(['status', '--check']);
  w.cloud = repository(path.join(w.root, 'cloud'));
  git(w.cloud, 'config', 'receive.denyCurrentBranch', 'ignore');
  w.address = `file://${w.cloud}`;
  commit(lib);
  git(lib, 'remote', 'add', 'origin', w.address);
  git(lib, 'push', '-q', '-u', 'origin', 'main');
  w.outside = () => Object.fromEntries(Object.entries(seen(w.user, w.hub, w.shop)).filter(([at]) => !at.startsWith(path.join('user', 'skill-library'))));
  w.computer = () => JSON.parse(read(path.join(w.config, 'device.json')));
  const before = w.outside();
  const computer = w.computer();
  w.everythingIsBack = () => {
    deepEqual(w.outside(), before);
    deepEqual(w.computer(), computer);
    w.skl(['status', '--check']);
    match(w.skl(['sync']), /Nothing to change/);
    equal(git(lib, 'status', '--porcelain'), '');
  };
  // The skills are in place and lead nowhere outside themselves.
  w.agentsStillSee = () => {
    ok(!Object.values(w.outside()).some(v => v === DEAD || v.includes('skill-library')));
    for (const [dir, name] of [[w.user, 'wiki'], [w.user, 'plan'], [w.shop, 'build'], [w.shop, 'test']]) match(w.installed(dir, name), /v1/);
    match(read(path.join(w.claude(w.hub, 'solo'), 'SKILL.md')), /v1/);
  };
  return w;
}

test('leave and come back to the same folder', t => {
  const w = inUse(t);
  match(w.skl(['leave', '--apply']), /skl connect ~\/skill-library/);
  w.agentsStillSee();
  match(w.skl(['status'], 2), /skl connect ~\/skill-library/);
  w.skl(['connect', w.lib, '--apply']);
  w.everythingIsBack();
});

test('leave, delete the folder and come back from the repository', t => {
  const w = inUse(t);
  doesNotMatch(w.skl(['leave', '--apply']), /Do not delete/);
  fs.rmSync(w.lib, { recursive: true });
  w.agentsStillSee();
  ok(w.skl(['status'], 2).includes(`skl connect ${w.address}`));
  w.skl(['connect', w.address, '--apply']);
  w.everythingIsBack();
});

test('the folder deleted without leave comes back from the repository', t => {
  const w = inUse(t);
  fs.rmSync(w.lib, { recursive: true });
  match(w.skl(['status'], 2), /skl connect <repository>/);
  match(w.skl(['init']), /new, empty library[\s\S]*skl connect <repository>/);
  w.skl(['connect', w.address, '--apply']);
  w.everythingIsBack();
});

test('the folder and the settings of the computer deleted, everything comes back', t => {
  const w = inUse(t);
  const before = w.outside();
  fs.rmSync(w.lib, { recursive: true });
  fs.rmSync(w.config, { recursive: true });
  w.skl(['connect', w.address, '--agents', 'codex,claude-code', '--projects', path.join(w.root, 'work'), '--apply']);
  deepEqual(w.outside(), before);
  w.skl(['status', '--check']);
});

test('another library for a while, then the former one', t => {
  const w = inUse(t);
  w.skl(['leave', '--apply']);
  fs.renameSync(w.lib, `${w.lib}-old`);
  match(w.skl(['init', w.lib, '--apply']), /new, empty library[\s\S]*Agents: Codex, Claude Code/);
  deepEqual(w.json().projects, {});
  w.skl(['adopt', 'global', 'wiki', '--apply']);
  // The marks the former library left in a project mean nothing here: its skills are simply new.
  commit(w.shop);
  const skills = fs.readdirSync(path.join(w.shop, '.agents/skills')).filter(n => n !== 'wiki').sort();
  match(w.skl(['add', w.shop, '--apply']), /new, the library does not have it yet/);
  w.skl(['sync', '--apply']);
  deepEqual(w.use('shop').filter(n => n !== 'wiki').sort(), skills);
  w.skl(['status', '--check']);
  match(w.skl(['leave', '--apply']), /exists only here/);
  fs.renameSync(w.lib, `${w.lib}-new`);
  fs.renameSync(`${w.lib}-old`, w.lib);
  w.skl(['connect', w.lib, '--apply']);
  w.everythingIsBack();
});

test('a project taken off the list by hand and added again keeps its skills and its own version', t => {
  const w = inUse(t);
  w.skl(['variant', 'build', 'shop', '--apply']);
  w.skl(['sync', '--apply']);
  const settings = w.json();
  delete settings.projects.shop;
  write(path.join(w.lib, 'skills.json'), JSON.stringify(settings));
  match(w.skl(['add', w.shop, '--apply']), /shop/);
  // test comes with build, which needs it.
  deepEqual(w.use('shop'), ['build@shop']);
  w.skl(['status', 'shop', '--check']);
});

test('a skill edited while the library was away is not overwritten', t => {
  const w = inUse(t);
  w.skl(['leave', '--apply']);
  const file = path.join(w.at(w.user, 'wiki'), 'SKILL.md');
  write(file, 'edited');
  match(w.skl(['connect', w.lib, '--apply'], 1), /wiki\s+another skill with the same name/);
  equal(read(file), 'edited');
});
