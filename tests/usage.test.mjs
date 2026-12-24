// How often skills are used, counted from invented session logs of Claude Code and Codex.
import test from 'node:test';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { assert, exists, fs, git, PACKAGE, path, read, skill, world, write } from './world.mjs';

const { equal, deepEqual, match, doesNotMatch, ok } = assert;
const DAY = 86400000;
const when = (daysAgo = 1) => new Date(Date.now() - daysAgo * DAY).toISOString();
const jsonl = list => list.map(x => JSON.stringify(x) + '\n').join('');

// Claude Code: the note that opens a loaded skill. call – the agent called it, otherwise the person typed its name.
const note = (dir, { call = true, at = when() } = {}) => ({ type: 'user', isMeta: true, timestamp: at, uuid: `u-${Math.random()}`, ...(call && { sourceToolUseID: 'toolu_1' }), message: { role: 'user', content: [{ type: 'text', text: `Base directory for this skill: ${dir}\n\nsecret talk` }] } });
const claudeLog = (w, name, list) => write(path.join(w.user, '.claude', 'projects', '-work-shop', `${name}.jsonl`), jsonl([{ type: 'user', timestamp: when(), message: { role: 'user', content: 'secret talk' } }, ...list]));

const meta = (cwd, more = {}, at = when()) => ({ timestamp: at, type: 'session_meta', payload: { id: 's', cwd, ...more } });
const call = (input, at = when()) => ({ timestamp: at, type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', call_id: 'c', input } });
const codexFile = (w, name) => path.join(w.user, '.codex', 'sessions', '2026', '01', '02', `rollout-${name}.jsonl`);
const codexLog = (w, name, list) => write(codexFile(w, name), jsonl(list));

const usage = (w, ...args) => {
  const data = w.data(['usage', ...args]);
  return Object.fromEntries(data.targets.map(t => [t.id, Object.fromEntries(t.skills.map(s => [s.name, s]))]));
};
const short = s => [s.state, s.byAgent, s.byPerson];

// wiki stands globally, build and test in the shop.
function ready(t) {
  const w = world(t);
  w.settings.global = ['skills/wiki'];
  w.settings.projects.hub.use = [];
  w.save();
  w.ready();
  return w;
}

test('without logs there is no data, and an empty command changes nothing', t => {
  const w = ready(t);
  equal(short(usage(w).global.wiki)[0], 'unknown');
  match(w.skl(['usage']), /wiki +no data[\s\S]*Claude Code – no data/);
  w.device.agents = ['cursor'];
  w.saveDevice();
  claudeLog(w, 'a', [note(w.claude(w.user, 'wiki'))]);
  equal(usage(w).global.wiki.state, 'unknown', 'a connected agent without logs says nothing');
  match(w.skl(['usage']), /Cursor – no logs/);
});

test('Claude Code: loads by the agent and by the person, the rest is not used', t => {
  const w = ready(t);
  const same = note(w.claude(w.user, 'wiki'));
  claudeLog(w, 'a', [same, note(w.claude(w.user, 'wiki'), { call: false }), note(w.claude(w.shop, 'build')), note(w.claude(w.shop, 'test'), { at: when(40) })]);
  // A continued session repeats the lines of the first one.
  claudeLog(w, 'b/subagents/agent-1', [same]);
  // Words about a skill are not a load.
  claudeLog(w, 'c', [{ type: 'user', timestamp: when(), message: { role: 'user', content: [{ type: 'text', text: `Base directory for this skill: ${w.claude(w.shop, 'test')}` }] } }]);
  const { global, shop } = usage(w);
  deepEqual(short(global.wiki), ['used', 1, 1]);
  deepEqual(short(shop.build), ['used', 1, 0]);
  deepEqual(short(shop.test), ['unused', 0, 0]);
  const text = w.skl(['usage', 'shop']);
  match(text, /build +1 load +the agent 1 +1 day ago/);
  match(text, /test +not used[\s\S]*Not used: 1, descriptions take \d+ characters/);
  doesNotMatch(text, /wiki/);
  w.lang = 'ru';
  match(w.skl(['usage']), /wiki +2 загрузки +агент 1, ты 1[\s\S]*test +не использовался/);
});

test('Codex: SKILL.md read by a command counts once a session', { skip: process.platform === 'win32' }, t => {
  const w = ready(t);
  const count = (name, list, more) => {
    codexLog(w, name, [meta(w.shop, more), ...list]);
    const { global, shop } = usage(w);
    fs.rmSync(codexFile(w, name));
    return [global.wiki.count, shop.build.count, shop.test.count];
  };
  deepEqual(count('relative', [call("sed -n '1,80p' .agents/skills/build/SKILL.md"), call('tail .agents/skills/build/SKILL.md')]), [0, 1, 0]);
  deepEqual(count('code', [call(`const r = await tools.exec_command({cmd:"cat ~/.agents/skills/wiki/SKILL.md\\n.agents/skills/test/SKILL.md", workdir:"${w.shop}"})`)]), [1, 0, 1]);
  deepEqual(count('json', [{ timestamp: when(), type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['cat', '.agents/skills/test/SKILL.md'], workdir: w.shop }) } }]), [0, 0, 1]);
  deepEqual(count('loop', [call('for s in build test; do cat .agents/skills/$s/SKILL.md; done')]), [0, 1, 1]);
  deepEqual(count('braces', [call(`D="${w.shop}/.agents/skills"; cat $D/{build,test}/SKILL.md`)]), [0, 1, 1]);
  deepEqual(count('original', [call(`cat "${path.join(w.lib, 'skills', 'wiki')}/SKILL.md"`)]), [1, 0, 0]);
  deepEqual(count('several', [call(`await Promise.all([tools.exec_command({cmd:"git status"}), tools.exec_command({cmd:"cat .agents/skills/build/SKILL.md"}), tools.exec_command({cmd:"cat SKILL.md", workdir:"${w.at(w.shop, 'test')}"})])`)]), [0, 1, 1]);
  deepEqual(count('cd', [call('cat .agents/skills/build/SKILL.md; cd "/tmp"; cd ' + w.at(w.shop, 'test') + ' && cat SKILL.md')]), [0, 1, 1]);
  deepEqual(count('odd', [
    { timestamp: when(), type: 'response_item', payload: { type: 'message', role: 'user', content: [null, { text: 'SKILL.md' }] } },
    { timestamp: when(), type: 'response_item', payload: { type: 'local_shell_call', action: { command: ['cat', '.agents/skills/build/SKILL.md'], workdir: 7 } } },
    { timestamp: when(), type: 'response_item', payload: { type: 'local_shell_call', action: { command: ['cat', 'SKILL.md'], working_directory: w.at(w.shop, 'test') } } },
  ]), [0, 1, 1]);
  deepEqual(count('written', [
    call('ls -l .agents/skills/build/SKILL.md; rm .agents/skills/test/SKILL.md'),
    call('*** Begin Patch\n*** Update File: .agents/skills/build/SKILL.md\n*** End Patch'),
    call('git add .agents/skills/build/SKILL.md && git commit -m x'),
    call('echo x > .agents/skills/build/SKILL.md'),
    call("cat > notes.md <<'EOF'\nsee .agents/skills/build/SKILL.md\nEOF"),
    call('ls .agents/skills/*/SKILL.md'),
  ]), [0, 0, 0]);
  // A fork repeats the history of its parent with the time of the fork.
  const forked = when(2);
  codexLog(w, 'fork', [meta(w.shop, { forked_from_id: 'p' }, forked), call('cat .agents/skills/build/SKILL.md', forked), call('cat .agents/skills/test/SKILL.md')]);
  const { shop } = usage(w);
  deepEqual([shop.build.count, shop.test.count], [0, 1]);
});

