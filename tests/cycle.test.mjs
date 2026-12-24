// The whole life of the program on a computer: the check, an older library, leaving and removal.
import test from 'node:test';
import { assert, exists, fs, isLink, path, read, repository, skill, world, write } from './world.mjs';

const { match, equal, deepEqual, ok } = assert;
const posix = { skip: process.platform === 'win32' };

// The library as version 2.x wrote it: the person's skills in own/, and links to them.
function second(w) {
  const back = text => text.replace(/"(-?)skills\/([\w.-]+)"/g, '"$1own/$2"').replace('"version":3', '"version":2');
  for (const f of ['skills.json', 'skills.lock.json']) write(path.join(w.lib, f), back(read(path.join(w.lib, f))));
  const [from, to] = [path.join(w.lib, 'skills'), path.join(w.lib, 'own')];
  fs.renameSync(from, to);
  for (const dir of [w.user, w.hub].flatMap(r => [path.join(r, '.agents/skills'), path.join(r, '.claude/skills')]).concat(path.join(w.lib, 'server')).filter(exists))
    for (const name of fs.readdirSync(dir)) {
      const at = path.join(dir, name);
      if (!isLink(at)) continue;
      const lead = path.resolve(dir, fs.readlinkSync(at));
      if (path.dirname(lead) !== from) continue;
      fs.unlinkSync(at);
      fs.symlinkSync(path.join(to, path.basename(lead)), at, 'junction');
    }
}

test('a library of version 2 is converted at once, and no agent loses a skill', t => {
  const w = world(t);
  skill(path.join(w.lib, 'skills', 'note'));
  Object.assign(w.settings, {
    global: ['wiki'],
    packs: { dev: { when: 'own/code is written', skills: ['build', 'note'] } },
    needs: { build: ['test'], test: ['wiki'] },
    only: { note: ['claude-code'] },
    projects: { hub: { remote: 'me/hub', skills: ['pack:dev'] }, shop: { remote: 'me/shop', skills: ['pack:dev', '-note'] }, server: { flat: 'server', skills: ['wiki'] } },
  });
  fs.mkdirSync(path.join(w.lib, 'server'));
  w.save();
  w.ready();
  w.skl(['status', '--check']);
  const before = w.json();
  w.third(old =>
    Object.assign(old, {
      global: ['skills/wiki'],
      packs: { dev: { when: 'own/code is written', skills: [`${w.src}@build`, 'skills/note'] } },
      needs: { [`${w.src}@build`]: [`${w.src}@test`], [`${w.src}@test`]: ['skills/wiki'] },
      only: { 'skills/note': ['claude-code'] },
      projects: { hub: { remote: 'me/hub', use: ['dev'] }, shop: { remote: 'me/shop', use: ['dev', '-skills/note'] }, server: { flat: 'server', use: ['skills/wiki'] } },
    }),
  );
  second(w);
  deepEqual(w.json().projects.shop.use, ['dev', '-own/note']);

  match(w.skl(['status'], 2), /skl use .* --apply/);
  match(w.skl(['doctor'], 1), /✗ .*previous format/);
  match(w.skl(['use']), /every skill[\s\S]*becomes a folder of the library/);
  ok(exists(path.join(w.lib, 'own')), 'the plan writes nothing');
  match(w.skl(['use', '--apply']), /converted[\s\S]*Nothing to change/);
  deepEqual(w.json(), before);
  for (const at of [w.at(w.user, 'wiki'), path.join(w.lib, 'server', 'wiki')]) equal(fs.realpathSync(at), path.join(w.lib, 'skills', 'wiki'));
  match(read(path.join(w.claude(w.hub, 'note'), 'SKILL.md')), /v1/);
  ok(!exists(path.join(w.lib, 'own')));
  w.skl(['status', '--check']);
});

