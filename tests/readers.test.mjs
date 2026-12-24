// Which agents get a skill, folders of agents that live elsewhere, and libraries of earlier versions.
import { test } from 'node:test';
import { assert, exists, fs, git, isLink, path, read, skill, world } from './world.mjs';

const { equal, deepEqual, match, ok } = assert;
const windows = process.platform === 'win32';
const text = dir => read(path.join(dir, 'SKILL.md'));

test('only: a skill for one agent leaves the shared folder and comes back', t => {
  const w = world(t);
  w.ready();
  match(w.skl(['only', 'build', 'claude-code']), /for Claude Code[\s\S]*install {2}build/);
  ok(exists(w.at(w.shop, 'build')), 'the plan writes nothing');
  w.skl(['only', 'build', 'claude-code', '--apply']);
  ok(!exists(w.at(w.shop, 'build')));
  ok(!isLink(w.claude(w.shop, 'build')));
  match(text(w.claude(w.shop, 'build')), /build v1/);
  match(w.installed(w.shop, 'test'), /test v1/);
  w.skl(['status', '--check']);

  // A new version reaches the same single place.
  w.publish('build', 'build v2');
  w.skl(['update']);
  w.skl(['update', '--apply']);
  w.skl(['sync', '--apply']);
  match(text(w.claude(w.shop, 'build')), /build v2/);
  ok(!exists(w.at(w.shop, 'build')));

  w.skl(['only', 'build', 'codex', '--apply']);
  match(text(w.at(w.shop, 'build')), /build v2/);
  ok(!exists(w.claude(w.shop, 'build')));
  deepEqual(w.json().only, { build: ['shared'] });
  w.skl(['only', 'build', 'all', '--apply']);
  match(w.installed(w.shop, 'build'), /build v2/);
  equal(w.json().only, undefined);
  w.skl(['status', '--check']);
});

test('only: your own global skill is a link for the chosen agent, undo brings the others back', t => {
  const w = world(t);
  w.settings.projects.hub.skills = [];
  w.settings.global = ['wiki'];
  w.save();
  w.ready();
  // As on Windows, where the agent's link leads through the shared folder.
  fs.unlinkSync(w.claude(w.user, 'wiki'));
  fs.symlinkSync(w.at(w.user, 'wiki'), w.claude(w.user, 'wiki'), 'junction');
  w.skl(['only', 'wiki', 'claude-code', '--apply']);
  ok(!exists(w.at(w.user, 'wiki')));
  equal(fs.realpathSync(w.claude(w.user, 'wiki')), path.join(w.lib, 'skills', 'wiki'));
  w.skl(['status', '--check']);
  w.skl(['undo', '--apply']);
  w.skl(['sync', '--apply']);
  equal(fs.realpathSync(w.at(w.user, 'wiki')), path.join(w.lib, 'skills', 'wiki'));
  ok(exists(w.claude(w.user, 'wiki')));
  w.skl(['status', '--check']);
});

test('only: agents that read one folder are named together, an edited copy is not lost', t => {
  const w = world(t);
  w.device.agents = ['codex', 'cursor', 'claude-code'];
  w.saveDevice();
  w.ready();
  match(w.skl(['only', 'build', 'codex']), /Codex, Cursor read one folder/);
  w.skl(['only', 'build', 'nobody'], 2);
  match(w.skl(['only', 'build', 'codex', '--json']), /"shared"/);
  fs.appendFileSync(path.join(w.at(w.shop, 'build'), 'SKILL.md'), 'mine\n');
  w.skl(['only', 'build', 'claude-code', '--apply']);
  match(text(w.at(w.shop, 'build')), /mine/);
});

test('only: agents that this computer does not have need nothing here', t => {
  const w = world(t);
  w.settings.only = { build: ['kode'] };
  w.save();
  w.skl(['sync', '--apply']);
  ok(!exists(w.at(w.shop, 'build')));
  ok(!exists(w.claude(w.shop, 'build')));
  w.skl(['status', '--check']);
});

test('only: one linked folder for all agents asks for a decision', { skip: windows }, t => {
  const w = world(t);
  fs.mkdirSync(path.join(w.shop, '.agents', 'skills'), { recursive: true });
  fs.mkdirSync(path.join(w.shop, '.claude'));
  fs.symlinkSync('../.agents/skills', path.join(w.shop, '.claude', 'skills'));
  w.ready();
  match(w.skl(['only', 'build', 'claude-code', '--apply'], 1), /ordinary folder/);
  match(text(w.at(w.shop, 'build')), /build v1/);
});

test('only: the choice follows a new name, goes to the trash and returns', t => {
  const w = world(t);
  w.ready();
  w.skl(['only', 'wiki', 'claude-code', '--apply']);
  w.skl(['rename', 'wiki', 'notes', '--apply']);
  deepEqual(w.json().only, { notes: ['claude-code'] });
  w.skl(['remove', 'notes', '--apply']);
  equal(w.json().only, undefined);
  w.skl(['restore', 'notes', '--apply']);
  deepEqual(w.json().only, { notes: ['claude-code'] });
  w.skl(['status', '--check']);
});