test('Codex: no other words of a command reach the cache', t => {
  const w = ready(t);
  codexLog(w, 'a', [meta(w.shop), call('curl https://user:secret1@example.com/skills/build/SKILL.md'), call('bash -c "/usr/bin/curl -H Token:secret2 example.com/x/SKILL.md"'), call('cat /tmp/secret3/SKILL.md')]);
  equal(usage(w).shop.build.state, 'unused');
  doesNotMatch(read(path.join(w.root, 'cache', 'usage.json')), /secret/);
});

test('an unfinished reading and a moved skill are not taken for "not used"', async t => {
  const w = ready(t);
  claudeLog(w, 'a', [note(w.claude(w.shop, 'wiki'))]);
  equal(usage(w).global.wiki.state, 'unknown', 'loaded from a place where it no longer stands');
  const kept = path.join(w.root, 'cache', 'usage.json');
  const remembered = () => execFileSync(process.execPath, ['--input-type=module', '-e', `const { remembered } = await import(${JSON.stringify(pathToFileURL(path.join(PACKAGE, 'src', 'session-logs.mjs')).href)}); console.log(remembered() === null)`], { env: w.env(), encoding: 'utf8' }).trim();
  equal(remembered(), 'false');
  fs.writeFileSync(kept, JSON.stringify({ ...JSON.parse(read(kept)), partial: true }));
  equal(remembered(), 'true');
});

test('a folder of logs that does not open is not "not used"', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, t => {
  const w = ready(t);
  claudeLog(w, 'a', [note(w.claude(w.shop, 'build'))]);
  const shut = path.join(w.user, '.claude', 'projects', 'shut');
  fs.mkdirSync(shut, { mode: 0 });
  const { shop } = usage(w);
  fs.chmodSync(shut, 0o755);
  deepEqual([shop.build.state, shop.test.state], ['used', 'unknown']);
});

