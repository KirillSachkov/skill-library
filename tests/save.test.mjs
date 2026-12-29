// skl save sends the published packs after the library, and every place says how far a public copy is behind.
import test from 'node:test';
import { assert, commit, fs, git, path, read, repository, skill, team, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;

// A library in its own Git with a repository elsewhere, and two published packs: team (wiki, build, test) and notes (wiki, notes).
function published(t) {
  const w = team(t, { library: 'own' });
  skill(path.join(w.lib, 'skills/notes'));
  skill(path.join(w.lib, 'skills/diary'));
  w.made('notes', 'diary');
  w.settings.packs.notes = { when: 'something is written down', skills: ['wiki', 'notes'] };
  w.save();
  w.cloud = repository(path.join(w.root, 'cloud'));
  git(w.cloud, 'config', 'receive.denyCurrentBranch', 'ignore');
  commit(w.lib);
  git(w.lib, 'remote', 'add', 'origin', w.cloud);
  git(w.lib, 'push', '-q', '-u', 'origin', 'main');
  w.repos = { team: w.remote('team'), notes: w.remote('notes') };
  for (const [name, r] of Object.entries(w.repos)) w.skl(['pack', 'publish', name, '--to', r.to, '--apply']);
  w.skl(['save', '--apply']);
  w.text = (name, body) => skill(path.join(w.lib, 'skills', name), body);
  w.behind = () => w.data(['pack']).filter(p => p.published?.behind).map(p => p.id);
  w.saved = () => [git(w.lib, 'status', '--porcelain', '--branch'), git(w.cloud, 'rev-parse', 'main') === git(w.lib, 'rev-parse', 'main')];
  return w;
}

test('save names the packs that will go, then sends every one that has changed', t => {
  const w = published(t);
  w.text('wiki', 'v2');
  const plan = w.skl(['save']);
  match(plan, /skills\/wiki\/SKILL\.md[\s\S]*team +→ file:.*team\.git +~ wiki[\s\S]*notes +→ file:.*notes\.git +~ wiki/);
  deepEqual(w.repos.team.log(), ['Publish team']);

  const out = w.skl(['save', '--apply']);
  match(out, /Saved[\s\S]*team[\s\S]*Update wiki[\s\S]*notes[\s\S]*Update wiki/);
  for (const [name, r] of Object.entries(w.repos)) {
    deepEqual(r.log(), ['Update wiki', `Publish ${name}`]);
    match(r.read('skills/wiki/SKILL.md'), /v2/);
  }
  // The records of what was sent are in the repository of the library too.
  deepEqual(w.behind(), []);
  deepEqual(w.saved(), ['## main...origin/main', true]);
  deepEqual(git(w.lib, 'log', '-2', '--format=%s').split('\n'), ['Record the sending of packs: team, notes', 'Update the skill library']);
});

test('a change outside the published packs sends nothing, a skill of one pack goes to that pack only', t => {
  const w = published(t);
  w.text('diary', 'v2');
  w.text('notes', 'v2');
  const { packs } = w.data(['save', '--apply']);
  deepEqual(packs.map(p => [p.pack, p.result]), [['notes', 'sent']]);
  deepEqual([w.repos.team.log().length, w.repos.notes.log().length], [1, 2]);
  ok(!w.repos.notes.list().some(f => f.includes('diary')));
  w.text('diary', 'v3');
  doesNotMatch(w.skl(['save']), /packs|team|notes/);
  deepEqual(w.data(['save', '--apply']).packs, []);
  equal(git(w.lib, 'log', '-1', '--format=%s'), 'Update the skill library');
});

test('a pack that is stopped: the plan warns, the library is saved, the others go, the next save tries again', t => {
  const w = published(t);
  w.text('notes', 'write to alice@corp.io');
  w.skl(['mode', 'build', 'name', '--apply']);
  const plan = w.skl(['save'], 1);
  match(plan, /notes → [\s\S]*An e-mail address: skills\/notes\/SKILL\.md:5[\s\S]*alice@corp\.io[\s\S]*skl pack publish notes/);
  equal(git(w.lib, 'log', '--format=%s').split('\n').length, 2);

  const out = w.skl(['save', '--apply'], 1);
  match(out, /Saved[\s\S]*team[\s\S]*Update build[\s\S]*Stopped[\s\S]*skills\/notes\/SKILL\.md:5[\s\S]*skl pack publish notes/);
  match(git(w.cloud, 'show', 'main:skills/notes/SKILL.md'), /alice/);
  deepEqual([w.repos.team.log()[0], w.repos.notes.log()], ['Update build', ['Publish notes']]);
  deepEqual(w.saved(), ['## main...origin/main', true]);

  // The library has nothing new, and the pack still waits.
  match(w.skl(['save', '--apply'], 1), /Stopped/);
  w.skl(['pack', 'publish', 'notes', '--accept', '--apply']);
  match(w.repos.notes.read('skills/notes/SKILL.md'), /alice/);
  w.skl(['save', '--apply']);
  deepEqual(w.behind(), []);
});

test('a repository that cannot be reached: it is named, the rest goes, and the next save finishes the work', t => {
  const w = published(t);
  w.text('wiki', 'v2');
  const { dir } = w.repos.team;
  fs.renameSync(dir, `${dir}.away`);
  match(w.skl(['save'], 1), /skills\/wiki\/SKILL\.md[\s\S]*notes → .*~ wiki[\s\S]*team → [\s\S]*Not sent: There is no repository file:/);
  const { packs, dirty, ahead } = w.data(['save', '--apply'], 1);
  deepEqual(packs.map(p => [p.pack, p.result, p.reason ?? null]), [['team', 'failed', 'no-repository'], ['notes', 'sent', null]]);
  deepEqual([dirty, ahead], [[], 0]);
  fs.renameSync(`${dir}.away`, dir);

  // It breaks off on the way.
  const hook = path.join(dir, 'hooks/pre-receive');
  write(hook, '#!/bin/sh\necho no space left >&2\nexit 1\n');
  fs.chmodSync(hook, 0o755);
  match(w.skl(['save', '--apply'], 1), /team[\s\S]*did not reach[\s\S]*no space left[\s\S]*the next skl save --apply/);
  deepEqual(w.saved(), ['## main...origin/main', true]);
  fs.rmSync(hook);
  match(w.skl(['save']), /No changed files[\s\S]*team → .*~ wiki/);
  w.skl(['save', '--apply']);
  deepEqual(w.repos.team.log(), ['Update wiki', 'Publish team']);
  deepEqual(w.saved(), ['## main...origin/main', true]);
});

test('the record does not reach the repository of the library: it is said, and the next save repairs it', t => {
  const w = published(t);
  const hook = path.join(w.cloud, '.git/hooks/pre-receive');
  write(hook, '#!/bin/sh\nread old new ref\ncase "$(git log -1 --format=%s $new)" in Record*) echo quota is over >&2; exit 1;; esac\n');
  fs.chmodSync(hook, 0o755);
  w.text('wiki', 'v2');
  match(w.skl(['save', '--apply'], 1), /Saved[\s\S]*Update wiki[\s\S]*the record of what was sent did not reach[\s\S]*quota is over[\s\S]*skl save --apply/);
  equal(w.repos.team.log().length, 2);
  fs.rmSync(hook);
  deepEqual(w.data(['save', '--apply']).packs, []);
  deepEqual(w.saved(), ['## main...origin/main', true]);
});

test('save does not take the README out of the public repository when the library has lost it', t => {
  const w = published(t);
  fs.rmSync(path.join(w.lib, 'packs/team/README.md'));
  match(w.skl(['save', '--apply'], 1), /team[\s\S]*packs\/team\/README\.md is missing/);
  ok(w.repos.team.list().includes('README.md'));
});

// --- Two computers

// The same library on another computer: there("save", "--apply") works with it.
function second(w) {
  const at = path.join(w.root, 'other');
  git(w.root, 'clone', '-q', w.cloud, at);
  const there = (args, code) => w.skl([...args, '--library', at], code);
  return { at, there, text: (name, body) => skill(path.join(at, 'skills', name), body) };
}

test('another computer knows after a pull what was sent, and sends nothing again', t => {
  const w = published(t);
  const { at, there, text } = second(w);
  // The same edit was made there, and the record has not come yet: the repository is recognised by its content.
  w.text('wiki', 'v2');
  w.skl(['save', '--apply']);
  there(['pull']);
  match(there(['pack']), /team.*team\.git +/);
  doesNotMatch(there(['pack']), /behind/);
  there(['save', '--apply']);
  equal(w.repos.team.log().length, 2);

  w.text('wiki', 'v3');
  w.skl(['pack', 'publish', 'team', '--apply']);
  text('wiki', 'v3');
  const { packs } = JSON.parse(there(['save', '--apply', '--json']));
  deepEqual(packs.map(p => [p.pack, p.result]), [['team', 'same'], ['notes', 'sent']]);
  deepEqual(w.repos.team.log(), ['Update wiki', 'Update wiki', 'Publish team']);
  equal(git(at, 'status', '--porcelain', '--branch'), '## main...origin/main');
});

test('another computer has saved meanwhile: the person hears what goes first, nothing is lost or sent', t => {
  const w = published(t);
  const { there, text } = second(w);
  text('diary', 'v2');
  there(['save', '--apply']);
  w.text('wiki', 'v2');
  const out = w.skl(['save', '--apply'], 2);
  match(out, /Another computer has saved the library meanwhile[\s\S]*skl pull[\s\S]*skl save --apply/);
  doesNotMatch(out, /rejected|hint|refs/);
  equal(w.repos.team.log().length, 1);
  w.skl(['pull']);
  w.skl(['save', '--apply']);
  match(w.library('diary'), /v2/);
  deepEqual(w.repos.team.log(), ['Update wiki', 'Publish team']);
  deepEqual(w.saved(), ['## main...origin/main', true]);
});

test('a file that Git ignores stands on one computer only, and both agree that the pack is fresh', t => {
  const w = published(t);
  write(path.join(w.lib, '.gitignore'), '.env\n');
  write(path.join(w.lib, 'skills/wiki/.env'), 'x');
  w.text('wiki', 'v2');
  w.skl(['save', '--apply']);
  const { there } = second(w);
  deepEqual([w.behind(), JSON.parse(there(['pack', '--json'])).filter(p => p.published?.behind)], [[], []]);
  deepEqual(JSON.parse(there(['save', '--apply', '--json'])).packs, []);
});

test('both computers have sent: after a pull the newer sending is the one that is remembered', t => {
  const w = published(t);
  const { there, text } = second(w);
  w.text('build', 'v2');
  w.skl(['pack', 'publish', 'team', '--apply']);
  text('build', 'v2');
  text('test', 'v2');
  there(['pack', 'publish', 'team', '--apply']);
  there(['save', '--apply']);
  // Here the record is the older one of the two.
  git(w.lib, 'add', '-A');
  git(w.lib, 'commit', '-qm', 'x');
  w.skl(['pull']);
  w.text('test', 'v3');
  w.skl(['save', '--apply']);
  match(w.repos.team.read('skills/test/SKILL.md'), /v3/);
  // And the other way round: the newer record is here.
  there(['pull']);
  text('test', 'v4');
  there(['pack', 'publish', 'team', '--apply']);
  w.text('test', 'v4');
  w.text('build', 'v4');
  w.skl(['pack', 'publish', 'team', '--apply']);
  there(['save', '--apply']);
  git(w.lib, 'add', '-A');
  git(w.lib, 'commit', '-qm', 'x');
  w.skl(['pull']);
  w.text('build', 'v5');
  w.skl(['save', '--apply']);
  match(w.repos.team.read('skills/build/SKILL.md'), /v5/);
  equal(w.repos.team.log().length, 7);
});

// --- What the person sees without sending

test('status, pack and doctor show the mark, the address and the lag, and ask no network', t => {
  const w = published(t);
  match(w.skl(['status']), /team +file:.*team\.git +up to date/);
  // An agent finds the files of a pack from here.
  equal(w.data(['status']).library, w.lib);
  // Whoever asks the repository leaves a trace here.
  const asked = path.join(w.root, 'asked');
  write(path.join(w.root, 'ssh.mjs'), `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(asked)}, '');\nprocess.exit(1);\n`);
  w.vars.GIT_SSH_COMMAND = `"${process.execPath.replaceAll('\\', '/')}" "${path.join(w.root, 'ssh.mjs').replaceAll('\\', '/')}"`;
  const away = 'ssh://git@nowhere.test/team.git';
  for (const file of ['skills.json', 'skills.lock.json']) write(path.join(w.lib, file), read(path.join(w.lib, file)).replaceAll(w.repos.team.to, away));
  w.text('wiki', 'v2');
  w.ready();

  match(w.skl(['status', '--check']), /team +ssh:\/\/git@nowhere\.test\/team\.git +behind: ~ wiki[\s\S]*→ skl save --apply/);
  match(w.skl(['pack']), /team\.git, behind[\s\S]*→ skl save --apply/);
  match(w.skl(['doctor']), /! .*team.*nowhere\.test.*behind: ~ wiki\n +→ skl save --apply/);
  const seen = [w.data(['status']).published, w.data(['pack']).map(p => p.published && { pack: p.id, ...p.published })].map(list => list.find(p => p?.pack === 'team'));
  for (const p of seen) deepEqual([p.to, p.behind, p.changed, p.fix], [away, true, ['wiki'], 'skl save --apply']);
  deepEqual(w.data(['doctor']).checks.filter(c => c.id === 'pack').map(c => [c.level, c.fix]), [['warn', 'skl save --apply'], ['warn', 'skl save --apply']]);
  doesNotMatch(w.skl(['status', 'hub']), /nowhere/);
  ok(!fs.existsSync(asked));
  // The trap works: saving does ask.
  w.skl(['save'], 1);
  ok(fs.existsSync(asked));
});

test('a library inside a project cannot be saved here, so the lag is shown with the command of the pack', t => {
  const w = team(t);
  const r = w.remote();
  w.skl(['pack', 'publish', 'team', '--to', r.to, '--apply']);
  doesNotMatch(w.skl(['status']), /skl pack publish/);
  w.wiki('v2');
  for (const command of ['status', 'pack', 'doctor']) match(w.skl([command], command === 'doctor' ? 1 : 0), /behind[\s\S]*→ skl pack publish team --apply/, command);
  equal(w.data(['status']).published[0].fix, 'skl pack publish team --apply');
  match(w.skl(['save', '--apply'], 2), /lives inside hub/);
  equal(r.log().length, 1);
});
