// A file of a skill that Git hides in a project: its other computers do not get it, and the library keeps it all the same.
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { assert, commit, exists, fs, git, PACKAGE, path, read, repository, skill, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;
const NOTE = 'only for me\n';
const lines = (...change) => ['one', '1', '2', '3', 'seven', 'last'].map(l => change.find(([from]) => from === l)?.[1] ?? l).join('\n');

// wiki stands in shop with a file that Git hides there, and lone() leaves the copy as a fresh clone would have it.
// more: options of the project shop.
function hiding(t, { file = 'config.local.json', text = NOTE, projects = ['shop'], shown = false, agents, more } = {}) {
  const w = world(t, { library: 'own' });
  if (agents) w.device.agents = agents;
  skill(path.join(w.lib, 'skills/wiki'), lines(['last', 'early']));
  w.settings.projects = Object.fromEntries(projects.map(id => [id, { remote: `me/${id}`, skills: ['wiki'] }]));
  w.device.projects = Object.fromEntries(projects.map(id => [id, w[id]]));
  Object.assign(w.settings.projects.shop, more);
  w.save();
  w.saveDevice();
  w.ready();
  if (!shown) fs.appendFileSync(path.join(w.shop, '.gitignore'), `${path.basename(file)}\n`);
  w.copy = w.at(w.shop, 'wiki');
  commit(w.shop);
  write(path.join(w.copy, file), text);
  if (shown) commit(w.shop);
  if (projects.length > 1) w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply']);
  w.ready();
  // The library never had this text without the file, so nothing but the file tells the copy from an edit.
  skill(path.join(w.lib, 'skills/wiki'), lines());
  w.ready();
  for (const id of projects) commit(w[id]);
  w.kept = (key = 'wiki') => path.join(w.lib, 'skills', key, file);
  equal(read(w.kept()), text);
  w.lone = () => {
    for (const dir of [w.copy, w.claude(w.shop, 'wiki')]) if (exists(path.join(dir, file))) fs.rmSync(path.join(dir, file));
  };
  return w;
}

for (const file of ['config.local.json', 'data/notes.txt', '.env'])
  test(`a copy that came without ${file} is not an edit: the plan names the file, and it comes back`, t => {
    const w = hiding(t, { file });
    w.lone();
    const plan = w.skl(['sync']);
    match(plan, new RegExp(`install +wiki .*${file.replaceAll('.', '\\.')}`));
    doesNotMatch(plan, /Into the library/);
    ok(exists(w.kept()) && !exists(path.join(w.copy, file)));
    w.skl(['sync', '--apply']);
    equal(read(w.kept()), NOTE);
    equal(read(path.join(w.copy, file)), NOTE);
    w.skl(['status', 'shop', '--check']);
  });

test('an edit made where the hidden file is not goes to the library, and the file stays in it', t => {
  const w = hiding(t);
  w.lone();
  w.edit(w.shop, 'wiki', lines(['one', 'ONE']));
  match(w.skl(['sync']), /Into the library[\s\S]*wiki.*config\.local\.json/);
  w.skl(['sync', '--apply']);
  match(w.library('wiki'), /ONE/);
  equal(read(w.kept()), NOTE);
  equal(read(path.join(w.copy, 'config.local.json')), NOTE);
  w.skl(['status', 'shop', '--check']);
});

test('the library has changed meanwhile: both edits meet, and the hidden file is still there', t => {
  const w = hiding(t);
  w.lone();
  w.edit(w.shop, 'wiki', lines(['one', 'ONE']));
  skill(path.join(w.lib, 'skills/wiki'), lines(['seven', 'SEVEN']));
  w.skl(['sync', '--apply']);
  match(w.library('wiki'), /ONE[\s\S]*SEVEN/);
  equal(read(w.kept()), NOTE);
});

test('an old copy without the hidden file is only old', t => {
  const w = hiding(t);
  w.lone();
  skill(path.join(w.lib, 'skills/wiki'), lines(['seven', 'SEVEN']));
  const plan = w.skl(['sync']);
  match(plan, /install +wiki +old version.*config\.local\.json/);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'wiki'), /SEVEN/);
  equal(read(path.join(w.copy, 'config.local.json')), NOTE);
});

