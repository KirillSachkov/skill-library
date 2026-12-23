// What gets into the folders and what never leaves them.
import test from 'node:test';
import { assert, exists, fs, git, isLink, path, read, skill, world } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;

test('a skill nobody has read is not installed', t => {
  const w = world(t);
  match(w.skl(['sync', 'shop', '--apply'], 1), /read it first/);
  ok(!exists(path.join(w.shop, '.agents')));
});

test('the plan writes nothing, the needed skill comes along', t => {
  const w = world(t);
  match(w.skl(['get', `${w.src}@build`]), /build/);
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
  w.settings.projects.shop.use.push('skills/wiki');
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

test('a manual edit stops only that skill', t => {
  const w = world(t);
  w.ready();
  const edited = path.join(w.at(w.shop, 'build'), 'SKILL.md');
  fs.appendFileSync(edited, 'my edit\n');
  fs.rmSync(w.at(w.shop, 'test'), { recursive: true });
  match(w.skl(['sync', '--apply'], 1), /edited by hand/);
  match(read(edited), /my edit/);
  match(w.installed(w.shop, 'test'), /test v1/);
});

test('settle: the library version returns and the edit waits in the trash', t => {
  const w = world(t);
  w.ready();
  const edited = path.join(w.at(w.shop, 'build'), 'SKILL.md');
  fs.appendFileSync(edited, 'my edit\n');
  w.skl(['settle', 'shop', 'build', '--take-library']);
  match(read(edited), /my edit/);
  w.skl(['settle', 'shop', 'build', '--take-library', '--apply']);
  doesNotMatch(w.installed(w.shop, 'build'), /my edit/);
  const [entry] = w.data(['restore']);
  match(read(path.join(w.config, 'trash', entry.id, 'skill', 'SKILL.md')), /my edit/);
  w.skl(['status', '--check']);
});

test('settle: an edited copy of your own skill becomes the library version', t => {
  const w = world(t);
  w.settings.projects.shop.use = ['skills/wiki'];
  w.save();
  w.skl(['sync', '--apply']);
  fs.appendFileSync(path.join(w.at(w.shop, 'wiki'), 'SKILL.md'), 'better\n');
  w.skl(['settle', 'shop', 'wiki', '--keep-mine', '--apply']);
  match(read(path.join(w.lib, 'skills/wiki/SKILL.md')), /better/);
  w.skl(['status', '--check']);
});

test("settle: someone's skill edited in place becomes the project's own", t => {
  const w = world(t);
  w.ready();
  fs.appendFileSync(path.join(w.at(w.shop, 'build'), 'SKILL.md'), 'my edit\n');
  w.skl(['settle', 'shop', 'build', '--keep-mine', '--apply']);
  deepEqual(w.use('shop'), ['dev', '-build']);
  match(w.installed(w.shop, 'build'), /my edit/);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'build'), /my edit/);
});

test('the global level replaces a project copy and leaves strangers alone', t => {
  const w = world(t);
  w.ready();
  skill(w.claude(w.user, 'stranger'), 'not mine');
  skill(w.at(w.shop, 'answers'), 'only here');
  w.settings.global = [`${w.src}@test`, 'skills/wiki'];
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
  match(w.skl(['status', 'shop']), /only here/);
});

test('a skill off the list goes, its edited copy stays', t => {
  const w = world(t);
  w.ready();
  const edited = path.join(w.at(w.shop, 'build'), 'SKILL.md');
  fs.appendFileSync(edited, 'my edit\n');
  w.settings.projects.shop.use = [];
  w.save();
  match(w.skl(['sync', '--apply'], 1), /leave alone/);
  ok(exists(edited));
  ok(!exists(w.at(w.shop, 'test')));
});

test('a new computer gets the recorded version, an absent project is not an error', t => {
  const w = world(t);
  w.ready();
  w.publish('build', 'build v2');
  fs.rmSync(path.join(w.shop, '.agents'), { recursive: true });
  fs.rmSync(path.join(w.shop, '.claude'), { recursive: true });
  fs.rmSync(path.join(w.root, 'cache'), { recursive: true });
  w.settings.projects.later = { remote: 'me/later', use: ['dev'] };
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

test("the original in the author's project is not a stray copy", t => {
  const w = world(t);
  w.ready();
  git(w.author, 'remote', 'add', 'origin', w.src);
  skill(w.at(w.author, 'build'), 'build v1');
  w.settings.projects.author = { use: [] };
  w.device.projects.author = w.author;
  w.save();
  w.saveDevice();
  match(w.skl(['status']), /library original/);
  w.skl(['sync', '--apply']);
  match(read(path.join(w.at(w.author, 'build'), 'SKILL.md')), /build v1/);
});

