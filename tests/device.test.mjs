// This computer: creating, connecting, moving and leaving a library; the questions to the agents.
import test from 'node:test';
import { assert, commit, exists, fs, git, isLink, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;
const posix = { skip: process.platform === 'win32' };

test('init creates a library, installs one skill and touches nothing else', t => {
  const w = world(t);
  fs.rmSync(w.config, { recursive: true });
  fs.mkdirSync(path.join(w.user, '.claude'));
  skill(w.claude(w.user, 'mine'), 'before');
  match(w.skl(['status'], 2), /skl init/);
  match(w.skl(['init', '--agents', 'claude-code']), /leaves them alone \(1\)[\s\S]*mine/);
  ok(!exists(path.join(w.user, 'skill-library')));
  doesNotMatch(w.skl(['init', '--agents', 'claude-code,codex', '--apply']), /former/);
  const lib = path.join(w.user, 'skill-library');
  deepEqual(Object.keys(JSON.parse(read(path.join(lib, 'skills.json')))), ['version', 'global', 'packs', 'projects']);
  equal(fs.realpathSync(w.at(w.user, 'skill-library')), path.join(lib, 'skills/skill-library'));
  match(read(path.join(w.claude(w.user, 'mine'), 'SKILL.md')), /before/);
  ok(exists(path.join(lib, '.git')));
  w.skl(['status', '--check']);
  match(w.skl(['init'], 2), /already uses/);
  // What was there before can be taken in.
  w.skl(['adopt', 'global', 'mine', '--apply']);
  ok(isLink(w.claude(w.user, 'mine')));
  match(read(path.join(lib, 'skills/mine/SKILL.md')), /before/);
});

test('init refuses a folder with files and an unknown agent', t => {
  const w = world(t);
  fs.rmSync(w.config, { recursive: true });
  match(w.skl(['init', w.shop.replace('shop', 'hub'), '--apply'], 2), /not empty/);
  match(w.skl(['init', path.join(w.root, 'x'), '--agents', 'nobody', '--apply'], 2), /Unknown agent/);
});

test('a second computer gets the same set, and what was removed on the first goes there too', t => {
  const w = world(t, { library: 'own' });
  w.settings.global = [`${w.src}@test`, 'skills/wiki'];
  w.settings.projects = { shop: { remote: 'me/shop', use: ['dev'] }, site: { remote: 'me/site', use: [] } };
  w.device.projects = { shop: w.shop, site: w.site };
  w.save();
  w.saveDevice();
  w.ready();
  const bare = repository(path.join(w.root, 'cloud'));
  git(bare, 'config', 'receive.denyCurrentBranch', 'ignore');
  commit(w.lib);
  git(w.lib, 'remote', 'add', 'origin', bare);
  git(w.lib, 'push', '-q', '-u', 'origin', 'main');

  const second = { ...w, user: path.join(w.root, 'user2'), config: path.join(w.root, 'config2') };
  const env = w.env;
  const as = who => (w.env = () => ({ ...env(), SKL_HOME: who.user, SKL_CONFIG_DIR: who.config }));
  fs.mkdirSync(second.user);
  const shop2 = repository(path.join(w.root, 'elsewhere/code/shop'), 'git@github.com:Me/shop.git');
  as(second);
  match(w.skl(['connect', `file://${bare}`, '--agents', 'codex,claude-code', '--projects', path.join(w.root, 'elsewhere'), '--apply']), /Not found: site/);
  match(w.installed(second.user, 'test'), /test v1/);
  ok(isLink(w.at(second.user, 'wiki')));
  ok(!exists(path.join(shop2, '.agents')));
  w.skl(['sync', '--apply']);
  match(w.installed(shop2, 'build'), /build v1/);
  equal(git(path.join(second.user, 'skill-library'), 'diff'), '');

  as(w);
  w.skl(['drop', 'global', 'test', '--apply']);
  match(w.skl(['save']), /skills\.json/);
  write(path.join(w.lib, 'notes.txt'), 'private');
  write(path.join(w.lib, 'AGENTS.md'), 'v1');
  git(w.lib, 'add', 'AGENTS.md');
  w.skl(['save', '--apply']);
  equal(git(w.lib, 'status', '--porcelain'), '?? notes.txt');
  as(second);
  match(w.skl(['pull']), /remove\s+test/);
  w.skl(['sync', '--apply']);
  ok(!exists(w.at(second.user, 'test')) && !isLink(w.claude(second.user, 'test')));
});

test('a library inside a project is saved by that project', t => {
  const w = world(t);
  match(w.skl(['save', '--apply'], 2), /lives inside hub/);
  match(w.skl(['pull'], 2), /lives inside hub/);
});

test('the library moves, and links follow it', t => {
  const w = world(t, { library: 'own' });
  w.settings = { ...w.settings, global: ['skills/wiki'], projects: {} };
  w.save();
  w.skl(['sync', '--apply']);
  const next = path.join(w.root, 'moved');
  fs.renameSync(w.lib, next);
  match(w.skl(['status'], 2), /folder is gone/);
  w.skl(['use', next, '--apply']);
  w.skl(['sync', '--apply']);
  equal(fs.realpathSync(w.at(w.user, 'wiki')), path.join(next, 'skills/wiki'));
});

test('a library leaves its project for a repository of its own', t => {
  const w = world(t);
  w.settings = { ...w.settings, global: ['skills/wiki'], projects: { ...w.settings.projects, hub: { use: ['skills/note'] } } };
  skill(path.join(w.lib, 'skills', 'note'));
  w.save();
  w.ready();
  ok(isLink(w.at(w.hub, 'note')));
  const next = path.join(w.root, 'moved');
  fs.cpSync(w.lib, next, { recursive: true });
  repository(next);
  // The old folder is still here, and the skill has changed since.
  skill(path.join(next, 'skills', 'wiki'), 'v2');
  w.skl(['use', next, '--apply']);
  w.skl(['sync', '--apply']);
  w.skl(['status', '--check']);
  equal(fs.realpathSync(w.at(w.user, 'wiki')), path.join(next, 'skills/wiki'));
  ok(!isLink(w.at(w.hub, 'note')) && exists(path.join(w.lib, 'skills/note/SKILL.md')));
});

test('format 1 is converted without a change in projects', t => {
  const w = world(t);
  w.ready();
  const old = { lang: 'en', agents: w.device.agents, packs: w.settings.packs, needs: w.settings.needs, global: [], projects: { '.': ['skills/wiki'], '../shop': ['dev'], '../site': [] }, untouched: ['../site'] };
  write(path.join(w.lib, 'skills.json'), JSON.stringify(old));
  const { version, ...lock } = w.lock();
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...lock, placed: { '.': ['wiki'], '../shop': ['build', 'test'] } }));
  fs.rmSync(w.config, { recursive: true });
  match(w.skl(['status', '--library', w.lib], 2), /skl use/);
  match(w.skl(['use', w.lib, '--apply']), /converted[\s\S]*Nothing to change/);
  w.skl(['status', '--check']);
  deepEqual(w.json().projects, { home: { remote: 'me/hub', use: ['skills/wiki'] }, shop: { remote: 'me/shop', use: ['dev'] } });
  deepEqual(w.lock().placed, { home: ['wiki'], shop: ['build', 'test'] });
});

