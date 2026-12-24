// Skills past the library: found in the global folder and in other folders, taken from projects; how projects keep copies.
import test from 'node:test';
import { assert, commit, exists, fs, git, isLink, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;
test('a skill put into a project by hand comes to the library, and every agent sees it', t => {
  const w = world(t);
  w.ready();
  skill(w.at(w.shop, 'answers'));
  skill(w.claude(w.shop, 'only-claude'));
  w.skl(['sync', '--apply']);
  ok(!exists(path.join(w.lib, 'skills/answers')), 'work in progress waits for a commit');
  commit(w.shop);
  match(w.skl(['sync']), /Into the library[\s\S]*answers +from shop[\s\S]*only-claude +from shop/);
  ok(!exists(path.join(w.lib, 'skills/answers')), 'the plan writes nothing');
  w.skl(['sync', '--apply']);
  deepEqual(w.use('shop'), ['pack:dev', 'answers', 'only-claude']);
  for (const name of ['answers', 'only-claude']) match(w.installed(w.shop, name), /v1/);
  ok(!isLink(w.at(w.shop, 'only-claude')) && isLink(w.claude(w.shop, 'only-claude')));
  w.skl(['status', '--check']);

  // Named by the person, a skill is taken before the commit.
  skill(w.at(w.shop, 'soon'));
  w.skl(['adopt', 'shop', 'soon', '--apply']);
  match(w.library('soon'), /v1/);
});

test('a global skill of another program is found, left or taken', t => {
  const w = world(t);
  w.ready();
  skill(w.at(w.user, 'vendor'));
  skill(w.at(w.user, 'mine'));
  deepEqual(w.data(['scan']).found, ['mine', 'vendor']);
  match(w.skl(['status']), /does not have: mine, vendor/);
  w.skl(['keep', 'vendor', '--apply']);
  deepEqual(w.data(['scan']).found, ['mine']);
  w.skl(['adopt', 'global', 'mine', '--apply']);
  ok(isLink(w.at(w.user, 'mine')) && exists(path.join(w.lib, 'skills/mine')));
  deepEqual(w.data(['scan']).found, []);
  match(w.skl(['keep', 'ghost'], 2), /not a global skill/);
});

test('copies for agents: a clone without links works, and edits are not lost', t => {
  const w = world(t);
  w.ready();
  w.skl(['new', 'deploy', '--when', 'Deploys', '--in', 'shop', '--apply']);
  w.skl(['set', 'shop', 'files', 'copies']);
  ok(isLink(w.claude(w.shop, 'build')));
  w.skl(['set', 'shop', 'files', 'copies', '--apply']);
  const both = name => [w.claude(w.shop, name), w.at(w.shop, name)].map(dir => read(path.join(dir, 'SKILL.md')));
  for (const name of ['build', 'test', 'deploy']) {
    ok(!isLink(w.claude(w.shop, name)), name);
    equal(...both(name));
  }
  w.skl(['status', 'shop', '--check']);
  commit(w.shop);

  // Whatever folder the edit was made in, the library takes it and brings it to the others.
  skill(w.claude(w.shop, 'deploy'), 'edited for Claude');
  commit(w.shop);
  w.skl(['sync', '--apply']);
  match(w.library('deploy'), /edited for Claude/);
  equal(...both('deploy'));
  // Two different edits: nobody but the person knows which one is right.
  skill(w.claude(w.shop, 'deploy'), 'one');
  skill(w.at(w.shop, 'deploy'), 'two');
  commit(w.shop);
  match(w.skl(['sync', '--apply'], 1), /two different texts/);
  match(both('deploy').join(), /one[\s\S]*two/);
  skill(w.claude(w.shop, 'deploy'), 'two');
  commit(w.shop);
  w.skl(['sync', '--apply']);

  w.skl(['mode', 'deploy', 'name', '--apply']);
  match(both('deploy')[0], /disable-model-invocation/);
  w.skl(['rename', 'deploy', 'ship', '--apply']);
  ok(!exists(w.claude(w.shop, 'deploy')) && exists(w.claude(w.shop, 'ship')) && !isLink(w.claude(w.shop, 'ship')));
  w.skl(['set', 'shop', 'files', 'links', '--apply']);
  for (const name of ['build', 'test', 'ship']) ok(isLink(w.claude(w.shop, name)), name);
  w.skl(['status', 'shop', '--check']);
});

test('copies replace one link for the whole folder of an agent', t => {
  const w = world(t);
  const one = repository(path.join(w.root, 'work', 'one'));
  skill(w.at(one, 'answers'));
  commit(one);
  fs.mkdirSync(path.join(one, '.claude'));
  fs.symlinkSync(path.join(one, '.agents/skills'), path.join(one, '.claude/skills'), 'junction');
  w.skl(['add', one, 'wiki', '--apply']);
  w.skl(['set', 'one', 'files', 'copies', '--apply']);
  ok(!isLink(path.join(one, '.claude/skills')));
  for (const name of ['answers', 'wiki']) match(read(path.join(w.claude(one, name), 'SKILL.md')), /v1/);
  w.skl(['status', 'one', '--check']);
});

test('scan of a folder: projects, loose skills and programs, copies once', t => {
  const w = world(t);
  w.settings.closed = { Family: 'has its own agent' };
  w.save();
  const at = (...p) => path.join(w.user, ...p);
  const blog = repository(at('code/blog'), 'https://github.com/me/blog.git');
  skill(w.at(blog, 'post'));
  commit(blog);
  git(blog, 'worktree', 'add', '-q', at('trees/blog'));
  skill(w.at(repository(at('code/shop2'), 'git@github.com:Me/shop.git'), 'x'));
  skill(at('old/lost/finder'));
  skill(at('backup/finder'));
  skill(at('notes/wiki'));
  skill(at('.tool/plugins/skills/helper'));
  skill(at('code/family/.agents/skills/secret'));
  skill(at('code/blog/node_modules/pkg/skills/hidden'));
  skill(w.at(w.user, 'global-one'));
  write(at('desk/SKILL.md'), '---\nname: planner\ndescription: Plans\n---\n');
  write(at('desk/photo.txt'), 'private');

  const all = w.data(['scan', '--all']);
  deepEqual(all.projects.map(p => [p.name, p.id, p.skills, p.copies.length]), [['blog', null, ['post'], 1], ['shop2', 'shop', ['x'], 0]]);
  deepEqual(all.loose.map(s => [s.name, s.places.length, s.have]), [['finder', 2, false], ['planner', 1, false], ['wiki', 1, true]]);
  deepEqual(all.programs, [{ folder: '~/.tool', count: 1 }]);
  ok(!JSON.stringify(all).includes('secret'));
  deepEqual(w.data(['scan', at('backup')]).loose.map(s => s.name), ['finder']);
  match(w.skl(['scan', at('nowhere')], 2), /No folder/);

  match(w.skl(['adopt', at('desk')]), /photo\.txt/);
  w.skl(['adopt', at('desk'), '--apply']);
  deepEqual(fs.readdirSync(path.join(w.lib, 'skills', 'planner')), ['SKILL.md']);
  ok(exists(at('desk/photo.txt')));
});
