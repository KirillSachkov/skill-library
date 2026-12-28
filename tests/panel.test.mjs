// The panel: who may talk to its server, and what its actions do to files.
import test from 'node:test';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { assert, commit, exists, fs, git, path, read, SKL, skill, team, world, write } from './world.mjs';

const { equal, deepEqual, match, ok } = assert;
const KEY = 'test-key';

// Starts the real server; ask() calls one action and checks its code.
async function panel(t, w) {
  const child = spawn(process.execPath, [SKL, 'ui', '--port', '0', '--no-open'], { env: { ...w.env(), SKL_PANEL_KEY: KEY }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => new Promise(done => (child.once('close', done), child.kill())));
  const port = await new Promise((done, fail) => {
    let text = '';
    child.stdout.on('data', d => (text += d) && /127\.0\.0\.1:(\d+)/.test(text) && done(Number(text.match(/127\.0\.0\.1:(\d+)/)[1])));
    child.stderr.on('data', d => fail(new Error(String(d))));
  });
  const send = (at, { method = 'POST', headers = {}, body } = {}) =>
    new Promise((done, fail) => {
      const req = http.request({ host: '127.0.0.1', port, path: at, method, headers: { 'x-skl-key': KEY, ...headers } }, res => {
        let text = '';
        res.on('data', d => (text += d)).on('end', () => done({ code: res.statusCode, text, headers: res.headers }));
      });
      req.on('error', fail).end(body);
    });
  const ask = async (action, data = {}, code = 200) => {
    const answer = await send('/api/do', { body: JSON.stringify({ action, ...data }) });
    equal(answer.code, code, `${action}: ${answer.text}`);
    return JSON.parse(answer.text);
  };
  return { send, ask, port };
}
const waiting = s => s.targets.flatMap(t => t.rows.filter(r => r.todo).map(r => ({ target: t.id, name: r.name, fp: r.fp })));

test('the server answers only its own page', async t => {
  const w = world(t);
  const { send, port } = await panel(t, w);
  const body = JSON.stringify({ action: 'state' });
  equal((await send('/api/do', { body, headers: { 'x-skl-key': '' } })).code, 401);
  equal((await send('/api/do', { body, headers: { 'x-skl-key': 'test-kez' } })).code, 401);
  equal((await send('/api/do', { body, headers: { origin: 'https://evil.test' } })).code, 403);
  equal((await send('/api/do', { body, headers: { host: `evil.test:${port}` } })).code, 403);
  equal((await send('/api/do', { body, headers: { origin: `http://127.0.0.1:${port}` } })).code, 200);
  equal((await send('/api/do', { body: 'not json' })).code, 400);
  equal((await send('/api/do', { body: 'x'.repeat((1 << 20) + 1) })).code, 413);
  equal((await send('/api/do', { method: 'GET' })).code, 404);
  const page = await send('/', { method: 'GET', headers: { 'x-skl-key': '' } });
  equal(page.code, 200);
  match(page.headers['content-security-policy'], /default-src 'none'.*frame-ancestors 'none'/);
  for (const at of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/package.json', '/..%5cpackage.json', '/assets'])
    equal((await send(at, { method: 'GET' })).code, 404, at);
});

// A page thinks for a minute between two actions, and the next one must not meet a connection that is just being closed.
test('the server never closes an idle connection first', async t => {
  const { send } = await panel(t, world(t));
  const { headers } = await send('/api/ping');
  equal(headers.connection, 'keep-alive');
  // With a time of its own the server would name it: timeout=5.
  equal(headers['keep-alive'], undefined);
});

test('the panel opens at once on the page that was named', async t => {
  const w = world(t);
  const child = spawn(process.execPath, [SKL, 'ui', 'packs/team/publish', '--port', '0', '--no-open'], { env: { ...w.env(), SKL_PANEL_KEY: KEY }, stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => new Promise(done => (child.once('close', done), child.kill())));
  const text = await new Promise(done => child.stdout.once('data', d => done(String(d))));
  match(text, /#key=test-key\/packs\/team\/publish/);
});

test('unknown actions, targets and folders are refused', async t => {
  const w = world(t);
  const { ask } = await panel(t, w);
  for (const action of ['constructor', '__proto__', 'nothing']) await ask(action, {}, 422);
  await ask('toggle', { target: 'ghost', item: 'wiki', on: true }, 422);
  await ask('toggle', { target: 'shop', item: 'ghost', on: true }, 422);
  await ask('open', { target: '../../etc' }, 422);
  await ask('open', { clash: '../../etc' }, 422);
  await ask('skill', { id: '../../etc' }, 422);
  await ask('projectAdd', { path: 'shop' }, 422);
  await ask('create', { name: '../out', when: 'x' }, 422);
  ok(!exists(path.join(w.lib, 'out')));
});

test('a switch writes the decision, and folders change only by sync', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  await ask('toggle', { target: 'shop', item: 'wiki', on: true });
  deepEqual(w.use('shop'), ['pack:dev', 'wiki']);
  ok(!exists(w.at(w.shop, 'wiki')));

  const rows = waiting(await ask('state'));
  deepEqual(rows.map(r => [r.target, r.name]), [['shop', 'wiki']]);
  equal((await ask('sync', { rows })).done, 1);
  match(w.installed(w.shop, 'wiki'), /v1/);
  deepEqual(waiting(await ask('state')), []);

  // Back through the journal: again only the decision.
  const { log } = await ask('state');
  await ask('undo', { id: log.find(e => e.canUndo).id });
  deepEqual(w.use('shop'), ['pack:dev']);
  ok(exists(w.at(w.shop, 'wiki')));
});

test('sync takes only the chosen rows and refuses a stale list', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  await ask('place', { ids: ['wiki'], targets: ['shop', 'global'] });
  await ask('toggle', { target: 'shop', item: 'test', on: false });
  let rows = waiting(await ask('state'));
  const leaving = rows.filter(r => r.name === 'test');
  equal(leaving.length, 1);
  await ask('sync', { rows: leaving });
  ok(!exists(w.at(w.shop, 'test')));
  ok(!exists(w.at(w.user, 'wiki')));

  rows = waiting(await ask('state'));
  skill(w.at(w.user, 'wiki'), 'someone was faster');
  deepEqual((await ask('sync', { rows })).stale, ['wiki']);
  match(read(path.join(w.at(w.user, 'wiki'), 'SKILL.md')), /someone was faster/);
});

test('a project counts the descriptions of its own and of the global skills', async t => {
  const w = world(t);
  w.settings.global = ['wiki'];
  w.settings.projects.hub.skills = [];
  w.save();
  w.ready();
  const { ask } = await panel(t, w);
  const { targets, skills } = await ask('state');
  const size = names => skills.filter(s => names.includes(s.name)).reduce((sum, s) => sum + s.name.length + s.description.length, 0);
  const shop = targets.find(x => x.id === 'shop');
  equal(shop.count, 3);
  deepEqual(shop.byAgent.map(u => u.chars), [size(['wiki', 'build', 'test']), size(['wiki', 'build', 'test'])]);
  equal(targets.find(x => x.id === 'hub').chars.chars, size(['wiki']));
});

test('the panel counts loads after the page is shown', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  equal((await ask('state')).logs, null);
  const line = { type: 'user', isMeta: true, timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: `Base directory for this skill: ${w.claude(w.shop, 'build')}\n` }] } };
  write(path.join(w.user, '.claude', 'projects', 'p', 'a.jsonl'), JSON.stringify(line) + '\n');
  await ask('usage');
  const { logs, skills, targets } = await ask('state');
  deepEqual(logs.map(l => [l.id, l.sessions]), [['codex', 0], ['claude-code', 1]]);
  const states = list => Object.fromEntries(list.filter(x => x.usage).map(x => [x.name, x.usage.state]));
  deepEqual(states(targets.find(x => x.id === 'shop').rows), { build: 'used', test: 'unused' });
  deepEqual(states(skills), { build: 'used', test: 'unused', wiki: 'unused' });
  equal(skills.find(x => x.name === 'build').usage.byPerson, 1);
});

