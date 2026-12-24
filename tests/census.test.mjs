// A mess of skills: different texts in the folders of agents, skills in folders of one agent, dead links, and one table of it all.
import test from 'node:test';
import { assert, commit, exists, fs, isLink, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;
const text = dir => read(path.join(dir, 'SKILL.md'));
const row = (w, place, name) => w.data(['status', place]).targets[0].skills.find(s => s.name === name);
const inCodex = (dir, name) => path.join(dir, '.codex', 'skills', name);
const trashed = w => w.data(['restore']).length;
// Claude Code loads a skill: works – the folder of the session.
const HOUR_AGO = Date.now() - 3600000;
const loads = (w, list) => write(
  path.join(w.user, '.claude', 'projects', 'x', 'a.jsonl'),
  list.map(([dir, cwd], i) => JSON.stringify({ type: 'user', isMeta: true, cwd, timestamp: new Date(HOUR_AGO - i).toISOString(), uuid: `u${i}`, sourceToolUseID: 'toolu_1', message: { role: 'user', content: [{ type: 'text', text: `Base directory for this skill: ${dir}\n\nsecret talk` }] } }) + '\n').join(''),
);

test('agents have different global texts: the person names the folder, the other text goes to the trash', t => {
  const w = world(t);
  w.ready();
  skill(w.at(w.user, 'review'), 'for Codex');
  skill(w.claude(w.user, 'review'), 'for Claude');
  match(w.skl(['status', 'global']), /review +not from the library, different texts: ~\/\.agents\/skills, ~\/\.claude\/skills/);
  match(w.skl(['adopt', 'global', 'review'], 2), /adopt global review --from ~\/\.agents\/skills or skl adopt global review --from ~\/\.claude\/skills/);
  match(w.skl(['adopt', 'global', 'review', '--from', '~/.cursor/skills'], 2), /No review in/);
  w.skl(['adopt', 'global', 'review', '--from', '~/.claude/skills', '--apply']);
  match(w.library('review'), /for Claude/);
  match(w.installed(w.user, 'review'), /for Claude/);
  ok(isLink(w.at(w.user, 'review')) && isLink(w.claude(w.user, 'review')));
  match(w.skl(['restore']), /review/);
  w.skl(['status', '--check']);
});

test('the library has one more text of a global skill: settle takes either of them', t => {
  for (const keep of ['all', 'library']) {
    const w = world(t);
    w.ready();
    skill(w.claude(w.user, 'wiki'), 'mine');
    match(w.skl(['adopt', 'global', 'wiki', '--apply'], 2), /settle global wiki/);
    w.skl(['settle', 'global', 'wiki', '--keep', keep, '--apply']);
    deepEqual(w.use('global'), ['wiki']);
    match(w.installed(w.user, 'wiki'), keep === 'all' ? /mine/ : /v1/);
  }
});

test('a skill in a folder of one agent is seen and moves to the common one', t => {
  const w = world(t);
  w.ready();
  skill(path.join(w.shop, '.cursor/skills/style'));
  skill(path.join(w.shop, 'skills/source'));
  skill(inCodex(w.user, 'notes'));
  commit(w.shop);
  w.skl(['sync', '--apply']);
  equal(row(w, 'shop', 'style').code, 'aside');
  equal(row(w, 'shop', 'source'), undefined, 'sources of skills are not a folder of an agent');
  match(w.skl(['status', 'shop']), /style +lies outside the common folder: \.cursor\/skills[\s\S]*skl adopt shop style/);
  deepEqual(w.data(['scan']).found, ['notes']);
  w.skl(['adopt', 'shop', 'style', '--apply']);
  w.skl(['adopt', 'global', 'notes', '--apply']);
  match(w.installed(w.shop, 'style'), /v1/);
  match(w.installed(w.user, 'notes'), /v1/);
  ok(!exists(path.join(w.shop, '.cursor/skills/style')) && !exists(inCodex(w.user, 'notes')), 'no agent sees it twice');
  w.skl(['status', '--check']);
});

test('one more copy of a skill that stands here: the agent would read both', t => {
  const w = world(t);
  w.settings.global = ['wiki'];
  w.save();
  w.ready();
  skill(inCodex(w.user, 'wiki'), 'old text');
  skill(path.join(w.user, '.cursor/skills/wiki'), 'of an agent that is not connected');
  match(w.skl(['status', 'global']), /wiki +one more copy in ~\/\.codex\/skills\n[\s\S]*--keep all --from ~\/\.codex\/skills/);
  w.skl(['settle', 'global', 'wiki', '--keep', 'library', '--apply']);
  ok(!exists(inCodex(w.user, 'wiki')));
  match(w.installed(w.user, 'wiki'), /v1/);

  skill(inCodex(w.shop, 'build'), 'better');
  commit(w.shop);
  w.skl(['settle', 'shop', 'build', '--keep', 'all', '--from', '.codex/skills', '--apply']);
  match(w.library('build'), /better/);
  match(w.installed(w.shop, 'build'), /better/);
  ok(!exists(inCodex(w.shop, 'build')));
  w.skl(['status', 'shop', '--check']);
});

test('a dead link is named and taken away, a skill past the library goes to the trash or to a project', t => {
  const w = world(t);
  w.ready();
  fs.mkdirSync(path.dirname(w.claude(w.user, 'x')), { recursive: true });
  fs.symlinkSync(path.join(w.root, 'nowhere'), w.claude(w.user, 'broken'), 'junction');
  skill(w.claude(w.user, 'old'));
  skill(w.claude(w.user, 'deploy'));
  match(w.skl(['status', 'global']), /broken +a link that leads nowhere/);
  w.skl(['drop', 'global', 'broken']);
  ok(isLink(w.claude(w.user, 'broken')), 'the plan removes nothing');
  w.skl(['drop', 'global', 'broken', '--apply']);
  ok(!isLink(w.claude(w.user, 'broken')));

  const before = trashed(w);
  w.skl(['drop', 'global', 'old', '--apply']);
  ok(!exists(w.claude(w.user, 'old')) && !exists(path.join(w.lib, 'skills/old')));
  equal(trashed(w), before + 1);
  w.skl(['restore', 'old', '--apply']);
  ok(exists(w.claude(w.user, 'old')), 'and comes back to its place');

  w.skl(['drop', 'global', 'deploy', '--to', 'shop', '--apply']);
  ok(!exists(w.claude(w.user, 'deploy')));
  match(w.installed(w.shop, 'deploy'), /v1/);
  deepEqual(w.use('global'), []);
  match(w.skl(['drop', 'global', 'ghost', '--apply'], 2), /ghost/);
});

test('scan: one table of every skill, its copies and the question about each', t => {
  const w = world(t);
  const blog = repository(path.join(w.user, 'code', 'blog'));
  skill(w.at(blog, 'answers'), 'one');
  skill(w.at(blog, 'post'));
  commit(blog);
  w.ready();
  skill(w.at(w.site, 'answers'), 'two');
  commit(w.site);
  for (const name of ['deploy', 'idle', 'notes', 'post', 'far']) skill(w.claude(w.user, name));
  skill(inCodex(w.user, 'style'));
  skill(path.join(w.user, 'old', 'finder'));
  fs.symlinkSync(path.join(w.root, 'nowhere'), w.claude(w.user, 'broken'), 'junction');
  w.device.agents = ['claude-code'];
  w.saveDevice();
  loads(w, [
    [w.claude(w.user, 'deploy'), w.shop],
    [w.claude(w.user, 'deploy'), path.join(w.shop, 'src')],
    ...[w.shop, w.hub, blog].map(dir => [w.claude(w.user, 'notes'), dir]),
    [w.claude(w.user, 'far'), w.user],
  ]);
  const near = w.data(['scan']);
  const by = data => Object.fromEntries(data.skills.map(s => [s.name, s]));
  equal(by(near).post.advice, 'idle', 'the project is not known yet');

  const data = w.data(['scan', w.user]);
  const all = by(data);
  deepEqual(Object.fromEntries(Object.entries(all).map(([name, s]) => [name, s.advice])), { broken: 'dead-link', post: 'twin', style: 'aside', idle: 'idle', deploy: 'move', far: 'global', notes: 'global', answers: 'project', finder: 'loose' });
  deepEqual(all.deploy.usage.from, [{ place: 'shop', project: true, count: 2 }]);
  equal(all.notes.usage.from.length, 3);
  deepEqual(all.post.copies.map(c => [c.kind, c.connected, c.text]), [['global', true, 1], ['project', false, 1]]);
  ok(data.settled > 0);
  match(w.skl(['scan', w.user]), /called only in one or two projects[\s\S]*deploy +global +called 2: shop 2/);

  // Another project joins: now two places have different texts of one skill.
  w.settings.projects.site = { skills: [] };
  w.save();
  w.device.projects.site = w.site;
  w.saveDevice();
  const both = by(w.data(['scan', w.user])).answers;
  deepEqual([both.advice, both.texts], ['compare', 2]);
  match(w.skl(['scan', w.user]), /answers +site ≠ blog/);
  const cache = read(path.join(w.root, 'cache', 'usage.json'));
  doesNotMatch(cache, /secret/);
});

test('setup shows where each found skill lies, which texts differ and which link is dead', t => {
  const w = world(t);
  fs.rmSync(path.join(w.config, 'device.json'));
  skill(w.at(w.user, 'review'), 'one');
  skill(w.claude(w.user, 'review'), 'two');
  skill(inCodex(w.user, 'notes'));
  fs.symlinkSync(path.join(w.root, 'nowhere'), w.claude(w.user, 'broken'), 'junction');
  const plan = w.skl(['init', path.join(w.root, 'own')]);
  match(plan, /review.*different texts/);
  match(plan, /notes.*\.codex\/skills/);
  match(plan, /broken.*nowhere/);
  match(plan, /skl scan/);
});

// --- What must not be lost on the way

test('one folder of skills is a link to another: the skill lies there once', t => {
  const w = world(t);
  w.ready();
  for (const root of [w.user, w.shop]) {
    fs.rmSync(path.join(root, '.claude/skills'), { recursive: true, force: true });
    fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
    fs.mkdirSync(path.join(root, '.agents/skills'), { recursive: true });
    fs.symlinkSync(path.join(root, '.agents/skills'), path.join(root, '.claude/skills'), 'junction');
  }
  for (const name of ['old', 'deploy']) skill(w.at(w.user, name));
  w.skl(['drop', 'global', 'old', '--apply']);
  equal(w.data(['restore']).filter(e => e.name === 'old').length, 1);
  w.skl(['drop', 'global', 'deploy', '--to', 'shop', '--apply']);
  match(text(w.at(w.shop, 'deploy')), /v1/);
  skill(inCodex(w.user, 'notes'));
  w.skl(['adopt', 'global', 'notes', '--apply']);
  match(text(w.at(w.user, 'notes')), /v1/);
  skill(w.at(w.shop, 'build'), 'edit');
  w.skl(['settle', 'shop', 'build', '--keep', 'library', '--apply']);
  match(text(w.at(w.shop, 'build')), /build v1/);
});

test('a dead link goes alone, links to a moved copy go with it', t => {
  const w = world(t);
  w.ready();
  skill(inCodex(w.user, 'both'));
  fs.mkdirSync(path.dirname(w.claude(w.user, 'x')), { recursive: true });
  fs.symlinkSync(path.join(w.root, 'nowhere'), w.claude(w.user, 'both'), 'junction');
  w.skl(['drop', 'global', 'both', '--apply']);
  ok(exists(inCodex(w.user, 'both')) && !isLink(w.claude(w.user, 'both')));
  equal(row(w, 'global', 'both').code, 'aside');

  skill(w.at(w.user, 'old'));
  fs.symlinkSync(w.at(w.user, 'old'), inCodex(w.user, 'old'), 'junction');
  w.skl(['drop', 'global', 'old', '--apply']);
  ok(!isLink(inCodex(w.user, 'old')));

  // A folder outside stays, only the link to it goes.
  skill(path.join(w.root, 'dev', 'review'), 'outside');
  fs.symlinkSync(path.join(w.root, 'dev', 'review'), w.claude(w.user, 'review'), 'junction');
  skill(w.at(w.user, 'review'), 'right');
  w.skl(['adopt', 'global', 'review', '--from', '~/.agents/skills', '--apply']);
  match(w.installed(w.user, 'review'), /right/);
  match(text(path.join(w.root, 'dev', 'review')), /outside/);
});

test('a text nobody was asked about stays, and so does the copy of an agent that is not connected', t => {
  const w = world(t);
  w.device.agents = ['codex'];
  w.saveDevice();
  w.ready();
  skill(w.at(w.user, 'x'));
  skill(w.claude(w.user, 'x'));
  w.skl(['adopt', 'global', 'x', '--apply']);
  ok(exists(w.claude(w.user, 'x')), 'Claude Code has no other');

  skill(w.at(w.shop, 'build'), 'edit');
  skill(inCodex(w.shop, 'build'), 'another');
  w.skl(['settle', 'shop', 'build', '--keep', 'all', '--apply']);
  match(w.library('build'), /edit/);
  match(text(inCodex(w.shop, 'build')), /another/);
  equal(row(w, 'shop', 'build').code, 'doubled');
  match(w.skl(['settle', 'shop', 'build', '--keep', 'library', '--apply']), /\.codex[\\/]skills[\\/]build/);

  skill(w.at(w.user, 'y'), 'one');
  skill(inCodex(w.user, 'y'), 'two');
  match(w.skl(['drop', 'global', 'y', '--from', '~/.codex/skills', '--apply'], 2), /--to/);
  ok(exists(w.at(w.user, 'y')) && exists(inCodex(w.user, 'y')));
});

test('the library text instead of two others, also of a version', t => {
  const w = world(t);
  w.ready();
  skill(w.at(w.shop, 'wiki'), 'one');
  skill(path.join(w.shop, '.claude/skills/wiki'), 'two');
  commit(w.shop);
  w.skl(['settle', 'shop', 'wiki', '--keep', 'library', '--apply']);
  match(w.installed(w.shop, 'wiki'), /v1/);
  ok(w.use('shop').includes('wiki'));

  w.skl(['new', 'style', '--when', 'Style', '--apply']);
  w.skl(['variant', 'style', 'shop', '--apply']);
  w.skl(['remove', 'style', '--apply']);
  w.skl(['sync', '--apply']);
  skill(w.at(w.shop, 'style'), 'edit');
  w.skl(['settle', 'shop', 'style', '--keep', 'library', '--apply']);
  doesNotMatch(w.installed(w.shop, 'style'), /edit/);
});
