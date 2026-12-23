// Mistakes, sources and combined projects.
import test from 'node:test';
import { assert, commit, exists, fs, git, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;

test('a new conflict keeps the installed copy', t => {
  const w = world(t);
  w.ready();
  const rival = w.rival();
  w.skl(['get', rival]);
  w.settings.projects.shop.use = ['dev', rival];
  w.save();
  w.skl(['sync', '--apply'], 1);
  match(w.installed(w.shop, 'build'), /build v1/);
});

test('a project skill never doubles a global name', t => {
  const w = world(t);
  const rival = w.rival();
  w.settings.global = [`${w.src}@build`];
  w.settings.projects.shop.use = [rival];
  w.save();
  w.skl(['get', `${w.src}@build`]);
  w.skl(['get', rival]);
  match(w.skl(['sync', '--apply'], 1), /global/);
  ok(!exists(w.at(w.shop, 'build')));
  match(w.skl(['settle', 'shop', 'build', '--keep', rival, '--apply'], 2), /above/);
  w.skl(['settle', 'shop', 'build', '--keep', `${w.src}@build`, '--apply']);
  deepEqual(w.use('shop'), []);
});

test('a project keeps its own skill with a minus', t => {
  const w = world(t);
  skill(w.at(w.shop, 'build'), 'mine');
  w.skl(['get', `${w.src}@build`]);
  match(w.skl(['sync', '--apply'], 1), /its own skill with this name[\s\S]*"-build"/);
  w.settings.projects.shop.use = ['dev', '-build'];
  w.save();
  w.skl(['sync', '--apply']);
  match(read(path.join(w.at(w.shop, 'build'), 'SKILL.md')), /mine/);
});

test('a minus on a needed skill and an idle minus are reported', t => {
  const w = world(t);
  w.settings.projects.shop.use = ['dev', '-test', '-ghost'];
  w.save();
  w.skl(['get', `${w.src}@build`]);
  const out = w.skl(['sync', '--apply']);
  match(out, /build needs it/);
  match(out, /removes nothing/);
  w.skl(['status', '--check'], 1);
});

test("sync names the project's branch and unsaved work", t => {
  const w = world(t);
  git(w.shop, 'checkout', '-q', '-b', 'task');
  skill(w.at(w.shop, 'ship'));
  w.skl(['get', `${w.src}@build`]);
  const out = w.skl(['sync']);
  match(out, /uncommitted files/);
  match(out, /branch task/);
});

test('mistakes in skills.json end with a short message', t => {
  const w = world(t);
  for (const item of ['skills/../../x', 'a/b@../x', 'no-such-pack']) {
    w.settings.projects.shop.use = [item];
    w.save();
    doesNotMatch(w.skl(['status'], 2), /at .*\.mjs/);
  }
  write(path.join(w.lib, 'skills.json'), '<<<<<<< ours\n{}\n');
  match(w.skl(['status'], 2), /conflict/);
  write(path.join(w.lib, 'skills.json'), '{"version": 99}');
  match(w.skl(['status'], 2), /newer version/);
});

test('a hand copy that lacks only the license is replaced', t => {
  const w = world(t);
  for (const name of ['build', 'test']) fs.cpSync(path.join(w.author, 'skills/dev', name), w.at(w.shop, name), { recursive: true });
  fs.appendFileSync(path.join(w.at(w.shop, 'test'), 'SKILL.md'), 'my edit\n');
  w.skl(['get', `${w.src}@build`]);
  w.skl(['sync', 'shop', '--apply'], 1);
  ok(exists(path.join(w.at(w.shop, 'build'), 'LICENSE')));
  match(read(path.join(w.at(w.shop, 'test'), 'SKILL.md')), /my edit/);
});

test('the pack that names the skill comes before the one that needs it', t => {
  const w = world(t);
  w.settings.packs.check = { when: 'x', skills: [`${w.src}@test`] };
  w.settings.projects.shop.use = ['dev', 'check'];
  w.save();
  w.ready();
  const rows = w.data(['status', 'shop']).targets[0].skills;
  deepEqual(rows.find(s => s.name === 'test').packs, ['check', 'dev']);
});

test('a retired source is refused before a download', t => {
  const w = world(t);
  w.settings.retiredSources = ['owner/old'];
  w.save();
  for (const ref of ['owner/old@build', 'https://github.com/Owner/Old.git@build']) match(w.skl(['get', ref], 2), /retired/);
  w.settings.packs.unused = { when: 'x', skills: ['owner/old@build'] };
  w.save();
  match(w.skl(['status'], 2), /retired/);
});

test('an author keeps mirrors for clients and links inside a skill', { skip: process.platform === 'win32' }, t => {
  const w = world(t);
  const at = path.join(w.author, 'skills/dev/build');
  write(path.join(w.author, 'shared/guide.md'), 'guide');
  fs.symlinkSync('../../../shared/guide.md', path.join(at, 'guide.md'));
  fs.symlinkSync('/etc/hosts', path.join(at, 'hosts'));
  skill(path.join(w.author, '.cursor/skills/build'), 'mirror');
  commit(w.author);
  w.ready();
  equal(read(path.join(w.at(w.shop, 'build'), 'guide.md')), 'guide');
  equal(read(path.join(w.at(w.shop, 'build'), 'hosts')), '/etc/hosts');
});

test('a skill that strict clients would skip is reported', t => {
  const w = world(t);
  write(path.join(w.lib, 'skills/wiki/SKILL.md'), '---\nname: other\ndescription: x\n---\n');
  match(w.skl(['sync', 'hub']), /name is other, the folder is wiki/);
  w.skl(['sync', 'hub', '--apply']);
  w.skl(['status', 'hub', '--check'], 1);
});

test('a skill in the parent project is not repeated in its folder', t => {
  const w = world(t);
  w.settings.projects.web = { in: 'shop', folder: 'apps/web', use: ['dev', 'skills/wiki'] };
  w.save();
  w.skl(['get', `${w.src}@build`]);
  fs.mkdirSync(path.join(w.shop, 'apps/web'), { recursive: true });
  w.skl(['sync', '--apply']);
  const web = path.join(w.shop, 'apps/web');
  ok(!exists(w.at(web, 'build')));
  match(w.installed(web, 'wiki'), /v1/);
  // It moves up: the copy below goes only after the upper one stands.
  w.skl(['add', 'shop', 'skills/wiki', '--apply']);
  ok(!exists(w.at(web, 'wiki')));
  match(w.installed(w.shop, 'wiki'), /v1/);
  w.skl(['status', '--check']);
});

test('a combined project points to the originals and keeps local changes', t => {
  const w = world(t);
  write(path.join(w.shop, 'AGENTS.md'), 'x');
  w.settings.projects.shop.use = [];
  w.settings.projects.site = { use: [], includes: ['shop'] };
  w.device.projects.site = w.site;
  w.save();
  w.saveDevice();
  skill(w.at(w.shop, 'release'), 'steps');
  w.skl(['sync', '--apply']);
  const pointer = path.join(w.at(w.site, 'release'), 'SKILL.md');
  match(read(pointer), /shop\/\.agents\/skills\/release\/SKILL\.md/);
  w.skl(['status', 'site', '--check']);
  // Without the repository the pointers wait instead of disappearing.
  delete w.device.projects.shop;
  w.saveDevice();
  match(w.skl(['sync', 'site', '--apply']), /not on this computer/);
  ok(exists(pointer));
  w.device.projects.shop = w.shop;
  w.saveDevice();
  fs.appendFileSync(pointer, 'mine');
  match(w.skl(['sync', 'site', '--apply'], 1), /Local files protected/);
});