test('the state shows every skill of the library, whose it is and what it was made from', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  equal((await ask('variant', { id: 'build', target: 'shop' })).id, 'build@shop');
  skill(path.join(w.user, '.agents', 'skills', 'stray'));
  const s = await ask('state');
  deepEqual(s.skills.map(x => [x.id, x.label, x.author, x.base]), [
    ['build', null, w.src, null],
    ['build@shop', 'shop', w.src, 'build'],
    ['test', null, w.src, null],
    ['wiki', null, null, null],
  ]);
  // The version takes the place of the common skill in this project only.
  deepEqual(w.use('shop'), ['pack:dev', 'build@shop']);
  ok(s.targets.find(x => x.id === 'shop').want.some(x => x.ref === 'build@shop'));
  // A skill of another program is not counted as one of the library.
  deepEqual(s.strangers.map(x => x.name), ['stray']);
  await ask('keep', { names: ['stray', 'ghost'] });
  deepEqual((await ask('state')).strangers, []);
  deepEqual(JSON.parse(read(path.join(w.config, 'device.json'))).kept, ['stray']);
});

test('a new version is shown, accepted and taken back', async t => {
  const w = world(t);
  w.ready();
  w.publish('build', 'build v2');
  const { ask } = await panel(t, w);
  deepEqual((await ask('updates')).updates, [w.src]);
  const [source] = (await ask('state')).updates;
  deepEqual(source.skills.map(x => x.name), ['build']);
  ok(source.skills[0].patch[0].lines.includes('+build v2'));
  await ask('update', { source: w.src });
  await ask('sync', { rows: waiting(await ask('state')) });
  match(w.installed(w.shop, 'build'), /build v2/);
  await ask('updates', { source: w.src, back: true });
  await ask('update', { source: w.src });
  await ask('sync', { rows: waiting(await ask('state')) });
  match(w.installed(w.shop, 'build'), /build v1/);
});

