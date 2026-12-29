// Versions of one skill: edits made in projects, versions for one project, news for them, two computers.
import test from 'node:test';
import { assert, commit, exists, fs, git, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;
const body = lines => lines.join('\n');
const LONG = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
const changed = (...pairs) => body(LONG.map(l => Object.fromEntries(pairs)[l] ?? l));

// wiki stands in both projects, its text is long enough to merge.
function both(t, more = {}) {
  const w = world(t);
  skill(path.join(w.lib, 'skills/wiki'), body(LONG));
  w.settings.projects = { shop: { remote: 'me/shop', skills: ['wiki'], ...more }, site: { remote: 'me/site', skills: ['wiki'] } };
  w.device.projects = { shop: w.shop, site: w.site };
  w.save();
  w.saveDevice();
  w.ready();
  for (const dir of [w.shop, w.site]) commit(dir);
  return w;
}

test('an edit of a skill that one project uses goes to the library without a question', t => {
  const w = both(t);
  w.settings.projects.site.skills = [];
  w.save();
  w.skl(['sync', '--apply']);
  skill(w.at(w.shop, 'wiki'), 'better');
  match(w.skl(['sync', '--apply']), /changed here, waits for a commit in main/);
  match(w.library('wiki'), /seven/);
  commit(w.shop);
  match(w.skl(['sync', '--apply']), /Into the library\s+wiki +from shop +changed here/);
  match(w.library('wiki'), /better/);
  w.skl(['status', '--check']);
});

test('an edit of a shared skill waits for the answer: for all', t => {
  const w = both(t);
  w.edit(w.shop, 'wiki', 'better');
  match(w.skl(['sync', '--apply'], 1), /skl settle shop wiki --keep all/);
  match(w.library('wiki'), /seven/);
  match(w.skl(['settle', 'shop', 'wiki', '--keep', 'all']), /every project/);
  w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply']);
  match(w.library('wiki'), /better/);
  match(w.installed(w.site, 'wiki'), /better/);
  w.skl(['status', '--check']);
  // The library's step back is undone like any other decision.
  w.skl(['undo', '--apply']);
  match(w.library('wiki'), /seven/);
});

test('an edit of a shared skill waits for the answer: only here', t => {
  const w = both(t);
  w.edit(w.shop, 'wiki', changed(['one', 'ONE of the shop']));
  w.skl(['settle', 'shop', 'wiki', '--keep', 'here', '--apply']);
  deepEqual(w.use('shop'), ['wiki@shop']);
  match(w.library('wiki@shop'), /ONE of the shop/);
  // In the project the skill keeps its plain name.
  match(w.installed(w.shop, 'wiki'), /name: wiki\n[\s\S]*ONE of the shop/);
  doesNotMatch(w.installed(w.site, 'wiki'), /ONE/);
  w.skl(['status', '--check']);

  // Later edits of the project belong to its version, nobody else has it.
  commit(w.shop);
  w.edit(w.shop, 'wiki', changed(['one', 'ONE of the shop'], ['two', 'TWO']));
  w.skl(['sync', '--apply']);
  match(w.library('wiki@shop'), /TWO/);

  // The common skill moves on, and the version can take the news without losing its own lines.
  skill(path.join(w.lib, 'skills/wiki'), changed(['seven', 'SEVEN for all']));
  w.skl(['sync', '--apply']);
  match(w.installed(w.site, 'wiki'), /SEVEN for all/);
  doesNotMatch(w.installed(w.shop, 'wiki'), /SEVEN/);
  match(w.skl(['update', 'wiki@shop']), /wiki has changed[\s\S]*both texts fit together/);
  w.skl(['update', 'wiki@shop', '--apply']);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'wiki'), /ONE of the shop[\s\S]*TWO[\s\S]*SEVEN for all/);
  deepEqual(w.data(['update', 'wiki@shop']).updates, {});
  // One command returns the project to the common skill, the version stays in the library.
  w.skl(['drop', 'shop', 'wiki@shop', '--apply']);
  w.skl(['add', 'shop', 'wiki', '--apply']);
  match(w.installed(w.shop, 'wiki'), /one\n[\s\S]*SEVEN/);
  match(w.library('wiki@shop'), /ONE/);
});