for (const [keep, key] of [['all', 'wiki'], ['mine', 'wiki'], ['here', 'wiki@shop']])
  test(`settle --keep ${keep} from a copy without the hidden file keeps the file`, t => {
    const w = hiding(t, { projects: ['shop', 'site'] });
    w.lone();
    w.edit(w.shop, 'wiki', lines(['one', 'ONE']));
    if (keep !== 'here') skill(path.join(w.lib, 'skills/wiki'), lines(['seven', 'SEVEN']));
    match(w.skl(['sync'], 1), /leave alone +wiki .*config\.local\.json/);
    w.skl(['settle', 'shop', 'wiki', '--keep', keep, '--apply']);
    match(w.library(key), keep === 'all' ? /ONE[\s\S]*SEVEN/ : /ONE[\s\S]*seven/);
    equal(read(w.kept(key)), NOTE);
    equal(read(w.kept()), NOTE);
    equal(read(path.join(w.copy, 'config.local.json')), NOTE);
    w.skl(['status', 'shop', '--check']);
  });

test('a file the person has opened for everybody, and one the library held openly before, do not go either', t => {
  const w = hiding(t);
  const lock = w.lock();
  deepEqual(lock.hidden['skills/wiki'], ['config.local.json']);
  lock.hidden['skills/wiki'] = ['!config.local.json'];
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  w.lone();
  w.edit(w.shop, 'wiki', lines(['one', 'ONE']));
  w.skl(['sync', '--apply']);
  equal(read(w.kept()), NOTE);
});

test('a file that everybody sees is deleted by the project as before', t => {
  const w = hiding(t, { file: 'extra.md', shown: true });
  w.lone();
  commit(w.shop);
  w.skl(['sync', '--apply']);
  ok(!exists(w.kept()));
});

test('a skill taken out of the project goes also where its hidden file is not', t => {
  const w = hiding(t);
  w.lone();
  w.skl(['drop', 'shop', 'wiki', '--apply']);
  ok(!exists(w.copy));
  equal(read(w.kept()), NOTE);
});

test('separate copies for each agent: an edit of one is taken, the other one follows it', t => {
  const w = hiding(t, { more: { copies: true } });
  w.lone();
  w.edit(w.shop, 'wiki', lines(['one', 'ONE']));
  w.skl(['sync', '--apply']);
  for (const dir of [w.at(w.shop, 'wiki'), w.claude(w.shop, 'wiki')]) {
    match(read(path.join(dir, 'SKILL.md')), /ONE/);
    equal(read(path.join(dir, 'config.local.json')), NOTE);
  }
  match(w.skl(['sync']), /Nothing to change/);
  match(w.library('wiki'), /ONE/);
});

for (const [agents, more] of [[['codex'], {}], [undefined, {}], [undefined, { copies: true }]])
  test(`a copy without the file gives way to the global skill, ${agents ?? 'two agents'}, ${JSON.stringify(more)}`, t => {
    const w = hiding(t, { agents, more });
    w.lone();
    w.skl(['add', 'global', 'wiki', '--apply']);
    ok(!exists(w.copy));
    equal(read(w.kept()), NOTE);
    w.skl(['status', '--check']);
  });

test('a copy that has moved to a version of the skill is not an edit either', t => {
  const w = hiding(t);
  w.lone();
  w.skl(['variant', 'wiki', 'shop', '--apply']);
  equal(read(w.kept('wiki@shop')), NOTE);
  equal(read(path.join(w.copy, 'config.local.json')), NOTE);
  w.skl(['status', 'shop', '--check']);
});

test('a project that holds the file openly may delete it', t => {
  const w = hiding(t, { projects: ['shop', 'site'] });
  commit(w.site);
  fs.rmSync(path.join(w.at(w.site, 'wiki'), 'config.local.json'));
  commit(w.site);
  match(w.skl(['sync'], 1), /site[\s\S]*leave alone +wiki/);
});

