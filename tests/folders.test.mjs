// What gets into the folders and what never leaves them.
import test from 'node:test';
import { assert, exists, fs, git, isLink, path, read, skill, world } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;

test('the plan writes nothing, the needed skill comes along', t => {
  const w = world(t);
  match(w.skl(['sync']), /This is the plan/);
  ok(!exists(path.join(w.shop, '.agents')));
  w.skl(['sync', 'shop', '--apply']);
  match(w.installed(w.shop, 'build'), /build v1/);
  match(w.installed(w.shop, 'test'), /test v1/);
  ok(!exists(w.at(w.shop, 'plan')));
  ok(!exists(path.join(w.hub, '.agents')));
});

test('a copy carries the license, --json and --check tell the truth', t => {
  const w = world(t);
  w.ready();
  equal(read(path.join(w.at(w.shop, 'build'), 'LICENSE')), 'MIT\n');
  const rows = Object.fromEntries(w.data(['status', 'shop']).targets[0].skills.map(s => [s.name, s]));
  deepEqual(Object.keys(rows), ['build', 'test']);
  deepEqual([rows.test.packs, rows.test.state], [['dev'], 'ok']);
  w.skl(['status', 'shop', '--check']);
  fs.rmSync(w.at(w.shop, 'test'), { recursive: true });
  w.skl(['status', 'shop', '--check'], 1);
});

test('your own skill is a link where the library lives and a copy elsewhere', t => {
  const w = world(t);
  w.settings.projects.shop.skills.push('wiki');
  w.save();
  w.ready();
  equal(fs.realpathSync(w.at(w.hub, 'wiki')), path.join(w.lib, 'skills', 'wiki'));
  ok(!isLink(w.at(w.shop, 'wiki')));
  match(w.skl(['status']), /Everything matches/);
  skill(path.join(w.lib, 'skills', 'wiki'), 'v2');
  match(w.installed(w.hub, 'wiki'), /v2/);
  match(w.skl(['status', 'shop']), /old version/);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'wiki'), /v2/);
});

test('the global level replaces a project copy and leaves strangers alone', t => {
  const w = world(t);
  w.ready();
  skill(w.claude(w.user, 'stranger'), 'not mine');
  skill(w.at(w.shop, 'answers'), 'only here');
  w.settings.global = ['test', 'wiki'];
  w.save();
  match(w.skl(['sync']), /not installed yet/);
  w.skl(['sync', 'global', '--apply']);
  match(w.skl(['status', 'shop']), /duplicate of a global skill/);
  w.skl(['sync', '--apply']);
  match(w.installed(w.user, 'test'), /test v1/);
  equal(fs.realpathSync(w.at(w.user, 'wiki')), path.join(w.lib, 'skills', 'wiki'));
  ok(!exists(w.at(w.shop, 'test')));
  ok(!isLink(w.at(w.hub, 'wiki')));
  ok(exists(path.join(w.lib, 'skills/wiki/SKILL.md')));
  ok(exists(path.join(w.claude(w.user, 'stranger'), 'SKILL.md')));
  match(w.skl(['status', 'shop']), /answers\s+changed here, waits for a commit/);
});

test('a skill off the list goes, its edited copy stays', t => {
  const w = world(t);
  w.ready();
  const edited = path.join(w.at(w.shop, 'build'), 'SKILL.md');
  fs.appendFileSync(edited, 'my edit\n');
  w.settings.projects.shop.skills = [];
  w.save();
  match(w.skl(['sync', '--apply'], 1), /leave alone/);
  ok(exists(edited));
  ok(!exists(w.at(w.shop, 'test')));
});

test('a new computer gets the same version, an absent project is not an error', t => {
  const w = world(t);
  w.ready();
  w.publish('build', 'build v2');
  fs.rmSync(path.join(w.shop, '.agents'), { recursive: true });
  fs.rmSync(path.join(w.shop, '.claude'), { recursive: true });
  fs.rmSync(path.join(w.root, 'cache'), { recursive: true });
  w.settings.projects.later = { remote: 'me/later', skills: ['pack:dev'] };
  w.save();
  w.skl(['sync', '--apply']);
  match(w.skl(['status']), /Not on this computer: later/);
  match(w.installed(w.shop, 'build'), /build v1/);
});

test('an installed version works without the network', t => {
  const w = world(t);
  w.ready();
  fs.renameSync(w.author, `${w.author}-gone`);
  fs.rmSync(path.join(w.shop, '.agents'), { recursive: true });
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'build'), /build v1/);
});

test('.claude/skills linked to .agents/skills', { skip: process.platform === 'win32' }, t => {
  const w = world(t);
  fs.mkdirSync(path.join(w.shop, '.agents/skills'), { recursive: true });
  fs.mkdirSync(path.join(w.shop, '.claude'));
  fs.symlinkSync('../.agents/skills', path.join(w.shop, '.claude/skills'));
  w.ready();
  ok(isLink(path.join(w.shop, '.claude/skills')));
  ok(!isLink(w.at(w.shop, 'build')));
  match(w.skl(['status']), /Everything matches/);
});