test('a flat folder in the library holds links to your skills and its own ones', t => {
  const w = world(t);
  w.settings.global = ['wiki'];
  w.settings.projects.hub.skills = [];
  w.save();
  w.ready();
  const bot = path.join(w.lib, 'server');
  skill(path.join(bot, 'reboot'));
  w.skl(['get', `${w.src}@plan`]);
  w.skl(['add', bot, 'wiki', `${w.src}@plan`, '--flat', '--name', 'Bot', '--apply']);
  deepEqual(w.json().projects.Bot, { flat: 'server', skills: ['wiki', 'plan', 'reboot'] });
  equal(fs.realpathSync(path.join(bot, 'reboot')), path.join(w.lib, 'skills', 'reboot'));
  // The global copy of this computer does not count: the agent lives elsewhere.
  equal(fs.realpathSync(path.join(bot, 'wiki')), path.join(w.lib, 'skills', 'wiki'));
  if (!windows) equal(fs.readlinkSync(path.join(bot, 'wiki')), '../skills/wiki');
  match(text(path.join(bot, 'plan')), /plan v1/);
  ok(!exists(path.join(bot, '.agents')) && !exists(path.join(bot, '.claude')));
  w.skl(['status', '--check']);

  w.publish('plan', 'plan v2');
  w.skl(['update']);
  w.skl(['update', '--apply']);
  w.skl(['sync', '--apply']);
  match(text(path.join(bot, 'plan')), /plan v2/);

  // A skill that the agent wrote itself comes to the library, and any project can have it.
  skill(path.join(bot, 'learned'));
  match(w.skl(['sync', '--apply']), /Into the library[\s\S]*learned +from Bot/);
  w.skl(['add', 'shop', 'learned', '--apply']);
  ok(exists(w.at(w.shop, 'learned')));
  w.skl(['drop', 'Bot', 'wiki', 'plan', '--apply']);
  ok(!exists(path.join(bot, 'wiki')) && !exists(path.join(bot, 'plan')) && exists(path.join(bot, 'reboot')));
  ok(exists(path.join(w.lib, 'skills', 'wiki', 'SKILL.md')));
  w.skl(['status', '--check']);
});

test('a flat folder outside the library gets copies, skills/ cannot be one', t => {
  const w = world(t);
  const bot = path.join(w.user, 'bot-skills');
  fs.mkdirSync(bot);
  w.skl(['add', bot, 'wiki', '--flat', '--apply']);
  deepEqual(w.json().projects['bot-skills'], { flat: '~/bot-skills', skills: ['wiki'] });
  ok(!isLink(path.join(bot, 'wiki')));
  w.skl(['add', path.join(w.lib, 'skills'), '--flat', '--apply'], 2);
  w.skl(['add', path.join(w.root, 'author'), '--flat', '--apply'], 2);
});

test('save takes the new skills of a flat folder in the library, and no other new files', t => {
  const w = world(t);
  git(w.lib, 'init', '-q');
  git(w.lib, 'add', '-A');
  git(w.lib, 'commit', '-qm', 'start');
  const bot = path.join(w.lib, 'сервер один');
  skill(path.join(bot, 'reboot'));
  skill(path.join(w.lib, 'server-old', 'reboot'));
  w.skl(['add', bot, 'wiki', '--flat', '--apply']);
  match(w.skl(['save']), /skills\/reboot\/SKILL\.md[\s\S]*сервер один\/reboot/);
  w.skl(['save', '--apply']);
  equal(git(w.lib, 'status', '--porcelain'), '?? server-old/');
});

test('leaving the program keeps the flat folder of the library', t => {
  const w = world(t);
  const bot = path.join(w.lib, 'server');
  fs.mkdirSync(bot);
  w.skl(['add', bot, 'wiki', '--flat', '--apply']);
  w.skl(['leave', '--apply']);
  equal(fs.realpathSync(path.join(bot, 'wiki')), path.join(w.lib, 'skills', 'wiki'));
});

test('view-only places and titles of earlier versions go, files stay', t => {
  const w = world(t);
  w.ready();
  w.third(old => {
    old.projects.shop = { use: [], manage: false };
    old.shown = { Server: ['server'] };
    old.projects.hub.title = 'Main';
    old.packs.dev.title = 'Code';
  });
  w.skl(['use', '--apply']);
  w.skl(['sync', '--apply']);
  ok(exists(w.at(w.shop, 'build')));
  match(w.skl(['status', 'shop'], 2), /no target shop/);
  deepEqual([Object.keys(w.json().projects), w.json().shown], [['hub'], undefined]);
  deepEqual([w.json().projects.hub.title, w.json().packs.dev.title], [undefined, undefined]);
});