test('a version for one project before anything is edited', t => {
  const w = both(t);
  match(w.skl(['variant', 'wiki', 'shop', '--apply']), /Edit it in the library: skills\/wiki@shop/);
  deepEqual(w.use('shop'), ['wiki@shop']);
  skill(path.join(w.lib, 'skills/wiki@shop'), 'shop text');
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'wiki'), /shop text/);
  match(w.installed(w.site, 'wiki'), /seven/);
  match(w.skl(['status', 'shop']), /wiki +wiki@shop +ok/);
  // Two versions exist, so the bare name means the common one, and the plain name is not taken by the next version.
  match(w.skl(['variant', 'wiki@shop', 'site', '--apply']), /wiki@site/);
  equal(w.lock().origins['wiki@site'].from, 'wiki@shop');
  // Deleting the middle one keeps the line of descent.
  w.skl(['drop', 'shop', 'wiki@shop', '--apply']);
  w.skl(['remove', 'wiki@shop', '--apply']);
  equal(w.lock().origins['wiki@site'].from, 'wiki');
});

test('a version hears of every edit of the common skill, also when nothing was synced or saved between them', t => {
  const w = both(t);
  const common = text => skill(path.join(w.lib, 'skills/wiki'), text);
  const take = () => (w.skl(['update', '--apply']), w.library('wiki@shop'));
  w.skl(['variant', 'wiki', 'shop', '--apply']);
  skill(path.join(w.lib, 'skills/wiki@shop'), changed(['seven', 'SEVEN']));
  common(changed(['one', 'ONE']));
  match(w.skl(['update']), /wiki@shop: wiki has changed/);
  match(take(), /ONE[\s\S]*SEVEN/);
  common(changed(['one', 'ONE'], ['three', 'THREE']));
  match(w.skl(['update']), /wiki@shop: wiki has changed/);
  match(take(), /ONE[\s\S]*THREE[\s\S]*SEVEN/);
  // Another computer does not have the text it started from: both are compared whole, and a person finishes the text.
  fs.rmSync(path.join(w.root, 'cache'), { recursive: true });
  common(changed(['one', 'ONE'], ['three', '3']));
  match(w.skl(['update']), /wiki@shop: wiki has changed\n +The text it was made from is not kept[\s\S]*you changed the same lines: SKILL\.md/);
  w.skl(['update', '--apply'], 1);
  const waits = path.join(w.config, 'merge/wiki@shop/skill/SKILL.md');
  match(read(waits), /<{7}/);
  write(waits, w.library('wiki@shop').replace('THREE', '3'));
  w.skl(['resolve', 'wiki@shop', '--apply']);
  match(w.library('wiki@shop'), /ONE[\s\S]*3[\s\S]*SEVEN/);
  doesNotMatch(w.skl(['update']), /has changed/);
});

test('another computer without the files that Git of the library ignores does not take their absence for news', t => {
  const w = world(t, { library: 'own' });
  w.ready();
  write(path.join(w.lib, '.gitignore'), 'notes.txt\n');
  skill(w.at(w.shop, 'lint'), changed());
  write(path.join(w.at(w.shop, 'lint'), 'notes.txt'), 'x');
  w.skl(['adopt', 'shop', 'lint', '--apply']);
  w.skl(['variant', 'lint', 'hub', '--apply']);
  skill(path.join(w.lib, 'skills/lint@hub'), changed(['seven', 'SEVEN']));
  w.skl(['save', '--apply']);
  const other = path.join(w.root, 'other');
  git(w.lib, 'config', 'receive.denyCurrentBranch', 'updateInstead');
  git(w.root, 'clone', '-q', w.lib, other);
  ok(!exists(path.join(other, 'skills/lint/notes.txt')));
  w.device.library = other;
  w.saveDevice();
  fs.rmSync(path.join(w.root, 'cache'), { recursive: true });
  doesNotMatch(w.skl(['update']), /has changed/);
  skill(path.join(other, 'skills/lint'), changed(['one', 'ONE']));
  match(w.skl(['update']), /lint@hub: lint has changed/);
  // The other way round: the version is made where the ignored file is not.
  w.skl(['variant', 'lint', 'shop', '--apply']);
  skill(path.join(other, 'skills/lint@shop'), changed(['one', 'ONE'], ['two', 'TWO']));
  w.skl(['save', '--apply']);
  w.device.library = w.lib;
  w.saveDevice();
  ok(exists(path.join(w.lib, 'skills/lint/notes.txt')) && exists(path.join(w.lib, 'skills/lint@shop')));
  doesNotMatch(w.skl(['update']), /lint@shop: lint has changed/);
});