test('Codex: a skill the person named', t => {
  const w = ready(t);
  codexLog(w, 'a', [meta(w.shop), { timestamp: when(), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `<skill>\n<name>build</name>\n<path>${path.join(w.at(w.shop, 'build'), 'SKILL.md')}</path>\nsecret talk</skill>` }] } }]);
  deepEqual(short(usage(w).shop.build), ['used', 0, 1]);
});

test('the next start reads only the changed logs, and no words are kept', t => {
  const w = ready(t);
  claudeLog(w, 'a', [note(w.claude(w.shop, 'build'))]);
  claudeLog(w, 'b', [note(w.claude(w.user, 'wiki'))]);
  equal(usage(w).shop.build.count, 1);
  const kept = path.join(w.root, 'cache', 'usage.json');
  doesNotMatch(read(kept), /secret|talk/);
  deepEqual(Object.keys(Object.values(JSON.parse(read(kept)).logs)[0]).sort(), ['agent', 'loads', 'size', 'time']);

  // The same size and time: the file is not opened again, so its new text goes unnoticed.
  const log = path.join(w.user, '.claude', 'projects', '-work-shop', 'a.jsonl');
  const { size, atime, mtime } = fs.statSync(log);
  fs.writeFileSync(log, ' '.repeat(size));
  fs.utimesSync(log, atime, mtime);
  const before = Object.values(JSON.parse(read(kept)).logs).find(l => l.size === size).time;
  if (fs.statSync(log).mtimeMs !== before) {
    // This disk keeps finer times than utimes can write.
    const saved = JSON.parse(read(kept));
    saved.logs[log].time = fs.statSync(log).mtimeMs;
    fs.writeFileSync(kept, JSON.stringify(saved));
  }
  claudeLog(w, 'b', [note(w.claude(w.user, 'wiki')), note(w.claude(w.user, 'wiki'), { at: when(3) })]);
  const { global, shop } = usage(w);
  deepEqual([shop.build.count, global.wiki.count], [1, 2]);

  fs.rmSync(log);
  equal(usage(w).shop.build.state, 'unused');
  // A spoiled cache is made anew.
  fs.writeFileSync(kept, '{');
  equal(usage(w).global.wiki.count, 2);
});

test('a worktree counts for its project, also after it is gone', t => {
  const w = ready(t);
  git(w.shop, 'add', '-A');
  git(w.shop, 'commit', '-qm', 'x');
  const tree = path.join(w.root, 'tree');
  git(w.shop, 'worktree', 'add', '-q', tree);
  claudeLog(w, 'a', [note(w.claude(tree, 'build'))]);
  equal(usage(w).shop.build.count, 1);
  git(w.shop, 'worktree', 'remove', '--force', tree);
  ok(!exists(tree));
  equal(usage(w).shop.build.count, 1);

  // Never seen while it stood: Codex names the repository.
  codexLog(w, 'b', [meta(tree, { git: { repository_url: 'git@github.com:me/shop.git' } }), call('cat .agents/skills/test/SKILL.md')]);
  equal(usage(w).shop.test.count, 1);
  // Without it nobody knows whose skill it was, and "not used" would be a guess.
  fs.rmSync(codexFile(w, 'b'));
  equal(usage(w).shop.test.state, 'unused');
  codexLog(w, 'c', [meta(tree), call('cat .agents/skills/test/SKILL.md')]);
  equal(usage(w).shop.test.state, 'unknown');
});

test('packed Codex logs are read, or said to be unread', t => {
  const w = ready(t);
  claudeLog(w, 'a', [note(w.claude(w.shop, 'build'))]);
  const text = jsonl([meta(w.shop), call('cat .agents/skills/test/SKILL.md')]);
  const file = `${codexFile(w, 'a')}.zst`;
  if (zlib.zstdCompressSync) {
    write(file, zlib.zstdCompressSync(Buffer.from(text)));
    equal(usage(w).shop.test.count, 1);
    // Breaks off in the middle.
    const long = Buffer.from(text + JSON.stringify({ type: 'event_msg', x: Array.from({ length: 90000 }, Math.random) }));
    const packed = zlib.zstdCompressSync(long);
    write(file, packed.subarray(0, packed.length / 2));
    equal(usage(w).global.wiki.state, 'unknown');
  }
  // Not a packed file at all: nothing of it can be read.
  write(file, 'spoiled log');
  const { shop, global } = usage(w);
  deepEqual([shop.build.state, shop.test.state, global.wiki.state], ['used', 'unknown', 'unknown']);
  match(w.skl(['usage']), /Codex – 0, not read 1/);
});

test('an agent that lives elsewhere left no logs here', t => {
  const w = ready(t);
  const bot = path.join(w.lib, 'server');
  skill(path.join(bot, 'reboot'));
  w.skl(['add', bot, '--flat', '--name', 'Bot', '--apply']);
  claudeLog(w, 'a', []);
  const { Bot, global } = usage(w);
  deepEqual([Bot.reboot.state, global.wiki.state], ['unknown', 'unused']);
});