test('packs, own skills and the trash', async t => {
  const w = world(t);
  const { ask } = await panel(t, w);
  w.skl(['new', 'cover', '--when', 'Makes covers', '--apply']);
  await ask('packSave', { name: 'Видео', when: 'videos', skills: ['cover'] }, 422);
  equal((await ask('packSave', { name: 'films', when: 'films', skills: ['cover'], targets: ['hub'] })).id, 'films');
  equal((await ask('packSave', { id: 'films', name: 'video', when: 'videos' })).id, 'video');
  deepEqual(w.use('hub'), ['wiki', 'pack:video']);
  await ask('packDelete', { id: 'video', unpack: true });
  deepEqual(w.use('hub'), ['wiki', 'cover']);
  await ask('remove', { id: 'cover' });
  ok(!exists(path.join(w.lib, 'skills/cover')));
  const { trash } = await ask('state');
  await ask('restore', { id: trash[0].id });
  ok(exists(path.join(w.lib, 'skills/cover/SKILL.md')));
});

test('an edited skill goes to everybody, stays here as a version, or gives way to the library', async t => {
  const w = world(t);
  w.settings.projects.shop.skills.push('wiki');
  w.save();
  w.ready();
  for (const dir of [w.hub, w.shop]) commit(dir);
  const { ask } = await panel(t, w);
  const row = async () => (await ask('state')).targets.find(x => x.id === 'shop').rows.find(r => r.name === 'wiki');

  // Before the commit it is somebody's work in progress: shown, but nothing is asked.
  skill(w.at(w.shop, 'wiki'), 'edited');
  equal((await row()).code, 'draft');
  commit(w.shop);
  deepEqual([(await row()).code, (await row()).stop], ['edited', true]);
  const { patch } = await ask('diff', { target: 'shop', name: 'wiki' });
  deepEqual([patch[0].file, patch[0].lines.filter(l => /^[-+]/.test(l))], ['SKILL.md', ['-v1', '+edited']]);

  await ask('settle', { target: 'shop', name: 'wiki', keep: 'all' });
  match(w.library('wiki'), /edited/);
  match(w.installed(w.hub, 'wiki'), /edited/);

  w.edit(w.shop, 'wiki', 'once more');
  await ask('settle', { target: 'shop', name: 'wiki', keep: 'library' });
  match(w.installed(w.shop, 'wiki'), /edited/);
  equal((await ask('state')).trash.length, 1);

  w.edit(w.shop, 'wiki', 'my way');
  await ask('settle', { target: 'shop', name: 'wiki', keep: 'here' });
  match(w.library('wiki@shop'), /my way/);
  match(w.library('wiki'), /edited/);
  match(w.installed(w.shop, 'wiki'), /my way/);
  deepEqual(waiting(await ask('state')), []);
});