test('a conversion that was interrupted ends, and files in skills/ are not touched', t => {
  const w = world(t);
  w.ready();
  w.third();
  second(w);
  write(path.join(w.lib, 'skills', 'mine.txt'), 'x');
  match(w.skl(['use', '--apply'], 2), /already holds files/);
  ok(exists(path.join(w.lib, 'own/wiki/SKILL.md')));
  fs.rmSync(path.join(w.lib, 'skills'), { recursive: true });
  fs.renameSync(path.join(w.lib, 'own'), path.join(w.lib, 'skills'));
  // One skill of the author has already been written.
  fs.cpSync(w.at(w.shop, 'build'), path.join(w.lib, 'skills/build'), { recursive: true });
  w.skl(['use', '--apply']);
  deepEqual(w.json().packs.dev.skills, ['build']);
  w.skl(['sync', '--apply']);
  w.skl(['status', '--check']);
});

test('version 3: skills of authors and of single projects become folders, namesakes become versions', t => {
  const w = world(t);
  w.device.projects.site = w.site;
  w.saveDevice();
  w.ready();
  // The project replaced the author's skill with its own: a minus and a folder.
  skill(w.at(w.shop, 'build'), 'shop build');
  skill(w.at(w.shop, 'notes'), 'shop notes');
  skill(w.at(w.site, 'notes'), 'site notes');
  for (const dir of [w.shop, w.site]) skill(w.at(dir, 'same'), 'same');
  skill(w.at(w.site, 'only-here'), 'x');
  w.third(old => {
    old.manual = [`${w.src}@test`];
    old.projects.shop = { remote: 'me/shop', use: ['dev', `-${w.src}@build`, 'skills/wiki'], own: ['build', 'notes', 'same'] };
    old.projects.site = { remote: 'me/site', use: [], own: ['notes', 'only-here', 'same'] };
    old.projects.away = { remote: 'me/away', use: ['dev'], own: ['notes'] };
  });
  w.skl(['use', '--apply']);
  const { projects, manual, shelf } = w.json();
  deepEqual(projects.shop.skills, ['pack:dev', 'wiki', 'build@shop', 'notes@shop', 'same']);
  deepEqual(projects.site.skills, ['notes@site', 'same', 'only-here']);
  deepEqual(projects.away.skills, ['pack:dev', 'notes@away']);
  deepEqual([manual, shelf], [undefined, undefined]);
  match(w.library('test'), /disable-model-invocation: true/);
  match(w.library('build'), /build v1/);
  match(w.library('build@shop'), /shop build/);
  equal(w.lock().origins.build.from, `${w.src}@build`);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'build'), /shop build/);
  match(w.installed(w.shop, 'notes'), /shop notes/);
  match(w.installed(w.site, 'notes'), /site notes/);
  w.skl(['status', '--check']);

  // A project that comes to this computer later brings its skill with it.
  const away = repository(path.join(w.root, 'work', 'away'), 'https://github.com/me/away.git');
  w.edit(away, 'notes', 'away notes');
  w.skl(['locate', 'away', away]);
  w.skl(['sync', '--apply']);
  match(w.library('notes@away'), /away notes/);
  w.skl(['status', '--check']);
});

test('undo of an accepted version brings the files back', t => {
  const w = world(t);
  w.ready();
  w.publish('build', 'build v2');
  w.skl(['update']);
  w.skl(['update', '--apply']);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'build'), /build v2/);
  w.skl(['undo', '--apply']);
  match(w.skl(['sync']), /build/);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'build'), /build v1/);
  w.skl(['status', '--check']);
});