test("settle library: the library's text returns, the edit waits in the trash", t => {
  const w = both(t);
  w.edit(w.shop, 'wiki', 'mistake');
  match(w.skl(['settle', 'shop', 'wiki', '--keep', 'libary'], 2), /Choose: library, all, here or mine/);
  w.skl(['settle', 'shop', 'wiki', '--keep', 'library', '--apply']);
  match(w.installed(w.shop, 'wiki'), /seven/);
  const [entry] = w.data(['restore']);
  match(read(path.join(w.config, 'trash', entry.id, 'skill', 'SKILL.md')), /mistake/);
  w.skl(['status', '--check']);
  const to = w.data(['restore', 'wiki', '--apply']).to;
  match(read(path.join(to, 'SKILL.md')), /mistake/);
});

test('different lines changed in the project and in the library fit together', t => {
  const w = both(t);
  w.edit(w.shop, 'wiki', changed(['one', 'ONE']));
  skill(path.join(w.lib, 'skills/wiki'), changed(['seven', 'SEVEN']));
  w.skl(['sync', '--apply'], 1);
  match(w.installed(w.site, 'wiki'), /SEVEN/);
  w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply']);
  for (const dir of [w.shop, w.site]) match(w.installed(dir, 'wiki'), /ONE[\s\S]*SEVEN/);
  w.skl(['status', '--check']);
});