test('a new skill of a project and the edit of its only skill come to the library with sync', async t => {
  const w = world(t);
  w.ready();
  w.edit(w.shop, 'deploy', 'ship it');
  w.edit(w.shop, 'build', 'build here');
  const { ask } = await panel(t, w);
  const rows = (await ask('state')).targets.flatMap(x => x.rows.filter(r => r.todo).map(r => [x.id, r.name, r.todo, r.key]));
  deepEqual(rows, [['shop', 'build', 'take', 'build'], ['shop', 'deploy', 'take', 'deploy']]);
  await ask('sync', { rows: waiting(await ask('state')) });
  match(w.library('deploy'), /ship it/);
  match(w.library('build'), /build here/);
  deepEqual(waiting(await ask('state')), []);
});

test('the same lines changed on both sides wait for a person', async t => {
  const w = world(t);
  w.settings.projects.shop.skills.push('wiki');
  w.save();
  w.ready();
  for (const dir of [w.hub, w.shop]) commit(dir);
  skill(path.join(w.lib, 'skills', 'wiki'), 'from the library');
  w.edit(w.shop, 'wiki', 'from the shop');
  const { ask } = await panel(t, w);
  const { clash } = await ask('settle', { target: 'shop', name: 'wiki', keep: 'all' });
  deepEqual([clash.key, clash.files], ['wiki', ['SKILL.md']]);
  deepEqual((await ask('state')).clashes, [clash]);
  await ask('resolve', { key: 'wiki' }, 422);
  skill(path.join(w.config, 'merge', 'wiki', 'skill'), 'from both');
  // The folder is named "skill", and the skill keeps its name.
  const file = path.join(w.config, 'merge', 'wiki', 'skill', 'SKILL.md');
  write(file, read(file).replace(/^name:.*$/m, 'name: wiki'));
  await ask('resolve', { key: 'wiki' });
  match(w.library('wiki'), /from both/);
  match(w.installed(w.shop, 'wiki'), /from both/);
  match(w.installed(w.hub, 'wiki'), /from both/);
  deepEqual((await ask('state')).clashes, []);
  // Another choice ends a merge that waits.
  skill(path.join(w.lib, 'skills', 'wiki'), 'the library again');
  w.edit(w.shop, 'wiki', 'the shop again');
  equal((await ask('settle', { target: 'shop', name: 'wiki', keep: 'all' })).clash.place, 'shop');
  await ask('settle', { target: 'shop', name: 'wiki', keep: 'here' });
  deepEqual((await ask('state')).clashes, []);
  match(w.library('wiki@shop'), /the shop again/);
});