// A second computer: the library and shop come there from their repositories. on(who) says whose program runs.
function twoComputers(t, { before = () => {}, ...options } = {}) {
  const w = hiding(t, options);
  const cloud = name => {
    const at = repository(path.join(w.root, `cloud-${name}`));
    git(at, 'config', 'receive.denyCurrentBranch', 'updateInstead');
    return at;
  };
  const [hub, shop] = [cloud('library'), cloud('shop')];
  git(w.lib, 'remote', 'add', 'origin', hub);
  before(w);
  if (git(w.lib, 'status', '--porcelain').trim()) commit(w.lib);
  git(w.lib, 'push', '-q', '-u', 'origin', 'main');
  git(w.shop, 'push', '-q', shop, 'main');
  const env = w.env;
  const second = { user: path.join(w.root, 'user2'), config: path.join(w.root, 'config2'), shop: path.join(w.root, 'two/shop'), lib: path.join(w.root, 'user2/skill-library') };
  fs.mkdirSync(second.user);
  git(w.root, 'clone', '-q', shop, second.shop);
  git(second.shop, 'remote', 'set-url', 'origin', 'https://github.com/me/shop.git');
  second.copy = w.at(second.shop, 'wiki');
  const on = who => (w.env = () => ({ ...env(), SKL_HOME: who.user, SKL_CONFIG_DIR: who.config, SKL_CACHE_DIR: path.join(who.config, 'cache') }));
  on(second);
  w.skl(['connect', `file://${hub}`, '--agents', 'codex,claude-code', '--projects', path.join(w.root, 'two'), '--apply']);
  return { w, second, on, hub };
}
// The library keeps .env on the first computer only, and its repository has everything else.
const withoutKeys = { file: '.env', text: 'TOKEN=1\n', before: w => {
  fs.appendFileSync(path.join(w.lib, '.gitignore'), '/skills/wiki/.env\n');
  w.skl(['save', '--message', 'without keys', '--apply']);
  ok(!git(w.lib, 'ls-files').includes('.env'));
} };

test('two computers: the second one never had the hidden file in its project, and neither of them loses it', t => {
  const { w, second, on } = twoComputers(t);
  ok(!exists(path.join(second.copy, 'config.local.json')));
  w.edit(second.shop, 'wiki', lines(['one', 'ONE']));
  match(w.skl(['sync']), /config\.local\.json/);
  w.skl(['sync', '--apply']);
  w.skl(['save', '--apply']);
  equal(read(path.join(second.lib, 'skills/wiki/config.local.json')), NOTE);
  equal(read(path.join(second.copy, 'config.local.json')), NOTE);
  on(w);
  w.skl(['pull']);
  w.skl(['sync', '--apply']);
  match(w.library('wiki'), /ONE/);
  equal(read(w.kept()), NOTE);
  equal(read(path.join(w.copy, 'config.local.json')), NOTE);
});

test('.env stays on the first computer: the second one sees no edit, and an edit made there comes to both', t => {
  const { w, second, on } = twoComputers(t, withoutKeys);
  w.skl(['status', 'shop', '--check']);
  const marks = read(path.join(second.shop, '.agents/skills.lock.json'));
  w.skl(['sync', '--apply']);
  equal(read(path.join(second.shop, '.agents/skills.lock.json')), marks);
  w.edit(second.shop, 'wiki', lines(['one', 'ONE']));
  // The library has moved on meanwhile, so the edit meets the text it began from.
  skill(path.join(second.lib, 'skills/wiki'), lines(['seven', 'SEVEN']));
  match(w.skl(['sync']), /Into the library/);
  w.skl(['sync', '--apply']);
  match(w.installed(second.shop, 'wiki'), /ONE[\s\S]*SEVEN/);
  w.skl(['save', '--apply']);
  on(w);
  w.skl(['pull']);
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'wiki'), /ONE[\s\S]*SEVEN/);
  for (const at of [w.kept(), path.join(w.copy, '.env')]) equal(read(at), 'TOKEN=1\n');
});

test('the second computer has another .env in the project: it goes to the library there, like any hidden file', t => {
  const { w, second } = twoComputers(t, withoutKeys);
  write(path.join(second.copy, '.env'), 'TOKEN=2\n');
  skill(path.join(second.lib, 'skills/wiki'), lines(['seven', 'SEVEN']));
  w.skl(['sync', '--apply']);
  match(w.installed(second.shop, 'wiki'), /SEVEN/);
  for (const at of [second.copy, path.join(second.lib, 'skills/wiki')]) equal(read(path.join(at, '.env')), 'TOKEN=2\n');
});

for (const [name, answer] of [['takes it to the library', 'all'], ['puts the copy into the trash', 'library']])
  test(`the same .env was carried to the second computer by hand: a new text waits for a word, which ${name}`, t => {
    const { w, second } = twoComputers(t, withoutKeys);
    const own = path.join(second.copy, '.env');
    write(own, 'TOKEN=1\n');
    w.skl(['status', 'shop', '--check']);
    skill(path.join(second.lib, 'skills/wiki'), lines(['seven', 'SEVEN']));
    match(w.skl(['sync', '--apply'], 1), /the library does not have \.env from this copy/);
    equal(read(own), 'TOKEN=1\n');
    w.skl(['settle', 'shop', 'wiki', '--keep', answer, '--apply']);
    w.skl(['sync', '--apply']);
    match(w.installed(second.shop, 'wiki'), /SEVEN/);
    equal(exists(own), answer === 'all');
    if (answer === 'library') return match(w.skl(['restore']), /wiki/);
    equal(read(path.join(second.lib, 'skills/wiki/.env')), 'TOKEN=1\n');
  });

