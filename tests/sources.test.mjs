// Mistakes, sources and combined projects.
import test from 'node:test';
import { assert, commit, exists, fs, git, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;

test('a new conflict keeps the installed copy', t => {
  const w = world(t);
  w.ready();
  skill(path.join(w.lib, 'skills', 'build@other'), 'other v1');
  w.settings.packs.second = { when: 'x', skills: ['build@other'] };
  w.settings.projects.shop.skills = ['pack:dev', 'pack:second'];
  w.save();
  w.skl(['sync', '--apply'], 1);
  match(w.installed(w.shop, 'build'), /build v1/);
});

test('another author with the same name becomes a version, both stand next to each other in the library', t => {
  const w = world(t);
  const rival = w.rival();
  w.ready();
  w.skl(['get', rival]);
  match(w.skl(['add', 'shop', rival, '--apply']), /build@/);
  const [, key] = w.use('shop');
  match(key, /^build@/);
  equal(w.lock().origins[key].from, rival);
  match(w.installed(w.shop, 'build'), /other v1/);
  match(w.library('build'), /build v1/);
  w.skl(['drop', 'shop', key, '--apply']);
  match(w.installed(w.shop, 'build'), /build v1/);
  w.skl(['status', '--check']);
});

test('a global skill wins, so a version of a project asks to move the common one', t => {
  const w = world(t);
  skill(path.join(w.lib, 'skills', 'build@shop'), 'shop v1');
  w.settings.global = ['build'];
  w.settings.projects.shop.skills = ['build@shop'];
  w.save();
  match(w.skl(['sync', '--apply'], 1), /build is global[\s\S]*skl drop global build --to/);
  ok(!exists(w.at(w.shop, 'build')));
  match(w.skl(['variant', 'wiki', 'global'], 2), /for a project/);
  match(w.skl(['variant', 'test', 'shop'], 2), /test is global/);
  w.skl(['drop', 'global', 'build', '--to', 'hub', '--apply']);
  match(w.installed(w.shop, 'build'), /shop v1/);
  match(w.installed(w.hub, 'build'), /build v1/);
  w.skl(['status', '--check']);
});

test('a minus on a needed skill and an idle minus are reported', t => {
  const w = world(t);
  w.settings.projects.shop.skills = ['pack:dev', '-test', '-ghost'];
  w.save();
  const out = w.skl(['sync', '--apply']);
  match(out, /build needs it/);
  match(out, /removes nothing/);
  w.skl(['status', '--check'], 1);
});

test("sync names the project's branch and unsaved work", t => {
  const w = world(t);
  git(w.shop, 'checkout', '-q', '-b', 'task');
  skill(w.at(w.shop, 'ship'));
  const out = w.skl(['sync']);
  match(out, /uncommitted files/);
  match(out, /branch task/);
});

test('mistakes in skills.json end with a short message', t => {
  const w = world(t);
  for (const item of ['skills/../../x', 'a/b@../x', 'pack:no-such']) {
    w.settings.projects.shop.skills = [item];
    w.save();
    doesNotMatch(w.skl(['status'], 2), /at .*\.mjs/);
  }
  write(path.join(w.lib, 'skills.json'), '<<<<<<< ours\n{}\n');
  match(w.skl(['status'], 2), /conflict/);
  write(path.join(w.lib, 'skills.json'), '{"version": 99}');
  match(w.skl(['status'], 2), /newer version/);
});

test('the pack that names the skill comes before the one that needs it', t => {
  const w = world(t);
  w.settings.packs.check = { when: 'x', skills: ['test'] };
  w.settings.projects.shop.skills = ['pack:dev', 'pack:check'];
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
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...w.lock(), sources: { 'owner/old': 'x' } }));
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
  w.skl(['update']);
  w.skl(['update', '--apply']);
  w.skl(['sync', '--apply']);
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
  w.settings.projects.web = { in: 'shop', folder: 'apps/web', skills: ['pack:dev', 'wiki'] };
  w.save();
  fs.mkdirSync(path.join(w.shop, 'apps/web'), { recursive: true });
  w.skl(['sync', '--apply']);
  const web = path.join(w.shop, 'apps/web');
  ok(!exists(w.at(web, 'build')));
  match(w.installed(web, 'wiki'), /v1/);
  // It moves up: the copy below goes only after the upper one stands.
  w.skl(['add', 'shop', 'wiki', '--apply']);
  ok(!exists(w.at(web, 'wiki')));
  match(w.installed(w.shop, 'wiki'), /v1/);
  w.skl(['status', '--check']);
});

test('a combined project points to the originals and keeps local changes', t => {
  const w = world(t);
  write(path.join(w.shop, 'AGENTS.md'), 'x');
  w.settings.projects.shop.skills = [];
  w.settings.projects.site = { skills: [], includes: ['shop'] };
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