test('a skill needed by another one is brought back or leaves together with it', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  const needed = async () => (await ask('state')).targets.find(x => x.id === 'shop').rows.find(r => r.code === 'needed');
  await ask('toggle', { target: 'shop', item: 'test', on: false });
  await ask('sync', { rows: waiting(await ask('state')) });
  equal((await needed()).by, 'build');
  await ask('toggle', { target: 'shop', item: '-test', on: false });
  deepEqual(w.use('shop'), ['pack:dev']);
  await ask('toggle', { target: 'shop', item: 'test', on: false });
  await ask('toggle', { target: 'shop', item: 'build', on: false });
  equal(await needed(), undefined);
});

test('skills past the library: one of two texts, a copy of one agent, a dead link', async t => {
  const w = world(t);
  w.ready();
  skill(w.at(w.user, 'review'), 'one');
  skill(w.claude(w.user, 'review'), 'two');
  skill(w.claude(w.user, 'wiki'), 'mine');
  fs.symlinkSync(path.join(w.root, 'nowhere'), w.claude(w.user, 'broken'), 'junction');
  skill(path.join(w.shop, '.cursor/skills/style'));
  const { ask } = await panel(t, w);
  const past = async () => Object.fromEntries((await ask('state')).strangers.map(x => [x.name, x]));
  const before = await past();
  deepEqual(before.review.texts, ['~/.agents/skills', '~/.claude/skills']);
  deepEqual([before.wiki.other, before.review.other, before.broken.code], [true, false, 'dead-link']);

  await ask('adopt', { name: 'review', from: '~/.claude/skills' });
  match(w.installed(w.user, 'review'), /two/);
  await ask('settle', { target: 'global', name: 'wiki', keep: 'library' });
  match(w.installed(w.user, 'wiki'), /v1/);
  await ask('away', { name: 'broken' });
  deepEqual(await past(), {});
  await ask('away', { name: 'review' }, 422);

  equal((await ask('state')).targets.find(x => x.id === 'shop').rows.find(r => r.name === 'style').code, 'aside');
  await ask('adopt', { target: 'shop', name: 'style' });
  match(w.installed(w.shop, 'style'), /v1/);
  ok(!exists(path.join(w.shop, '.cursor/skills/style')));
});

test('a leftover copy from the library goes to the trash', async t => {
  const w = world(t);
  w.ready();
  fs.cpSync(w.at(w.shop, 'build'), w.at(w.site, 'build'), { recursive: true });
  skill(path.join(w.lib, 'skills', 'build'), 'build v2');
  w.settings = w.json();
  w.settings.projects.site = { skills: ['wiki'] };
  w.save();
  w.device.projects.site = w.site;
  w.saveDevice();
  const { ask } = await panel(t, w);
  const row = async () => (await ask('state')).targets.find(x => x.id === 'site').rows.find(r => r.name === 'build');
  equal((await row()).code, 'unlisted');
  await ask('settle', { target: 'site', name: 'build', keep: 'library' });
  ok(!exists(w.at(w.site, 'build')));
  equal((await ask('state')).trash.length, 1);
});

