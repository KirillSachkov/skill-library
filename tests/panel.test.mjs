// The panel: who may talk to its server, and what its actions do to files.
import test from 'node:test';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { assert, commit, exists, fs, git, path, read, SKL, skill, world, write } from './world.mjs';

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

test('unknown actions, targets and folders are refused', async t => {
  const w = world(t);
  const { ask } = await panel(t, w);
  for (const action of ['constructor', '__proto__', 'nothing']) await ask(action, {}, 422);
  await ask('toggle', { target: 'ghost', item: 'skills/wiki', on: true }, 422);
  await ask('open', { target: '../../etc' }, 422);
  await ask('skill', { id: 'skills/../../etc' }, 422);
  await ask('projectAdd', { path: 'shop' }, 422);
  await ask('create', { name: '../out', when: 'x' }, 422);
  ok(!exists(path.join(w.lib, 'out')));
});

test('a switch writes the decision, and folders change only by sync', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  await ask('toggle', { target: 'shop', item: 'skills/wiki', on: true });
  deepEqual(w.use('shop'), ['dev', 'skills/wiki']);
  ok(!exists(w.at(w.shop, 'wiki')));

  const rows = waiting(await ask('state'));
  deepEqual(rows.map(r => [r.target, r.name]), [['shop', 'wiki']]);
  equal((await ask('sync', { rows })).done, 1);
  match(w.installed(w.shop, 'wiki'), /v1/);
  deepEqual(waiting(await ask('state')), []);

  // Back through the journal: again only the decision.
  const { log } = await ask('state');
  await ask('undo', { id: log.find(e => e.canUndo).id });
  deepEqual(w.use('shop'), ['dev']);
  ok(exists(w.at(w.shop, 'wiki')));
});

test('sync takes only the chosen rows and refuses a stale list', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  await ask('place', { ids: ['skills/wiki'], targets: ['shop', 'global'] });
  await ask('toggle', { target: 'shop', item: `${w.src}@test`, on: false });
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
  w.settings.global = ['skills/wiki'];
  w.settings.projects.hub.use = [];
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

test('the state names whose each skill is and where its original lies', async t => {
  const w = world(t);
  w.ready();
  // The author's repository is a connected project now: what it gives to others is still mine.
  skill(w.at(w.author, 'plan'), 'plan v2');
  fs.rmSync(path.join(w.author, 'skills', 'dev', 'plan'), { recursive: true });
  commit(w.author);
  const elsewhere = w.rival();
  skill(w.at(w.hub, 'status'));
  skill(w.at(w.hub, 'stray'));
  w.settings = { ...w.json(), projects: { ...w.json().projects, author: { remote: w.src, use: [], own: ['plan'] } } };
  w.settings.projects.hub.own = ['status'];
  w.settings.projects.site = { remote: 'me/site', use: [`${w.src}@plan`, elsewhere] };
  Object.assign(w.device.projects, { author: w.author, site: w.site });
  w.save();
  w.saveDevice();
  git(w.author, 'remote', 'add', 'origin', w.src);
  w.skl(['get', elsewhere]);
  const { ask } = await panel(t, w);
  const { skills } = await ask('state');
  const about = Object.fromEntries(skills.map(x => [x.id, [x.mine, x.home, x.same ?? null]]));
  deepEqual(about['skills/wiki'], [true, 'library', null]);
  deepEqual(about['hub:status'], [true, 'hub', null]);
  deepEqual(about[elsewhere], [false, null, null]);
  deepEqual(about[`${w.src}@plan`], [true, 'author', null]);
  // One skill, although the project and the library both name it.
  deepEqual(about['author:plan'], [true, 'author', `${w.src}@plan`]);
  // Nobody has decided about this one yet.
  deepEqual(about['hub:stray'], [false, 'hub', null]);
});

test('a new version is shown, accepted and taken back', async t => {
  const w = world(t);
  w.ready();
  w.publish('build', 'build v2');
  const { ask } = await panel(t, w);
  deepEqual((await ask('updates')).updates, [w.src]);
  const [source] = (await ask('state')).sources;
  deepEqual(source.update.skills.map(x => x.name), ['build']);
  ok(source.update.skills[0].patch[0].lines.includes('+build v2'));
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
  await ask('packSave', { name: 'Видео', when: 'videos', skills: ['skills/cover'] }, 422);
  equal((await ask('packSave', { name: 'films', when: 'films', skills: ['skills/cover'], targets: ['hub'] })).id, 'films');
  equal((await ask('packSave', { id: 'films', name: 'video', when: 'videos' })).id, 'video');
  deepEqual(w.use('hub'), ['skills/wiki', 'video']);
  await ask('packDelete', { id: 'video', unpack: true });
  deepEqual(w.use('hub'), ['skills/wiki', 'skills/cover']);
  await ask('remove', { id: 'skills/cover' });
  ok(!exists(path.join(w.lib, 'skills/cover')));
  const { trash } = await ask('state');
  await ask('restore', { id: trash[0].id });
  ok(exists(path.join(w.lib, 'skills/cover/SKILL.md')));
});

test('an edited copy waits for a decision and goes to the library or back', async t => {
  const w = world(t);
  w.ready();
  w.skl(['add', 'shop', 'skills/wiki', '--apply']);
  const { ask } = await panel(t, w);
  const edit = () => fs.appendFileSync(path.join(w.at(w.shop, 'wiki'), 'SKILL.md'), 'edited here\n');
  edit();
  const row = (await ask('state')).targets.find(x => x.id === 'shop').rows.find(r => r.name === 'wiki');
  equal(row.stop, true);
  await ask('settle', { target: 'shop', name: 'wiki', keep: 'mine' });
  match(read(path.join(w.lib, 'skills/wiki/SKILL.md')), /edited here/);
  fs.appendFileSync(path.join(w.at(w.shop, 'wiki'), 'SKILL.md'), 'once more\n');
  await ask('settle', { target: 'shop', name: 'wiki', keep: 'library' });
  ok(!w.installed(w.shop, 'wiki').includes('once more'));
});

test('a skill needed by another one is brought back or leaves together with it', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  const needed = async () => (await ask('state')).targets.find(x => x.id === 'shop').rows.find(r => r.code === 'needed');
  await ask('toggle', { target: 'shop', item: `${w.src}@test`, on: false });
  await ask('sync', { rows: waiting(await ask('state')) });
  equal((await needed()).by, 'build');
  await ask('toggle', { target: 'shop', item: '-test', on: false });
  deepEqual(w.use('shop'), ['dev']);
  await ask('toggle', { target: 'shop', item: `${w.src}@test`, on: false });
  await ask('toggle', { target: 'shop', item: 'build', on: false });
  equal(await needed(), undefined);
});

