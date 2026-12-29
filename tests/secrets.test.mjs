// A file with keys in a skill: it leaves this computer only by the word of the person.
import test from 'node:test';
import { assert, commit, exists, fs, git, path, read, skill, world, write } from './world.mjs';

const { match, doesNotMatch, deepEqual, equal, ok } = assert;
const NOTE = 'only for me\n';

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

test('a key that comes back to the project is taken again', t => {
  const w = keyed(t, { 'local.json': '{ "token": "" }\n' });
  w.skl(['save', '--apply'], 1);
  w.skl(['sync', '--apply']);
  commit(w.shop);
  const [here, there] = [w.at(w.shop, 'lint'), path.join(w.lib, 'skills/lint')].map(dir => path.join(dir, 'local.json'));
  const key = `{ "token": "${KEY}" }\n`;
  for (const text of [key, '{ "token": "" }\n', key]) {
    write(here, text);
    w.skl(['sync', '--apply']);
    for (const at of [here, there]) equal(read(at), text);
    w.skl(['save', '--apply'], 1);
  }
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
  match(w.skl(['add', 'hub', 'lint']), /install +lint +not installed\. Git of this project does not hide files with keys, .*: \.agents\/skills\/lint\/\.env/);
  w.skl(['add', 'hub', 'lint', '--apply']);
  const said = w.skl(['status', 'hub', '--check'], 1);
  const [, rule] = said.match(/add to \.gitignore of the project: (\S+)/);
  write(path.join(w.hub, '.gitignore'), `${rule}\n`);
  w.skl(['status', 'hub', '--check']);
  // The project it came from hides it.
  w.skl(['status', 'shop', '--check']);
});

test('the warning about an open key names odd names as .gitignore reads them, and sees through a link', { skip: process.platform === 'win32' }, t => {
  const w = keyed(t);
  write(path.join(w.lib, 'skills/lint/[a]/.env'), 'TOKEN=1\n');
  fs.mkdirSync(path.join(w.hub, 'tools'));
  fs.rmSync(path.join(w.hub, '.agents/skills'), { recursive: true, force: true });
  fs.symlinkSync('../tools', path.join(w.hub, '.agents/skills'));
  w.skl(['add', 'hub', 'lint', '--apply']);
  const [, rules] = w.skl(['status', 'hub']).match(/each on a line of its own:\n((?: {6}\/.+\n)+)/);
  match(rules, /^ +\/tools\/lint\//);
  write(path.join(w.hub, '.gitignore'), rules.replaceAll('      ', ''));
  doesNotMatch(w.skl(['status', 'hub']), /with keys/);
});

test('a harmless file with such a name, and one that the author gives to everybody, are no keys in another project', t => {
  const w = keyed(t, { 'tokens.json': '{}\n' });
  fs.rmSync(path.join(w.at(w.shop, 'lint'), '.env'));
  fs.rmSync(path.join(w.lib, 'skills/lint/.env'));
  write(path.join(w.author, 'skills/dev/build/.env'), 'PORT=80\n');
  commit(w.author);
  w.skl(['update']);
  w.skl(['update', '--apply']);
  ok(exists(path.join(w.lib, 'skills/build/.env')));
  w.skl(['add', 'hub', 'lint', 'build', '--apply']);
  doesNotMatch(w.skl(['status', 'hub']), /with keys/);
});

test('what the fingerprint of a skill does not count is not written down', t => {
  const w = keyed(t);
  fs.appendFileSync(path.join(w.lib, '.gitignore'), '.DS_Store\n/skills/lint/.env\n');
  write(path.join(w.lib, 'skills/wiki/.DS_Store'), 'x');
  w.skl(['save', '--apply']);
  // Of the two skills only the one that lacks a file on the other computers.
  equal(Object.keys(w.lock().partial).length, 1);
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