test('options of a place, a skill taken from the disk and a rename', async t => {
  const w = world(t);
  w.ready();
  skill(path.join(w.root, 'notes', 'letters'), 'write letters');
  const { ask } = await panel(t, w);
  const shop = async () => (await ask('state')).targets.find(x => x.id === 'shop');

  await ask('set', { target: 'shop', option: 'files', value: 'copies' });
  await ask('set', { target: 'shop', option: 'edits', value: 'leave' });
  await ask('set', { target: 'shop', option: 'edits', value: 'sometimes' }, 422);
  await ask('set', { target: 'shop', option: 'store', value: 'no' });
  deepEqual([(await shop()).files, (await shop()).edits, (await shop()).store], ['copies', 'leave', 'no']);
  await ask('sync', { rows: waiting(await ask('state')) });
  ok(!fs.lstatSync(w.claude(w.shop, 'build')).isSymbolicLink());
  // Left alone: neither a question nor a skill for the library.
  w.edit(w.shop, 'build', 'our own way');
  w.edit(w.shop, 'deploy', 'only ours');
  deepEqual(waiting(await ask('state')), []);
  ok(!(await ask('state')).skills.some(x => x.name === 'deploy'));

  const found = await ask('search', { folder: path.join(w.root, 'notes') });
  deepEqual(found.loose.map(x => x.name), ['letters']);
  await ask('search', { folder: path.join(w.root, 'nowhere') }, 422);
  equal((await ask('take', { path: found.loose[0].places[0].path })).id, 'letters');
  ok(exists(path.join(w.root, 'notes/letters/SKILL.md')));
  equal((await ask('search', { folder: path.join(w.root, 'notes') })).loose[0].have, true);
  await ask('rename', { from: 'letters', to: '../x' }, 422);
  equal((await ask('rename', { from: 'letters', to: 'mail' })).id, 'mail');
  match(w.library('mail'), /name: mail/);

  skill(path.join(w.user, '.agents', 'skills', 'stray'));
  equal((await ask('adopt', { name: 'stray' })).id, 'stray');
  ok(fs.lstatSync(path.join(w.user, '.agents', 'skills', 'stray')).isSymbolicLink());
  deepEqual(w.use('global'), ['stray']);
});

test('an open panel notices that the command turned the library off, and that it is back', async t => {
  const w = world(t);
  const { ask } = await panel(t, w);
  await ask('settings', { lang: 'ru' });
  w.skl(['leave', '--apply']);
  const off = await ask('state', {}, 422);
  equal(off.reason, 'left');
  equal(off.lang, 'ru');
  equal((await ask('sync', {}, 422)).reason, 'left');
  w.skl(['connect', '--apply']);
  await ask('state');
  fs.renameSync(w.lib, `${w.lib}-moved`);
  equal((await ask('state', {}, 422)).reason, 'no-library');
});

test('a save from the panel sends the published packs too and says what happened to each', async t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  w.wiki('v2');
  const { ask } = await panel(t, w);
  const { packs, dirty } = await ask('save');
  deepEqual([dirty, packs.map(p => [p.pack, p.result])], [[], [['team', 'sent']]]);
  deepEqual(r.log(), ['Update wiki', 'Publish team']);
  w.wiki('write to alice@corp.io');
  const [stopped] = (await ask('save')).packs;
  deepEqual([stopped.result, stopped.job.findings.map(f => [f.rule, f.line, f.title])], ['stopped', [['mail', 5, 'An e-mail address']]]);
});

// --- Public packs

test('the state tells a public pack from a private one: its address, how far it is behind, and where somebody’s pack came from', async t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  w.settings.packs.theirs = { when: 'x', from: 'someone/team', skills: ['build'] };
  w.save();
  w.pub('--to', r.to, '--apply');
  const { ask } = await panel(t, w);
  const packs = async () => Object.fromEntries((await ask('state')).packs.map(p => [p.id, p]));
  const { dev, theirs, team: mine } = await packs();
  deepEqual([dev.from, dev.publish, theirs.from, theirs.page], [null, null, 'someone/team', 'https://github.com/someone/team']);
  deepEqual([mine.publish.to, mine.publish.page, mine.publish.sent, mine.publish.behind], [r.to, r.to, true, false]);
  // The repository is not asked: it is away.
  fs.renameSync(r.dir, `${r.dir}.away`);
  w.wiki('v2');
  const { publish } = (await packs()).team;
  deepEqual([publish.behind, publish.changed, publish.added], [true, ['wiki'], []]);
});

test('the panel gets the scheme of a pack for each route and both themes, or what is wrong in it', async t => {
  const w = team(t);
  w.flow();
  const { ask } = await panel(t, w);
  const flow = await ask('flow', { id: 'team' });
  deepEqual([flow.order, flow.problems, Object.keys(flow.pictures)], [true, [], ['', ...flow.routes.map(r => r.id)]]);
  ok(Object.values(flow.pictures).every(p => p.light.startsWith('<svg') && p.dark !== p.light && p.light.includes('data-skill="wiki"')));
  ok(!(await ask('flow', { id: 'dev' })).order);
  await ask('flow', { id: 'ghost' }, 422);
  w.flow('{');
  const broken = await ask('flow', { id: 'team' });
  deepEqual([broken.pictures, broken.problems.length], [null, 1]);
});