test('the only .env of the second computer survives when the skill leaves, and the choice of the library takes the skill away', t => {
  const { w, second } = twoComputers(t, withoutKeys);
  const own = path.join(second.copy, '.env');
  write(own, 'TOKEN=1\n');
  match(w.skl(['drop', 'shop', 'wiki', '--apply'], 1), /\.env from this copy/);
  ok(exists(own));
  w.skl(['settle', 'shop', 'wiki', '--keep', 'library', '--apply']);
  ok(!exists(second.copy));
  deepEqual(JSON.parse(read(path.join(second.lib, 'skills.json'))).projects.shop.skills, []);
  match(w.skl(['restore']), /wiki/);
});

test('the only .env of the second computer survives when its copy gives way to the shared one', t => {
  const { w, second } = twoComputers(t, { ...withoutKeys, more: { copies: true } });
  const own = path.join(w.claude(second.shop, 'wiki'), '.env');
  write(own, 'TOKEN=1\n');
  match(w.skl(['set', 'shop', 'files', 'links', '--apply'], 1), /\.env from this copy/);
  ok(exists(own));
  w.skl(['sync', '--apply'], 1);
  ok(exists(own));
});

test('both computers write down the same skill: a new text of the library is no edit for either of them', t => {
  const { w, second, on } = twoComputers(t, withoutKeys);
  skill(path.join(second.lib, 'skills/wiki'), lines(['one', 'ONE']));
  w.skl(['sync', '--apply']);
  w.skl(['save', '--apply']);
  const marks = '.agents/skills.lock.json';
  on(w);
  w.skl(['pull']);
  // Something else is saved before the project gets its fresh copy.
  skill(path.join(w.lib, 'skills/other'), 'other');
  w.skl(['save', '--apply']);
  // What Git of the project brings.
  for (const [from, to] of [[path.join(second.shop, marks), path.join(w.shop, marks)], [path.join(second.copy, 'SKILL.md'), path.join(w.copy, 'SKILL.md')]]) fs.copyFileSync(from, to);
  w.skl(['sync', '--apply']);
  const mine = read(path.join(w.shop, marks));
  skill(path.join(w.lib, 'skills/wiki'), lines(['one', 'ONE'], ['seven', 'SEVEN']));
  const plan = w.skl(['sync']);
  match(plan, /install +wiki +old version/);
  doesNotMatch(plan, /Into the library|changed/);
  w.skl(['sync', '--apply']);
  equal(read(path.join(w.copy, '.env')), 'TOKEN=1\n');
  equal(mine, read(path.join(second.shop, marks)));
});

