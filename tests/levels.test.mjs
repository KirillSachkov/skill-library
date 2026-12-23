// Levels, packs with one name, projects and the state of their folders.
import test from 'node:test';
import { assert, commit, exists, fs, git, isLink, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;

test('the same skill installed by its owner stays', t => {
  const w = world(t);
  w.ready();
  fs.cpSync(w.at(w.shop, 'test'), w.claude(w.user, 'test'), { recursive: true });
  doesNotMatch(w.skl(['sync', '--apply']), /remove/);
  ok(exists(w.claude(w.user, 'test')));
});

test('an edit on the Claude side survives a removal and a broken link', { skip: process.platform === 'win32' }, t => {
  const w = world(t);
  w.ready();
  for (const name of ['build', 'test']) {
    fs.unlinkSync(w.claude(w.shop, name));
    skill(w.claude(w.shop, name), 'edited for Claude');
  }
  fs.rmSync(w.at(w.shop, 'test'), { recursive: true });
  fs.symlinkSync('nowhere', w.at(w.shop, 'test'));
  match(w.skl(['sync', '--apply'], 1), /leave alone/);
  w.settings.projects.shop.use = [];
  w.save();
  w.skl(['sync', '--apply'], 1);
  for (const name of ['build', 'test']) match(read(path.join(w.claude(w.shop, name), 'SKILL.md')), /edited for Claude/);
});

test('a skills folder that leads into the library never loses the originals', { skip: process.platform === 'win32' }, t => {
  const w = world(t);
  fs.mkdirSync(path.join(w.user, '.claude'));
  fs.symlinkSync(path.join(w.lib, 'own'), path.join(w.user, '.claude/skills'));
  for (const global of [['own/wiki'], []]) {
    w.settings.global = global;
    w.save();
    w.skl(['sync', 'global', '--apply'], global.length ? 1 : 0);
    match(read(path.join(w.lib, 'own/wiki/SKILL.md')), /v1/);
    ok(!isLink(path.join(w.lib, 'own/wiki')));
  }
});

test('links inside a skill do not break the answer', { skip: process.platform === 'win32' }, t => {
  const w = world(t);
  skill(w.at(w.user, 'stranger'));
  fs.symlinkSync(w.root, path.join(w.at(w.user, 'stranger'), 'lib'));
  fs.symlinkSync('nowhere', path.join(w.at(w.user, 'stranger'), 'gone'));
  match(w.skl(['status', 'global']), /stranger/);
});

test('a link that Git wrote as text is repaired', t => {
  const w = world(t);
  w.ready();
  fs.rmSync(w.claude(w.shop, 'build'), { recursive: true });
  write(w.claude(w.shop, 'build'), '../../.agents/skills/build');
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'build'), /build v1/);
});

test('a repository that is one skill', t => {
  const w = world(t);
  write(path.join(w.author, 'SKILL.md'), '---\nname: solo\ndescription: one\n---\n');
  commit(w.author);
  w.settings.projects.shop.use = [`${w.src}@solo`];
  w.save();
  match(w.skl(['get', `${w.src}@solo`]), /solo/);
  w.skl(['sync', '--apply']);
  ok(exists(w.at(w.shop, 'solo')) && !exists(path.join(w.at(w.shop, 'solo'), '.git')));
});

test('a project skill hidden from Claude Code is reported', t => {
  const w = world(t);
  skill(w.at(w.shop, 'answers'));
  match(w.skl(['status', 'shop']), /not visible to Claude Code/);
  skill(w.claude(w.hub, 'only-claude'));
  match(w.skl(['status', 'hub']), /not visible to Codex/);
});

test('a project copy waits for the global one', t => {
  const w = world(t);
  w.ready();
  w.settings.global = [`${w.src}@test`];
  w.save();
  match(w.skl(['status', 'shop', '--check'], 1), /not installed yet/);
  w.skl(['sync', 'shop', '--apply']);
  match(w.installed(w.shop, 'test'), /test v1/);
  w.skl(['sync', '--apply']);
  ok(!exists(w.at(w.shop, 'test')));
  w.skl(['status', '--check']);
});

test('a matching copy is taken under control and later removed', t => {
  const w = world(t);
  w.ready();
  const lock = w.lock();
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...lock, placed: {}, skills: {} }));
  w.skl(['status', 'shop', '--check']);
  w.skl(['sync', '--apply']);
  w.settings.projects.shop.use = [];
  w.save();
  w.skl(['sync', '--apply']);
  ok(!exists(w.at(w.shop, 'build')));
});

test('a clone with history is never removed', t => {
  const w = world(t);
  w.ready();
  repository(w.at(w.shop, 'build'));
  w.settings.projects.shop.use = [];
  w.save();
  w.skl(['sync', '--apply'], 1);
  ok(exists(path.join(w.at(w.shop, 'build'), '.git')));
});

test('a project copy stays while Claude has another global skill of that name', t => {
  const w = world(t);
  w.ready();
  skill(w.claude(w.user, 'test'), 'not mine');
  w.settings.global = [`${w.src}@test`];
  w.save();
  w.skl(['sync', '--apply'], 1);
  match(w.installed(w.shop, 'test'), /test v1/);
  w.skl(['status', 'shop', '--check'], 1);
});

test('manage: false – the project is shown and never changed', t => {
  const w = world(t);
  w.ready();
  w.settings.projects.shop = { use: [], manage: false };
  w.save();
  w.skl(['sync', '--apply']);
  ok(exists(w.at(w.shop, 'build')));
  match(w.skl(['status', 'shop', '--check']), /build/);
  match(w.skl(['add', 'shop', 'dev', '--apply'], 2), /not|untouched/);
});

test('a small note in place of a skill survives', t => {
  const w = world(t);
  w.skl(['get', `${w.src}@build`]);
  write(w.at(w.shop, 'build'), 'my note');
  w.skl(['sync', '--apply'], 1);
  equal(read(w.at(w.shop, 'build')), 'my note');
});

test('two packs with one name stop only that skill until one is chosen', t => {
  const w = world(t);
  const rival = w.rival();
  w.settings.packs.second = { when: 'x', skills: [rival] };
  w.settings.projects.shop.use = ['dev', 'second'];
  w.save();
  w.skl(['get', `${w.src}@build`]);
  w.skl(['get', rival]);
  match(w.skl(['sync', '--apply'], 1), /name conflict/);
  ok(!exists(w.at(w.shop, 'build')));
  match(w.installed(w.shop, 'test'), /test v1/);
  w.skl(['settle', 'shop', 'build', '--keep', `${w.src}@build`, '--apply']);
  deepEqual(w.use('shop'), ['dev', 'second', `-${rival}`]);
  match(w.installed(w.shop, 'build'), /build v1/);
  w.skl(['status', '--check']);
});