test('leave turns links into copies, the agents see the same', t => {
  const w = world(t);
  w.settings.global = ['skills/wiki'];
  w.settings.projects.hub.use = [];
  w.save();
  w.ready();
  w.skl(['leave', '--apply']);
  ok(!isLink(w.at(w.user, 'wiki')));
  match(w.installed(w.user, 'wiki'), /v1/);
  match(w.installed(w.shop, 'build'), /build v1/);
  match(w.skl(['status'], 2), /taken off this computer/);
});

test('forget leaves the copies or takes them away', t => {
  const w = world(t);
  w.ready();
  w.skl(['forget', 'shop', '--apply']);
  equal(w.use('shop'), undefined);
  ok(exists(w.at(w.shop, 'build')));
  w.skl(['add', w.shop, 'dev', '--apply']);
  w.skl(['forget', 'shop', '--remove', '--apply']);
  ok(!exists(w.at(w.shop, 'build')));
});

test('sync --at works in another checkout of the project only', t => {
  const w = world(t);
  w.skl(['get', `${w.src}@build`]);
  const task = repository(path.join(w.root, 'task'), 'git@github.com:me/shop.git');
  w.skl(['sync', 'shop', '--at', task, '--apply']);
  ok(exists(w.at(task, 'build')) && !exists(w.at(w.shop, 'build')));
  match(w.skl(['sync', 'shop', '--at', w.site, '--apply'], 2), /not a checkout/);
});

