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
  match(w.skl(['sync', '--apply']), /waits for a commit/);
  w.settings.projects.shop.skills = [];
  w.save();
  w.skl(['sync', '--apply'], 1);
  for (const name of ['build', 'test']) match(read(path.join(w.claude(w.shop, name), 'SKILL.md')), /edited for Claude/);
});

test('a skills folder that leads into the library never loses the originals', { skip: process.platform === 'win32' }, t => {
  const w = world(t);
  fs.mkdirSync(path.join(w.user, '.claude'));
  fs.symlinkSync(path.join(w.lib, 'skills'), path.join(w.user, '.claude/skills'));
  for (const global of [['wiki'], []]) {
    w.settings.global = global;
    w.save();
    w.skl(['sync', 'global', '--apply'], global.length ? 1 : 0);
    match(read(path.join(w.lib, 'skills/wiki/SKILL.md')), /v1/);
    ok(!isLink(path.join(w.lib, 'skills', 'wiki')));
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
  // The library knows an earlier commit of this repository.
  w.skl(['update']);
  w.skl(['update', '--apply']);
  match(w.skl(['get', `${w.src}@solo`]), /solo/);
  w.skl(['add', 'shop', `${w.src}@solo`, '--apply']);
  ok(exists(w.at(w.shop, 'solo')) && !exists(path.join(w.at(w.shop, 'solo'), '.git')));
});

test('a project copy waits for the global one', t => {
  const w = world(t);
  w.ready();
  w.settings.global = ['test'];
  w.save();
  match(w.skl(['status', 'shop', '--check'], 1), /not installed yet/);
  w.skl(['sync', 'shop', '--apply']);
  match(w.installed(w.shop, 'test'), /test v1/);
  w.skl(['sync', '--apply']);
  ok(!exists(w.at(w.shop, 'test')));
  w.skl(['status', '--check']);
});

test('a copy that is already right gets its mark and is later removed', t => {
  const w = world(t);
  w.ready();
  const marks = path.join(w.shop, '.agents/skills.lock.json');
  match(read(marks), /"build": \{ "from": "build", "version": "[0-9a-f]+" \}/);
  fs.rmSync(marks);
  w.skl(['status', 'shop', '--check']);
  match(w.skl(['sync']), /written down in: shop[\s\S]*This is the plan/);
  ok(!exists(marks), 'the plan writes nothing');
  w.skl(['sync', '--apply']);
  ok(exists(marks));
  w.settings.projects.shop.skills = [];
  w.save();
  w.skl(['sync', '--apply']);
  ok(!exists(w.at(w.shop, 'build')) && !exists(marks));
});

test('a clone with history is never removed', t => {
  const w = world(t);
  w.ready();
  repository(w.at(w.shop, 'build'));
  w.settings.projects.shop.skills = [];
  w.save();
  w.skl(['sync', '--apply'], 1);
  ok(exists(path.join(w.at(w.shop, 'build'), '.git')));
});

test('a project copy stays while Claude has another global skill of that name', t => {
  const w = world(t);
  w.ready();
  skill(w.claude(w.user, 'test'), 'not mine');
  w.settings.global = ['test'];
  w.save();
  w.skl(['sync', '--apply'], 1);
  match(w.installed(w.shop, 'test'), /test v1/);
  w.skl(['status', 'shop', '--check'], 1);
});

test('a small note in place of a skill survives', t => {
  const w = world(t);
  w.skl(['get', `${w.src}@build`]);
  write(w.at(w.shop, 'build'), 'my note');
  w.skl(['sync', '--apply'], 1);
  equal(read(w.at(w.shop, 'build')), 'my note');
});

test('two packs with two versions of a skill stop only that skill until one is chosen', t => {
  const w = world(t);
  skill(path.join(w.lib, 'skills', 'build@other'), 'other v1');
  w.settings.packs.second = { when: 'x', skills: ['build@other'] };
  w.settings.projects.shop.skills = ['pack:dev', 'pack:second'];
  w.save();
  match(w.skl(['sync', '--apply'], 1), /two versions of one skill: build \(dev\) and build@other \(second\)/);
  ok(!exists(w.at(w.shop, 'build')));
  match(w.installed(w.shop, 'test'), /test v1/);
  w.skl(['settle', 'shop', 'build', '--keep', 'build@other', '--apply']);
  deepEqual(w.use('shop'), ['pack:dev', 'pack:second', 'build@other']);
  match(w.installed(w.shop, 'build'), /other v1/);
  w.skl(['add', 'shop', 'build', '--apply']);
  deepEqual(w.use('shop'), ['pack:dev', 'pack:second', 'build']);
  match(w.installed(w.shop, 'build'), /build v1/);
  w.skl(['status', '--check']);
});