test('the same line changed twice waits for a person, then goes everywhere', t => {
  const w = both(t);
  w.edit(w.shop, 'wiki', changed(['four', 'FOUR of the shop']));
  skill(path.join(w.lib, 'skills/wiki'), changed(['four', 'FOUR of the library']));
  match(w.skl(['sync', '--apply'], 1), /in the same lines/);
  match(w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply'], 2), /SKILL\.md[\s\S]*skl resolve wiki --apply/);
  match(w.library('wiki'), /FOUR of the library/);
  match(w.skl(['doctor'], 1), /finish by hand: wiki/);
  const [open] = w.data(['resolve']);
  const file = path.join(open.dir, 'SKILL.md');
  match(read(file), /<<<<<<< library[\s\S]*FOUR of the library[\s\S]*FOUR of the shop[\s\S]*>>>>>>> shop/);
  match(w.skl(['resolve', 'wiki', '--apply'], 2), /still in: SKILL\.md/);
  skill(open.dir.replace(/skill$/, 'x/wiki'), changed(['four', 'FOUR of both']));
  fs.copyFileSync(open.dir.replace(/skill$/, 'x/wiki/SKILL.md'), file);
  w.skl(['resolve', 'wiki', '--apply']);
  for (const dir of [w.shop, w.site]) match(w.installed(dir, 'wiki'), /FOUR of both/);
  deepEqual(w.data(['resolve']), []);
  w.skl(['status', '--check']);
});

test('two projects changed one skill: each edit is asked about, and none is lost', t => {
  const w = both(t);
  w.edit(w.shop, 'wiki', changed(['one', 'ONE']));
  w.edit(w.site, 'wiki', changed(['seven', 'SEVEN']));
  w.skl(['sync', '--apply'], 1);
  w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply'], 1);
  match(read(path.join(w.at(w.site, 'wiki'), 'SKILL.md')), /one[\s\S]*SEVEN/);
  w.skl(['settle', 'site', 'wiki', '--keep', 'all', '--apply']);
  for (const dir of [w.shop, w.site]) match(w.installed(dir, 'wiki'), /ONE[\s\S]*SEVEN/);
  w.skl(['status', '--check']);
});

test('an old branch is behind, not edited; a step back on purpose is an edit', t => {
  const w = both(t);
  git(w.shop, 'checkout', '-q', '-b', 'task');
  git(w.shop, 'checkout', '-q', 'main');
  skill(path.join(w.lib, 'skills/wiki'), 'v2');
  w.skl(['sync', '--apply']);
  commit(w.shop);
  git(w.shop, 'checkout', '-q', 'task');
  match(w.skl(['status', 'shop']), /wiki +old version/);
  git(w.shop, 'checkout', '-q', 'main');
  // The text of the first version returns on main, while the mark says the second one was put here.
  w.edit(w.shop, 'wiki', body(LONG));
  match(w.skl(['status', 'shop']), /wiki +changed here/);
  // An edit on a branch belongs to nobody yet.
  git(w.shop, 'checkout', '-q', '.');
  git(w.shop, 'checkout', '-q', '-b', 'try');
  w.edit(w.shop, 'wiki', 'an attempt');
  match(w.skl(['sync', '--apply']), /waits for a commit in main/);
  match(w.library('wiki'), /v2/);
});

test('a project without marks: a known text is old, an unknown one is a question', t => {
  const w = both(t);
  fs.rmSync(path.join(w.shop, '.agents/skills.lock.json'));
  skill(path.join(w.lib, 'skills/wiki'), 'v2');
  match(w.skl(['status', 'shop']), /wiki +old version/);
  w.edit(w.shop, 'wiki', 'something else');
  match(w.skl(['status', 'shop']), /another skill with the same name[\s\S]*--keep all/);
  w.skl(['settle', 'shop', 'wiki', '--keep', 'here', '--apply']);
  match(w.library('wiki@shop'), /something else/);
  equal(w.lock().origins['wiki@shop'], undefined);
});

test('namesakes: the text of a new project may be the same, an old one or another skill', t => {
  const w = both(t);
  const third = repository(path.join(w.root, 'work/third'));
  w.edit(third, 'wiki', body(LONG));
  w.skl(['add', third, '--apply']);
  deepEqual(w.use('third'), ['wiki']);
  const fourth = repository(path.join(w.root, 'work/fourth'));
  w.edit(fourth, 'wiki', 'not that one at all');
  match(w.skl(['add', fourth, '--apply'], 1), /another skill with the same name/);
  deepEqual(w.use('fourth'), []);
  match(read(path.join(w.at(fourth, 'wiki'), 'SKILL.md')), /not that one/);
  w.skl(['settle', 'fourth', 'wiki', '--keep', 'here', '--apply']);
  deepEqual(w.use('fourth'), ['wiki@fourth']);
  w.skl(['status', '--check']);
});

test('a skill deleted in a project is a question, the library keeps it', t => {
  const w = both(t);
  fs.rmSync(w.at(w.shop, 'wiki'), { recursive: true });
  fs.rmSync(w.claude(w.shop, 'wiki'), { recursive: true });
  match(w.skl(['sync', '--apply'], 1), /deleted from the project[\s\S]*skl drop shop wiki/);
  ok(!exists(w.at(w.shop, 'wiki')));
  w.skl(['settle', 'shop', 'wiki', '--keep', 'library', '--apply']);
  match(w.installed(w.shop, 'wiki'), /seven/);
  fs.rmSync(w.at(w.shop, 'wiki'), { recursive: true });
  fs.rmSync(w.claude(w.shop, 'wiki'), { recursive: true });
  w.skl(['drop', 'shop', 'wiki', '--apply']);
  match(w.library('wiki'), /seven/);
  w.skl(['status', '--check']);
});

test('a deleted project leaves its skills in the library, another project can have them', t => {
  const w = both(t);
  w.edit(w.shop, 'cook', 'recipe');
  w.skl(['sync', '--apply']);
  fs.rmSync(w.shop, { recursive: true });
  match(w.skl(['status']), /Not on this computer: shop/);
  w.skl(['add', 'site', 'cook', '--apply']);
  match(w.installed(w.site, 'cook'), /recipe/);
  w.skl(['forget', 'shop', '--apply']);
  match(w.library('cook'), /recipe/);
});

test('settings of a project: take edits at once, leave them alone, do not store its skills', t => {
  const w = both(t);
  w.skl(['set', 'shop', 'edits', 'take', '--apply']);
  w.edit(w.shop, 'wiki', 'taken');
  w.skl(['sync', '--apply']);
  match(w.installed(w.site, 'wiki'), /taken/);
  commit(w.shop);

  w.skl(['set', 'shop', 'edits', 'leave', '--apply']);
  w.edit(w.shop, 'wiki', 'left');
  w.skl(['sync', '--apply']);
  match(w.library('wiki'), /taken/);
  match(w.skl(['status', 'shop']), /left alone, as the project asked/);
  w.skl(['status', 'shop', '--check']);

  w.skl(['set', 'site', 'store', 'no', '--apply']);
  w.edit(w.site, 'secret', 'x');
  w.skl(['sync', '--apply']);
  ok(!exists(path.join(w.lib, 'skills/secret')));
  deepEqual(w.json().projects.site, { remote: 'me/site', skills: ['wiki'], store: false });
  w.skl(['set', 'site', 'store', 'yes', '--apply']);
  ok(exists(path.join(w.lib, 'skills/secret')));
  match(w.skl(['set', 'shop', 'edits', 'maybe'], 2), /ask, take, leave/);
});

test('global copies instead of links, for a computer without links', t => {
  const w = both(t);
  w.skl(['add', 'global', 'test', '--apply']);
  ok(fs.lstatSync(w.at(w.user, 'test')).isSymbolicLink());
  w.skl(['set', 'global', 'files', 'copies', '--apply']);
  ok(!fs.lstatSync(w.at(w.user, 'test')).isSymbolicLink());
  // An edit made there comes back to the library like from any project.
  skill(w.at(w.user, 'test'), 'from the global folder');
  w.skl(['sync', '--apply']);
  match(w.library('test'), /from the global folder/);
  w.skl(['status', '--check']);
  w.skl(['set', 'global', 'files', 'links', '--apply']);
  ok(fs.lstatSync(w.at(w.user, 'test')).isSymbolicLink());
  w.skl(['status', '--check']);
});

test("an author's news keeps the person's lines, a clash waits", t => {
  const w = both(t);
  w.publish('build', body(LONG));
  w.skl(['update']);
  w.skl(['update', '--apply']);
  write(path.join(w.lib, 'skills/build/SKILL.md'), w.library('build').replace('one', 'mine'));
  w.publish('build', changed(['seven', 'news']));
  match(w.skl(['update']), /your changes stay/);
  w.skl(['update', '--apply']);
  match(w.library('build'), /mine[\s\S]*news/);
  w.publish('build', changed(['one', 'theirs']));
  match(w.skl(['update']), /you changed the same lines: SKILL\.md/);
  match(w.skl(['update', '--apply'], 1), /skl resolve build/);
  match(w.library('build'), /mine[\s\S]*news/);
  const [open] = w.data(['resolve']);
  write(path.join(open.dir, 'SKILL.md'), w.library('build').replace('mine', 'mine and theirs'));
  w.skl(['resolve', 'build', '--apply']);
  match(w.library('build'), /mine and theirs/);
  deepEqual(w.data(['update']).updates, {});
});

test('two computers: an edit made on one reaches the other through the library and the project', t => {
  const w = world(t, { library: 'own' });
  w.settings.projects = { shop: { remote: 'me/shop', skills: ['wiki'] }, site: { remote: 'me/site', skills: ['wiki'] } };
  w.device.projects = { shop: w.shop, site: w.site };
  skill(path.join(w.lib, 'skills/wiki'), body(LONG));
  w.save();
  w.saveDevice();
  w.ready();
  const cloud = name => {
    const at = repository(path.join(w.root, `cloud-${name}`));
    git(at, 'config', 'receive.denyCurrentBranch', 'ignore');
    return at;
  };
  const hub = cloud('library');
  const shop = cloud('shop');
  commit(w.lib);
  git(w.lib, 'remote', 'add', 'origin', hub);
  git(w.lib, 'push', '-q', '-u', 'origin', 'main');
  commit(w.shop);
  git(w.shop, 'push', '-q', shop, 'main');

  const env = w.env;
  const second = { user: path.join(w.root, 'user2'), config: path.join(w.root, 'config2'), shop: path.join(w.root, 'two/shop'), lib: path.join(w.root, 'user2/skill-library') };
  fs.mkdirSync(second.user);
  git(w.root, 'clone', '-q', shop, second.shop);
  git(second.shop, 'remote', 'set-url', 'origin', 'https://github.com/me/shop.git');
  const on = who => (w.env = () => ({ ...env(), SKL_HOME: who.user, SKL_CONFIG_DIR: who.config, SKL_CACHE_DIR: path.join(who.config, 'cache') }));
  on(second);
  w.skl(['connect', `file://${hub}`, '--agents', 'codex,claude-code', '--projects', path.join(w.root, 'two'), '--apply']);
  // Git for Windows brings the link of an agent as a full path of the first computer.
  w.skl(['sync', '--apply']);
  w.skl(['status', 'shop', '--check']);

  // Each computer changes its own lines. The second one is first to save.
  w.edit(second.shop, 'wiki', changed(['one', 'ONE of the second']));
  w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply']);
  w.skl(['save', '--apply']);
  on(w);
  w.edit(w.shop, 'wiki', changed(['seven', 'SEVEN of the first']));
  w.skl(['pull'], 1);
  w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply']);
  match(w.library('wiki'), /ONE of the second[\s\S]*SEVEN of the first/);
  match(w.installed(w.site, 'wiki'), /ONE of the second[\s\S]*SEVEN of the first/);
  w.skl(['save', '--apply']);
  // The mark of the second computer names a text it had itself: its copy is behind, not edited.
  on(second);
  match(w.skl(['pull']), /wiki +old version/);
  w.skl(['sync', '--apply']);
  match(w.installed(second.shop, 'wiki'), /ONE of the second[\s\S]*SEVEN of the first/);
  w.skl(['status', 'shop', '--check']);
});

test('two computers saved different changes: pull joins them, a real clash is named and nothing breaks', t => {
  const w = world(t, { library: 'own' });
  w.settings.projects = {};
  skill(path.join(w.lib, 'skills/wiki'), body(LONG));
  w.save();
  w.ready();
  const cloud = repository(path.join(w.root, 'cloud'));
  git(cloud, 'config', 'receive.denyCurrentBranch', 'ignore');
  commit(w.lib);
  git(w.lib, 'remote', 'add', 'origin', cloud);
  git(w.lib, 'push', '-q', '-u', 'origin', 'main');
  const other = path.join(w.root, 'other');
  git(w.root, 'clone', '-q', cloud, other);
  const there = args => w.skl([...args, '--library', other]);

  // Each side edits its own skill and creates one.
  skill(path.join(other, 'skills/wiki'), changed(['one', 'ONE']));
  there(['new', 'second', '--when', 'x', '--apply']);
  there(['sync', 'global', '--apply']);
  commit(other);
  git(other, 'push', '-q');
  skill(path.join(w.lib, 'skills/wiki'), changed(['seven', 'SEVEN']));
  w.skl(['new', 'first', '--when', 'x', '--apply']);
  w.skl(['sync', '--apply']);
  match(w.skl(['pull'], 2), /unsaved changes/);
  commit(w.lib);
  w.skl(['pull']);
  match(w.library('wiki'), /ONE[\s\S]*SEVEN/);
  ok(exists(path.join(w.lib, 'skills/first')) && exists(path.join(w.lib, 'skills/second')));
  ok(w.lock().versions.first && w.lock().versions.second);
  // The text before the library, the first one, and one from each computer.
  equal(w.lock().versions.wiki.length, 4);
  git(w.lib, 'push', '-q');

  git(other, 'pull', '-q');
  skill(path.join(other, 'skills/wiki'), 'theirs');
  commit(other);
  git(other, 'push', '-q');
  skill(path.join(w.lib, 'skills/wiki'), 'ours');
  commit(w.lib);
  match(w.skl(['pull'], 2), /same place: skills\/wiki\/SKILL\.md/);
  match(w.library('wiki'), /ours/);
  equal(git(w.lib, 'status', '--porcelain'), '');
});

test('a copy of a library skill that a project already had goes on its list, not into the library again', t => {
  const w = both(t);
  for (const dir of [path.join(w.lib, 'skills/notes'), w.at(w.site, 'notes')]) skill(dir, 'notes');
  commit(w.site);
  match(w.skl(['status', 'site']), /notes +from the library, goes on the list here/);
  w.skl(['sync', '--apply']);
  deepEqual(w.use('site'), ['wiki', 'notes']);
  w.skl(['status', '--check']);
});

test('line endings of Windows are not a change: two edits still merge', t => {
  const w = both(t);
  const file = path.join(w.at(w.shop, 'wiki'), 'SKILL.md');
  w.edit(w.shop, 'wiki', changed(['one', 'ONE of the shop']));
  write(file, read(file).replaceAll('\n', '\r\n'));
  commit(w.shop);
  skill(path.join(w.lib, 'skills/wiki'), changed(['seven', 'SEVEN of the library']));
  w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply']);
  match(w.library('wiki'), /ONE of the shop[\s\S]*SEVEN of the library/);
  w.skl(['status', '--check']);
});