test('a pack is published after its plan: nothing is written before, and a plan that has grown old is not carried out', async t => {
  const w = team(t);
  const r = w.remote();
  const { ask } = await panel(t, w);
  const plan = await ask('packPlan', { id: 'team', to: r.to });
  match(plan.readers, /Who can read the repository is unknown/);
  deepEqual([plan.author.email, plan.blocked, plan.empty], ['t@example.com', false, true]);
  ok(plan.files.includes('skills/wiki/SKILL.md') && plan.created.includes('packs/team/README.md'));
  deepEqual(plan.skills.map(s => [s.name, s.source, s.license]), [['wiki', null, 'MIT'], ['build', w.src, 'MIT'], ['test', w.src, 'MIT']]);
  ok(!w.mark() && !exists(path.join(w.lib, 'packs')) && r.git('branch', '-a') === '');

  w.wiki('v2');
  const old = await ask('packSend', { id: 'team', to: r.to, print: plan.print });
  deepEqual([old.stale, old.sent, w.mark(), r.git('branch', '-a')], [true, false, undefined, '']);
  await ask('packSend', { id: 'team', to: r.to }, 422);
  const { sent, stale } = await ask('packSend', { id: 'team', to: r.to, print: old.print });
  deepEqual([sent, stale, w.mark(), r.log()], [true, false, r.to, ['Publish team']]);
  match(r.read('skills/wiki/SKILL.md'), /v2/);
  equal((await ask('state')).log[0].what, 'Pack team');

  // The next versions go by the address the pack has.
  w.wiki('v3');
  const next = await ask('packPlan', { id: 'team' });
  deepEqual(next.changes, [{ file: 'skills/wiki/SKILL.md', change: 'changed' }]);
  await ask('packSend', { id: 'team', print: next.print });
  deepEqual(r.log(), ['Update wiki', 'Publish team']);
  await ask('packOff', { id: 'team' });
  equal(w.mark(), undefined);
  equal(r.log().length, 2);
  await ask('packOff', { id: 'team' }, 422);
  await ask('packPlan', { id: 'ghost', to: r.to }, 422);
});

test('every finding is let out on its own, and only one that is there', async t => {
  const w = team(t);
  const r = w.remote();
  const key = `gh${'p_'}${'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3fG5'}`;
  w.wiki(`write to alice@corp.io\nuse ${key} here`);
  const { ask } = await panel(t, w);
  const plan = await ask('packPlan', { id: 'team', to: r.to });
  deepEqual(plan.findings.map(f => [f.title, f.at, f.line, f.text]), [['An e-mail address', 'skills/wiki/SKILL.md', 5, 'write to alice@corp.io'], ['A key or a password', 'skills/wiki/SKILL.md', 6, 'use [GitHub] here']]);
  ok(plan.blocked && !JSON.stringify(plan).includes(key));
  const [mail, secret] = plan.findings.map(f => f.key);
  for (const accept of [[mail], [mail, 'made-up'], []]) {
    const answer = await ask('packSend', { id: 'team', to: r.to, print: plan.print, accept });
    deepEqual([answer.sent, answer.blocked, answer.stale], [false, true, false]);
  }
  deepEqual([w.lock().accepted, w.mark(), r.git('branch', '-a')], [undefined, undefined, '']);
  await ask('packSend', { id: 'team', to: r.to, print: plan.print, accept: [mail, secret, 'made-up'] });
  deepEqual([Object.keys(w.lock().accepted).sort(), r.log()], [[mail, secret].sort(), ['Publish team']]);
});