test('a leftover copy from the library goes to the trash', async t => {
  const w = world(t);
  w.ready();
  fs.cpSync(w.at(w.shop, 'build'), w.at(w.site, 'build'), { recursive: true });
  w.settings = w.json();
  w.settings.projects.site = { use: ['skills/wiki'] };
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

test('skills past the library: leave, move, rename, delete, and a search on the disk', async t => {
  const w = world(t);
  w.ready();
  w.skl(['add', w.site, '--apply']);
  for (const name of ['deploy', 'audit']) skill(w.at(w.shop, name));
  skill(path.join(w.root, 'notes', 'letters'), 'write letters');
  const { ask } = await panel(t, w);
  const strays = s => s.skills.filter(x => x.found).map(x => x.id).sort();
  const ownOf = id => w.json().projects[id].own;
  deepEqual(strays(await ask('state')), ['shop:audit', 'shop:deploy']);

  await ask('keep', { target: 'shop', names: ['audit', 'deploy'] });
  const s = await ask('state');
  deepEqual([strays(s), ownOf('shop')], [[], ['audit', 'deploy']]);
  // A recorded skill is shown to every agent by the next sync, not before the person agrees.
  await ask('sync', { rows: waiting(s) });
  match(w.installed(w.shop, 'deploy'), /name: deploy/);

  await ask('mode', { ids: ['shop:deploy'], byName: true });
  ok((await ask('state')).skills.find(x => x.id === 'shop:deploy').byName);
  equal((await ask('move', { id: 'shop:deploy', to: 'site' })).id, 'site:deploy');
  equal((await ask('rename', { from: 'site:deploy', to: 'release' })).id, 'site:release');
  await ask('rename', { from: 'site:release', to: '../x' }, 422);
  match(w.installed(w.site, 'release'), /name: release/);
  deepEqual([ownOf('shop'), ownOf('site')], [['audit'], ['release']]);

  await ask('remove', { id: 'site:release' });
  ok(!exists(w.at(w.site, 'release')));
  const { trash } = await ask('state');
  ok(trash[0].local);
  await ask('restore', { id: trash[0].id });
  match(w.installed(w.site, 'release'), /name: release/);

  await ask('files', { target: 'site', copies: true });
  await ask('sync', { rows: waiting(await ask('state')) });
  ok(!fs.lstatSync(w.claude(w.site, 'release')).isSymbolicLink());

  const found = await ask('search', { folder: w.root });
  deepEqual(found.loose.map(x => x.name), ['letters']);
  await ask('search', { folder: path.join(w.root, 'nowhere') }, 422);
  equal((await ask('take', { path: found.loose[0].places[0].path })).id, 'skills/letters');
  ok(exists(path.join(w.lib, 'skills/letters/SKILL.md')) && exists(path.join(w.root, 'notes/letters/SKILL.md')));
  equal((await ask('search', { folder: w.root })).loose[0].have, true);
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