test('doctor names what is wrong, what repairs it and where things are', t => {
  const w = world(t, { library: 'own' });
  const [config, device] = [w.config, { ...w.device }];
  const levels = (code = 0) => Object.fromEntries(w.data(['doctor'], code).checks.map(c => [c.id, c.level]));
  fs.rmSync(config, { recursive: true });
  match(w.skl(['doctor'], 1), /skl init/);
  w.device = { ...device, projects: { hub: w.hub } };
  w.saveDevice();
  w.skl(['sync', 'hub', '--apply']);
  // No managing skill, no second copy of the library, one project is elsewhere.
  deepEqual(levels(), { git: 'ok', library: 'ok', saved: 'warn', agents: 'warn', projects: 'warn', skills: 'ok' });
  match(w.skl(['doctor']), /→ skl locate --projects[\s\S]*What is where[\s\S]*journal, trash/);
  w.skl(['add', 'global', 'wiki', '--apply']);
  fs.rmSync(w.at(w.user, 'wiki'));
  equal(levels(1).skills, 'bad');
});

test('leave takes the managing skill away, connect brings it back without a name', t => {
  const w = world(t);
  fs.rmSync(w.config, { recursive: true });
  w.skl(['init', '--agents', 'claude-code,codex', '--apply']);
  write(path.join(w.user, '.claude', 'CLAUDE.md'), 'Manage skills with `skl`.');
  match(w.skl(['leave']), /skill-library: it serves only this program[\s\S]*~\/\.claude\/CLAUDE\.md/);
  w.skl(['leave', '--apply']);
  ok(!exists(w.at(w.user, 'skill-library')) && !exists(w.claude(w.user, 'skill-library')));
  match(w.skl(['doctor'], 1), /skl connect/);
  match(w.skl(['leave', '--apply'], 2), /skl connect/);
  w.skl(['connect', '--apply']);
  match(w.installed(w.user, 'skill-library'), /skl/);
  w.skl(['status', '--check']);
});

test('the folder was deleted first: leave clears the links that lead nowhere, others stay', posix, t => {
  const w = world(t, { library: 'own' });
  w.settings.global = ['wiki', 'test'];
  w.save();
  w.ready();
  const other = w.at(w.user, 'other');
  fs.symlinkSync('../../nowhere', other);
  fs.rmSync(w.lib, { recursive: true });
  match(w.skl(['leave']), /lead nowhere: 4/);
  w.skl(['leave', '--apply']);
  ok(!isLink(w.at(w.user, 'wiki')) && !isLink(w.claude(w.user, 'wiki')) && isLink(other));
  match(w.installed(w.shop, 'build'), /build v1/);
});

test('uninstall leaves the skills and the library folder, and nothing of the program', t => {
  const w = world(t, { library: 'own' });
  w.settings.global = ['wiki'];
  w.save();
  w.ready();
  w.skl(['new', 'draft', '--when', 'x', '--apply']);
  w.skl(['remove', 'draft', '--apply']);
  match(w.skl(['uninstall']), /trash with 1 items/);
  ok(exists(path.join(w.config, 'device.json')), 'the plan writes nothing');
  w.skl(['uninstall', '--apply']);
  ok(!exists(w.config) && !exists(path.join(w.root, 'cache')));
  match(w.installed(w.user, 'wiki'), /v1/);
  ok(!isLink(w.at(w.user, 'wiki')) && exists(path.join(w.lib, 'skills/wiki/SKILL.md')));
  match(w.installed(w.shop, 'build'), /build v1/);
  match(w.skl(['status'], 2), /skl init/);
  // A second time there is nothing left to do, and it is not an error.
  w.skl(['uninstall', '--apply']);
});

test('from version 3: my own copy of a skill whose original lay aside is one skill with my edits', t => {
  const w = world(t);
  w.third(old => {
    old.packs.dev.skills = ['skills/build'];
    old.shelf = [`${w.src}@build`];
    old.needs = {};
    skill(path.join(w.lib, 'skills/build'), 'build v1\n\nMy line');
  });
  w.skl(['use', w.lib, '--apply']);
  deepEqual(fs.readdirSync(path.join(w.lib, 'skills')).filter(n => n.startsWith('build')), ['build']);
  equal(w.lock().origins.build.from, `${w.src}@build`);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'build'), /My line/);
  w.skl(['status', '--check']);
});