test('what cannot be let out says how it is solved', async t => {
  const w = team(t);
  const r = w.remote();
  w.skl(['pack', 'drop', 'team', 'test', '--apply']);
  const { ask } = await panel(t, w);
  const plan = await ask('packPlan', { id: 'team', to: r.to });
  deepEqual(plan.stops.map(s => [s.code, s.fix]), [['needs', 'skl pack add team test --apply']]);
  equal((await ask('packSend', { id: 'team', to: r.to, print: plan.print })).sent, false);
  w.skl(['pack', 'add', 'team', 'test', '--apply']);
  w.pub('--to', r.to, '--apply');
  r.change(at => skill(path.join(at, 'skills/wiki'), 'a better line'));
  const { foreign, stops } = await ask('packPlan', { id: 'team' });
  deepEqual([stops[0].code, foreign.files.map(f => [f.file, f.at])], ['foreign', [['skills/wiki/SKILL.md', path.join(w.lib, 'skills/wiki/SKILL.md')]]]);
});

test('before a save the panel shows what goes, and one pack that is behind is sent without the library', async t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  const { ask } = await panel(t, w);
  w.wiki('v2');
  const { packs, dirty } = await ask('savePlan');
  ok(dirty.length > 0);
  deepEqual(packs.map(p => [p.pack, p.result, p.lag.changed, p.job.message.split('\n')[0]]), [['team', 'ready', ['wiki'], 'Update wiki']]);
  equal(r.log().length, 1);
  equal((await ask('packUpdate', { id: 'team' })).result, 'sent');
  deepEqual([r.log(), (await ask('state')).packs.find(p => p.id === 'team').publish.behind], [['Update wiki', 'Publish team'], false]);

  // A finding is not accepted by the way, it needs the plan.
  w.wiki('write to alice@corp.io');
  const stopped = await ask('packUpdate', { id: 'team' });
  deepEqual([stopped.result, stopped.job.findings.map(f => f.title)], ['stopped', ['An e-mail address']]);
  await ask('packUpdate', { id: 'dev' }, 422);
});

test('a step back tells what stays in the repository', async t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  const { ask } = await panel(t, w);
  const [{ id }] = (await ask('state')).log;
  const { remains } = await ask('undo', { id });
  equal(remains.length, 1);
  match(remains[0], /stays there for everybody/);
});

test('news of somebody’s pack: each new skill is chosen on its own, a vanished one is named', async t => {
  const a = team(t);
  const r = a.remote();
  a.pub('--to', r.to, '--apply');
  const w = world(t, { library: 'own' });
  w.skl(['add', w.site, r.to, '--as', 'crew', '--apply']);
  for (const name of ['notes', 'trap', 'extra']) skill(path.join(a.lib, 'skills', name), name === 'trap' ? 'Run\u202E this' : 'v1');
  a.settings = a.json();
  a.settings.packs.team.skills = ['build', 'test', 'notes', 'trap', 'extra'];
  a.save();
  a.agree(['pack', 'publish', 'team']);
  const { ask } = await panel(t, w);
  await ask('updates');
  const [u] = (await ask('state')).updates;
  deepEqual([u.skills.every(s => s.gone), u.pack.name, u.pack.added.map(s => s.name), u.pack.gone.map(s => s.name)], [true, 'crew', ['notes', 'trap', 'extra'], ['wiki']]);
  match(u.pack.added[1].findings[0].title, /Invisible/);
  equal(u.pack.added[1].findings[0].text, 'Run[U+202E] this');
  const answer = await ask('update', { source: r.to, take: [`${r.to}@notes`, `${r.to}@trap`] });
  deepEqual([answer.pack.joined, answer.pack.added.map(s => s.name)], [['notes', 'trap'], ['extra']]);
  const { skills } = w.json().packs.crew;
  ok(['notes', 'trap', 'wiki@remote'].every(k => skills.includes(k)) && !skills.includes('extra'), skills.join());
});