test('traces of other installers are not agents, and dead links of others stay', posix, t => {
  const w = world(t);
  fs.rmSync(w.config, { recursive: true });
  write(path.join(w.user, '.junie', 'settings', 'cli.json'), '{}');
  skill(path.join(w.user, '.pi', 'agent', 'skills', 'other'));
  w.skl(['init', '--apply']);
  const { agents } = JSON.parse(read(path.join(w.config, 'device.json')));
  ok(agents.includes('junie') && !agents.includes('pi'));
  const dead = path.join(w.user, '.junie', 'skills', 'gone');
  fs.symlinkSync('../nowhere', dead);
  w.skl(['sync', '--apply']);
  ok(isLink(dead));
});

test('an agent with its own folder, a custom one and an unknown one', t => {
  const w = world(t);
  w.ready();
  w.skl(['agents', 'add', 'junie', '--apply']);
  ok(exists(path.join(w.shop, '.junie/skills/build/SKILL.md')));
  w.settings.folders = { mine: { global: '.mine/skills', project: '.mine/skills' } };
  w.save();
  w.skl(['agents', 'add', 'mine', '--apply']);
  ok(exists(path.join(w.shop, '.mine/skills/build/SKILL.md')));
  w.skl(['agents', 'add', 'nobody', '--apply'], 2);
  w.settings.folders.mine = '../outside';
  w.save();
  match(w.skl(['status'], 2), /inside the project/);
});

// Each client answers with the given list of skills.
function clients(w, claude, codex) {
  const bin = path.join(w.root, 'bin');
  const block = `<skills_instructions>\n${codex.map(n => `- ${n}: x (file: y)\n`).join('')}`;
  for (const [name, out] of [['claude', { subtype: 'init', skills: claude }], ['codex', [{ text: block }]]]) {
    write(path.join(bin, `${name}.out`), JSON.stringify(out));
    write(path.join(bin, name), `#!/bin/sh\ncat "${bin}/${name}.out"\n`);
    fs.chmodSync(path.join(bin, name), 0o755);
  }
  w.path = `${bin}${path.delimiter}${process.env.PATH}`;
}

test('agents tells what each client really sees', posix, t => {
  const w = world(t);
  w.ready();
  const say = (claude, codex, code) => (clients(w, claude, codex), w.skl(['agents', 'shop'], code));
  const all = say(['build', 'test'], ['build', 'test', 'pdf:pdf'], 0);
  match(all, /see everything/);
  match(all, /not managed here\n +Codex +pdf:pdf\n/);
  match(say(['build', 'test'], ['build'], 1), /DOES NOT SEE: test/);
  match(say(['build', 'test'], ['build', 'build', 'test'], 1), /sees twice: build/);
  match(say(['build', 'test'], [], 1), /not checked/);
  skill(w.at(w.site, 'ship'), 'v1', 'disable-model-invocation: true\n');
  w.settings.projects.site = { use: [] };
  w.device.projects.site = w.site;
  w.save();
  w.saveDevice();
  clients(w, ['ship'], ['pdf:pdf']);
  match(w.skl(['agents', 'site']), /by name only 1/);
});

test('a client that is still loading gets time', posix, t => {
  const w = world(t);
  w.device.agents = ['opencode'];
  w.saveDevice();
  w.ready();
  const bin = path.join(w.root, 'bin');
  const [late, early] = [['own', 'build', 'test'], ['own']].map(l => JSON.stringify({ data: l.map(id => ({ id })) }));
  write(path.join(bin, 'opencode'), `#!/bin/sh\necho x >> "${bin}/calls"\nif [ $(wc -l < "${bin}/calls") -gt 3 ]; then echo '${late}'; else echo '${early}'; fi\n`);
  fs.chmodSync(path.join(bin, 'opencode'), 0o755);
  w.path = `${bin}${path.delimiter}${process.env.PATH}`;
  match(w.skl(['agents', 'shop']), /see everything/);
});

test('messages follow the chosen language, mistakes stay short', t => {
  const w = world(t);
  w.lang = 'ru';
  match(w.skl(['status', 'hub']), /не установлен/);
  match(w.skl(['help']), /план/);
  w.lang = 'en';
  match(w.skl(['help']), /plan/);
  doesNotMatch(w.skl(['help']), /[А-Яа-я]/);
  for (const args of [['nope'], ['status', '--nope'], ['status', 'nowhere'], ['constructor'], ['sync', '--at']]) doesNotMatch(w.skl(args, 2), /at .*\.mjs/);
});