test('pull does not replace a file that Git ignores here, and the way out leaves nothing to save', t => {
  const { w, second, on, hub } = twoComputers(t, { ...withoutKeys, file: 'config.local.json', before: w => {
    fs.appendFileSync(path.join(w.lib, '.gitignore'), '/skills/wiki/config.local.json\n');
    w.skl(['save', '--apply']);
  } });
  write(path.join(second.copy, 'config.local.json'), 'TOKEN=2\n');
  w.skl(['settle', 'shop', 'wiki', '--keep', 'all', '--apply']);
  // Here the person lets it in, against the rule of the first computer.
  git(second.lib, 'add', '-f', 'skills/wiki/config.local.json');
  w.skl(['save', '--apply']);
  ok(git(hub, 'ls-files').includes('skills/wiki/config.local.json'));
  on(w);
  const stop = w.skl(['pull'], 2);
  match(stop, /skills\/wiki\/config\.local\.json[\s\S]*mv "/);
  equal(read(w.kept()), 'TOKEN=1\n');
  const [, from, to] = stop.match(/mv "(.+?)" "(.+?)"/);
  fs.renameSync(from, to);
  w.skl(['pull']);
  equal(read(w.kept()), 'TOKEN=2\n');
  equal(read(to), 'TOKEN=1\n');
  match(w.skl(['save']), /No changed files/);
});

// --- On the computer that has the whole text a file that is gone is gone

test('a hidden file that the library has replaced does not come back from the project', t => {
  const w = hiding(t, { file: 'dist/old.js' });
  fs.renameSync(w.kept(), path.join(w.lib, 'skills/wiki/dist/new.js'));
  match(w.skl(['sync']), /install +wiki +old version\n/);
  w.skl(['sync', '--apply']);
  commit(w.shop);
  match(w.skl(['sync']), /Nothing to change/);
  ok(!exists(w.kept()) && !exists(path.join(w.copy, 'dist/old.js')) && exists(path.join(w.copy, 'dist/new.js')));
});

test('.env taken out of the library leaves the project too, also when it never was in its repository', t => {
  const w = hiding(t, { file: '.env' });
  withoutKeys.before(w);
  fs.rmSync(w.kept());
  match(w.skl(['sync']), /install +wiki +old version\n/);
  w.skl(['sync', '--apply']);
  ok(!exists(path.join(w.copy, '.env')));
  w.skl(['sync']);
  ok(!exists(w.kept()));
});

test('.env that a project holds openly and deletes is an edit, also when the library keeps it out of its repository', t => {
  const w = hiding(t, { file: '.env', shown: true });
  withoutKeys.before(w);
  w.lone();
  commit(w.shop);
  match(w.skl(['sync']), /Into the library[\s\S]*wiki/);
  w.skl(['sync', '--apply']);
  ok(!exists(w.kept()) && !exists(path.join(w.copy, '.env')));
});

// --- Files with keys and the repository of the library

const KEY = `npm_${'k3Zq8Wm2Xv7Tb5Ls9Rd4'}${'Hf6Jp1Nc0Gy3Ae8U'}`;
// The library has a repository elsewhere, and wiki has come from a project with .env in it.
function keyed(t, more = {}) {
  const w = world(t, { library: 'own' });
  w.cloud = w.remote('library');
  w.skl(['sync', '--apply']);
  commit(w.lib);
  git(w.lib, 'remote', 'add', 'origin', w.cloud.dir);
  git(w.lib, 'push', '-q', '-u', 'origin', 'main');
  const at = w.at(w.shop, 'lint');
  skill(at);
  write(path.join(w.shop, '.gitignore'), ['.env', ...Object.keys(more).map(f => path.basename(f))].join('\n'));
  for (const [file, text] of Object.entries({ '.env': 'TOKEN=1\n', ...more })) write(path.join(at, file), text);
  w.skl(['adopt', 'shop', 'lint', '--apply']);
  return w;
}

test('.env does not enter the repository of the library without a word, everything else is saved', t => {
  const w = keyed(t, { 'local.json': `{ "token": "${KEY}" }\n`, 'notes.txt': NOTE });
  const plan = w.skl(['save'], 1);
  match(plan, /Not saved without your word[\s\S]*skills\/lint\/\.env\n[\s\S]*skills\/lint\/local\.json\n[\s\S]*skl save --accept --apply[\s\S]*\/skills\/lint\/\.env/);
  ok(!plan.includes(KEY));
  match(w.skl(['save', '--apply'], 1), /Saved[\s\S]*skills\/lint\/\.env/);
  const sent = () => w.cloud.list().filter(f => f.startsWith('skills/lint/'));
  deepEqual(sent(), ['skills/lint/SKILL.md', 'skills/lint/notes.txt']);
  match(w.skl(['doctor']), /Files with keys wait for your word, they are not saved: skills\/lint\/\.env, skills\/lint\/local\.json/);
  // Nothing else waits, so the other computer's work can be fetched.
  w.skl(['pull']);

  // One stays here for good, the other is let in.
  fs.appendFileSync(path.join(w.lib, '.gitignore'), `${w.data(['save'], 1).asks.find(a => a.file.endsWith('.env')).ignore}\n`);
  w.skl(['save', '--accept', '--apply']);
  deepEqual(sent(), ['skills/lint/SKILL.md', 'skills/lint/local.json', 'skills/lint/notes.txt']);
  doesNotMatch(w.skl(['save']), /\.env/);
  match(w.skl(['leave']), /These files are only in it[\s\S]*skills\/lint\/\.env/);
});

test('a consent is given to the text that was shown', t => {
  const w = keyed(t);
  w.skl(['save'], 1);
  write(path.join(w.lib, 'skills/lint/.env'), 'TOKEN=2\n');
  w.skl(['save', '--accept', '--apply'], 1);
  ok(!w.cloud.list().includes('skills/lint/.env'));
  // The answer has shown it, so the next word is about this text.
  w.skl(['save', '--accept', '--apply']);
  equal(w.cloud.read('skills/lint/.env'), 'TOKEN=2');
});

test('what the repository holds already stays there and is named', t => {
  const w = keyed(t);
  commit(w.lib);
  git(w.lib, 'push', '-q');
  match(w.skl(['save']), /holds files with keys: skills\/lint\/\.env[\s\S]*git -C ".+" rm -q --cached -- "skills\/lint\/\.env"/);
  match(w.skl(['doctor']), /Files with keys that its repository holds[^\n]*skills\/lint\/\.env/);
  write(path.join(w.lib, 'skills/lint/.env'), 'TOKEN=2\n');
  match(w.skl(['save']), / {2}skills\/lint\/\.env\n/);
  w.skl(['save', '--apply']);
  equal(w.cloud.read('skills/lint/.env'), 'TOKEN=2');
});

test('a key written later into a file that the repository holds without one waits too', t => {
  const w = keyed(t, { 'local.json': '{ "token": "" }\n' });
  w.skl(['save', '--apply'], 1);
  equal(w.cloud.read('skills/lint/local.json'), '{ "token": "" }');
  write(path.join(w.lib, 'skills/lint/local.json'), `{ "token": "${KEY}" }\n`);
  skill(path.join(w.lib, 'skills/lint'), 'v2');
  match(w.skl(['save'], 1), /Not saved without your word[\s\S]*local\.json {2}the repository has its earlier text, without a key/);
  w.skl(['save', '--apply'], 1);
  equal(w.cloud.read('skills/lint/local.json'), '{ "token": "" }');
  match(w.cloud.read('skills/lint/SKILL.md'), /v2/);
  w.skl(['save', '--accept', '--apply']);
  match(w.cloud.read('skills/lint/local.json'), /npm_/);
  // It is let in now, and is named from here on.
  match(w.skl(['save']), /holds files with keys: .*local\.json/);
});

test('a key that is taken out of the project again is not written back', t => {
  const w = keyed(t, { 'local.json': '{ "token": "" }\n' });
  w.skl(['save', '--apply'], 1);
  const [here, there] = [w.at(w.shop, 'lint'), path.join(w.lib, 'skills/lint')].map(dir => path.join(dir, 'local.json'));
  w.skl(['sync', '--apply']);
  commit(w.shop);
  write(here, `{ "token": "${KEY}" }\n`);
  w.skl(['sync', '--apply']);
  match(read(there), /npm_/);
  w.skl(['save', '--apply'], 1);
  write(here, '{ "token": "" }\n');
  w.skl(['sync', '--apply']);
  for (const at of [here, there]) equal(read(at), '{ "token": "" }\n');
});

test('a key written after "git add" waits too', t => {
  const w = keyed(t, { 'local.json': '{ "token": "" }\n' });
  git(w.lib, 'add', 'skills/lint/local.json');
  write(path.join(w.lib, 'skills/lint/local.json'), `{ "token": "${KEY}" }\n`);
  w.skl(['save', '--apply'], 1);
  equal(w.cloud.read('skills/lint/local.json'), '{ "token": "" }');
});

test('a file with keys that lands openly in another project is named before the installing and after it', t => {
  const w = keyed(t);
  match(w.skl(['add', 'hub', 'lint']), /install +lint +not installed\. Git of this project does not hide \.agents\/skills\/lint\/\.env/);
  w.skl(['add', 'hub', 'lint', '--apply']);
  const said = w.skl(['status', 'hub', '--check'], 1);
  const [, rule] = said.match(/add to \.gitignore of the project: (\S+)/);
  write(path.join(w.hub, '.gitignore'), `${rule}\n`);
  w.skl(['status', 'hub', '--check']);
  // The project it came from hides it.
  w.skl(['status', 'shop', '--check']);
});

test('what the fingerprint of a skill does not count is not written down', t => {
  const w = keyed(t);
  fs.appendFileSync(path.join(w.lib, '.gitignore'), '.DS_Store\n/skills/lint/.env\n');
  write(path.join(w.lib, 'skills/wiki/.DS_Store'), 'x');
  w.skl(['save', '--apply']);
  deepEqual(Object.values(w.lock().partial).map(p => p.without), [['.env']]);
});

test('the way the plan names keeps a key here and takes the earlier text out of the repository', t => {
  const w = keyed(t, { 'local.json': '{ "token": "" }\n' });
  w.skl(['save', '--apply'], 1);
  write(path.join(w.lib, 'skills/lint/local.json'), `{ "token": "${KEY}" }\n`);
  const plan = w.skl(['save'], 1);
  fs.appendFileSync(path.join(w.lib, '.gitignore'), w.data(['save'], 1).asks.map(a => `${a.ignore}\n`).join(''));
  for (const [, at, file] of plan.matchAll(/git -C "(.+?)" rm -q --cached -- "(.+?)"/g)) git(at, 'rm', '-q', '--cached', '--', file);
  w.skl(['save', '--apply']);
  ok(!w.cloud.list().includes('skills/lint/local.json'));
  match(read(path.join(w.lib, 'skills/lint/local.json')), /npm_/);
});

test('a hidden text with a key under a name that the library holds openly waits too', t => {
  const w = keyed(t);
  write(path.join(w.lib, 'skills/lint/config.json'), '{}\n');
  w.agree(['save']);
  w.skl(['sync', '--apply']);
  fs.appendFileSync(path.join(w.shop, '.gitignore'), '\nconfig.json\n');
  write(path.join(w.at(w.shop, 'lint'), 'config.json'), `{ "token": "${KEY}" }\n`);
  w.skl(['settle', 'shop', 'lint', '--keep', 'all', '--apply']);
  match(read(path.join(w.lib, 'skills/lint/config.json')), /npm_/);
  w.skl(['save', '--apply'], 1);
  equal(w.cloud.read('skills/lint/config.json'), '{}');
});

test('hidden files with the names of keys and certificates wait too', t => {
  const w = keyed(t, { '.npmrc': 'a=b\n', 'id_ed25519': 'x\n', 'server.pem': 'x\n', 'notes.txt': NOTE });
  deepEqual(w.data(['save'], 1).asks.map(a => path.basename(a.file)).sort(), ['.env', '.npmrc', 'id_ed25519', 'server.pem']);
});

test('names with spaces, quotes and signs of patterns wait too, and their lines of .gitignore keep them', t => {
  const w = keyed(t);
  const odd = process.platform === 'win32' ? ['my notes/.env', '[a]/.env.local'] : ['my notes/.env', '[a]/.env.local', 'say "hi"/.env', 'star*/.env', 'ключ/.env'];
  for (const f of odd) write(path.join(w.lib, 'skills/lint', f), 'TOKEN=1\n');
  w.skl(['save', '--apply'], 1);
  ok(!w.cloud.list().some(f => f.includes('.env')), w.cloud.list().join());
  const { asks, dirty } = w.data(['save'], 1);
  deepEqual([asks.length, dirty], [odd.length + 1, []]);
  fs.appendFileSync(path.join(w.lib, '.gitignore'), asks.map(a => `${a.ignore}\n`).join(''));
  deepEqual(w.data(['save']).asks, []);
});

// --- Small things around them

test('a copy with a Git of its own is not replaced: the plan names the reason and the way out', t => {
  const w = hiding(t);
  repository(w.copy);
  skill(path.join(w.lib, 'skills/wiki'), lines(['one', 'ONE']));
  const plan = w.skl(['sync'], 1);
  match(plan, /leave alone +wiki +its folder has a Git of its own, .*\.git[\s\S]*delete/);
  w.skl(['sync', '--apply'], 1);
  ok(exists(path.join(w.copy, '.git')));
  fs.rmSync(path.join(w.copy, '.git'), { recursive: true });
  w.skl(['sync', '--apply']);
  match(w.installed(w.shop, 'wiki'), /ONE/);
});

for (const [name, args] of [['the skill leaves the project', ['drop', 'shop', 'wiki']], ['the skill is for other agents now', ['only', 'wiki', 'claude-code']]])
  test(`a copy with a Git of its own is named also when ${name}`, t => {
    const w = hiding(t);
    repository(path.join(w.copy, 'deep'));
    write(path.join(w.copy, 'deep/.git/mine'), 'history\n');
    match(w.skl([...args, '--apply'], 1), /its folder has a Git of its own, .*deep.*\.git/);
    ok(exists(path.join(w.copy, 'deep/.git/mine')));
    match(w.skl(['sync', '--apply'], 1), /a Git of its own/);
    ok(exists(path.join(w.copy, 'deep/.git/mine')));
    fs.rmSync(path.join(w.copy, 'deep'), { recursive: true });
    w.skl(['sync', '--apply']);
    ok(!exists(w.copy));
  });

test('the plan of settle --keep library says what --apply does, also when the texts do not fit together', t => {
  const w = hiding(t);
  w.edit(w.shop, 'wiki', lines(['one', 'ONE of shop']));
  const plan = w.skl(['settle', 'shop', 'wiki', '--keep', 'library']);
  match(plan, /The library's text takes the place[\s\S]*--apply/);
  doesNotMatch(plan, /Into the library|Nothing to change|Need a decision/);
  skill(path.join(w.lib, 'skills/wiki'), lines(['one', 'ONE of the library']));
  doesNotMatch(w.skl(['settle', 'shop', 'wiki', '--keep', 'library']), /Need a decision/);
  match(w.installed(w.shop, 'wiki'), /ONE of shop/);
  w.skl(['settle', 'shop', 'wiki', '--keep', 'library', '--apply']);
  match(w.installed(w.shop, 'wiki'), /ONE of the library/);
});

test('the plan of settle refuses what cannot be done, names hidden files and writes nothing', t => {
  const w = hiding(t, { projects: ['shop', 'site'] });
  match(w.skl(['settle', 'shop', 'nobody', '--keep', 'all'], 2), /has no skill nobody/);
  write(path.join(w.copy, 'secret.txt'), NOTE);
  fs.appendFileSync(path.join(w.shop, '.gitignore'), 'secret.txt\n');
  commit(w.shop);
  const before = w.library('wiki');
  match(w.skl(['settle', 'shop', 'wiki', '--keep', 'all']), /goes to the library[\s\S]*Git hides these files[\s\S]*skills\/wiki\/secret\.txt[\s\S]*--apply/);
  ok(!exists(path.join(w.lib, 'skills/wiki/secret.txt')));
  // Two texts that do not fit together: the plan says so and lays nothing out.
  w.edit(w.shop, 'wiki', lines(['one', 'ONE of shop']));
  skill(path.join(w.lib, 'skills/wiki'), lines(['one', 'ONE of the library']));
  match(w.skl(['settle', 'shop', 'wiki', '--keep', 'all'], 2), /the same lines were changed in both texts/);
  deepEqual(w.data(['resolve']), []);
  ok(before);
});

test('update --skip skips also with --apply', t => {
  const w = world(t);
  w.ready();
  w.publish('build', 'build v2');
  w.skl(['update']);
  match(w.skl(['update', w.src, '--skip', '--apply']), /Hidden until the next version/);
  match(w.library('build'), /build v1/);
});

test('update --skip with a skill names the source that is skipped as a whole', t => {
  const w = world(t);
  w.ready();
  w.publish('build', 'build v2');
  w.skl(['update']);
  const [way] = w.skl(['update', 'build', '--skip'], 2).match(/skl update .+ --skip/);
  w.skl(way.split(' ').slice(1));
  doesNotMatch(w.skl(['update']), /build v2/);
});

test('a command that has not read the settings of a stand does not reach the person’s own library', t => {
  const w = world(t);
  const env = { ...w.env(), HOME: w.user, USERPROFILE: w.user };
  for (const name of ['SKL_HOME', 'SKL_CONFIG_DIR', 'SKL_CACHE_DIR']) delete env[name];
  const run = (program, cwd, more) => spawnSync(process.execPath, [program, 'status'], { cwd, encoding: 'utf8', env: { ...env, ...more } });
  // The installed program, without its sources around it.
  const installed = path.join(w.root, 'installed');
  for (const part of ['bin', 'src', 'skill', 'package.json']) fs.cpSync(path.join(PACKAGE, part), path.join(installed, part), { recursive: true });
  const program = path.join(installed, 'bin/skl.mjs');
  const checkout = path.join(w.root, 'checkout');
  write(path.join(checkout, '.evidence/stand/.skl-stand'), '');
  fs.mkdirSync(path.join(checkout, 'src'));
  for (const cwd of [checkout, path.join(checkout, 'src'), path.join(checkout, '.evidence'), path.join(checkout, '.evidence/stand')]) {
    const { status, stderr } = run(program, cwd);
    equal(status, 2);
    match(stderr, /A stand is here[\s\S]*env\.sh/);
  }
  // The panel and the tab in Herdr have ways in of their own.
  const other = (file, cwd, args, input) => spawnSync(process.execPath, [path.join(installed, file), ...args], { cwd, encoding: 'utf8', env, input }).stdout;
  match(other('src/panel/worker.mjs', checkout, [], '{"action":"state"}'), /A stand is here/);
  match(other('src/herdr/ask.mjs', checkout, ['{"ask":"look"}']), /A stand is here/);
  match(run(program, w.root).stderr, /No library on this computer yet/);
  // The sources refuse everywhere, and name the stand they already have.
  write(path.join(installed, 'tests/stand.mjs'), '');
  write(path.join(installed, '.git'), '');
  match(run(program, w.root).stderr, /from its sources[\s\S]*node tests\/stand\.mjs/);
  write(path.join(installed, '.evidence/stand/.skl-stand'), '');
  match(run(program, w.root).stderr, /from its sources[\s\S]*env\.sh/);
  doesNotMatch(run(program, checkout, { SKL_CONFIG_DIR: w.config }).stderr, /stand/);
});
