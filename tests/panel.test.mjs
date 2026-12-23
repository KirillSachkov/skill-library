// The panel: who may talk to its server, and what its actions do to files.
import test from 'node:test';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { assert, exists, fs, path, read, SKL, skill, world } from './world.mjs';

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
  await ask('toggle', { target: 'ghost', item: 'own/wiki', on: true }, 422);
  await ask('open', { target: '../../etc' }, 422);
  await ask('skill', { id: 'own/../../etc' }, 422);
  await ask('projectAdd', { path: 'shop' }, 422);
  await ask('create', { name: '../out', when: 'x' }, 422);
  ok(!exists(path.join(w.lib, 'out')));
});

test('a switch writes the decision, and folders change only by sync', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  await ask('toggle', { target: 'shop', item: 'own/wiki', on: true });
  deepEqual(w.use('shop'), ['dev', 'own/wiki']);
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

test('folders of another program are shown from the library and from the home folder', async t => {
  const w = world(t);
  skill(path.join(w.lib, 'server', 'inside'));
  skill(path.join(w.user, 'elsewhere', 'outside'));
  w.settings.shown = { Server: ['server', '~/elsewhere'] };
  w.save();
  const { ask } = await panel(t, w);
  const state = await ask('state');
  const group = state.targets.find(t => t.id === 'Server');
  deepEqual(group.rows.map(r => r.name), ['inside', 'outside']);
});

test('sync takes only the chosen rows and refuses a stale list', async t => {
  const w = world(t);
  w.ready();
  const { ask } = await panel(t, w);
  await ask('place', { ids: ['own/wiki'], targets: ['shop', 'global'] });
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

test('install by a link: look, choose, put into folders at once', async t => {
  const w = world(t);
  const { ask } = await panel(t, w);
  const seen = await ask('look', { address: w.src });
  deepEqual(seen.skills.map(x => x.name).sort(), ['build', 'plan', 'test']);
  ok(!JSON.stringify(seen).includes('"dir"'));
  const done = await ask('install', { picks: [{ address: w.src, names: ['plan'] }], targets: ['hub'], now: true });
  deepEqual(done.refs, [`${w.src}@plan`]);
  match(w.installed(w.hub, 'plan'), /plan v1/);
  await ask('install', { picks: [{ address: w.src, names: ['build'] }], targets: ['hub'], now: false });
  ok(!exists(w.at(w.hub, 'build')));
});

test('a skill stopped by the check needs an explicit agreement', async t => {
  const w = world(t);
  w.publish('plan', 'Hidden \u{E0041}\u{E0042} words');
  const { ask } = await panel(t, w);
  const picks = [{ address: w.src, names: ['plan'] }];
  const [plan] = (await ask('look', picks[0])).skills.filter(x => x.name === 'plan');
  equal(plan.findings[0].level, 'stop');
  await ask('install', { picks, targets: ['hub'], now: true }, 422);
  equal(w.use('hub').length, 1);
  await ask('install', { picks, targets: ['hub'], now: true, agree: true });
  ok(exists(w.at(w.hub, 'plan')));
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
  equal((await ask('create', { name: 'cover', when: 'Makes covers' })).id, 'own/cover');
  equal((await ask('packSave', { title: 'Видео', when: 'videos', skills: ['own/cover'], targets: ['hub'] })).id, 'video');
  deepEqual(w.use('hub'), ['own/wiki', 'video']);
  await ask('packDelete', { id: 'video', unpack: true });
  deepEqual(w.use('hub'), ['own/wiki', 'own/cover']);
  await ask('remove', { id: 'own/cover' });
  ok(!exists(path.join(w.lib, 'own/cover')));
  const { trash } = await ask('state');
  await ask('restore', { id: trash[0].id });
  ok(exists(path.join(w.lib, 'own/cover/SKILL.md')));
});

test('an edited copy waits for a decision and goes to the library or back', async t => {
  const w = world(t);
  w.ready();
  w.skl(['add', 'shop', 'own/wiki', '--apply']);
  const { ask } = await panel(t, w);
  const edit = () => fs.appendFileSync(path.join(w.at(w.shop, 'wiki'), 'SKILL.md'), 'edited here\n');
  edit();
  const row = (await ask('state')).targets.find(x => x.id === 'shop').rows.find(r => r.name === 'wiki');
  equal(row.stop, true);
  await ask('settle', { target: 'shop', name: 'wiki', keep: 'mine' });
  match(read(path.join(w.lib, 'own/wiki/SKILL.md')), /edited here/);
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
  w.settings.projects.site = { use: ['own/wiki'] };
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
  equal((await ask('take', { path: found.loose[0].places[0].path })).id, 'own/letters');
  ok(exists(path.join(w.lib, 'own/letters/SKILL.md')) && exists(path.join(w.root, 'notes/letters/SKILL.md')));
  equal((await ask('search', { folder: w.root })).loose[0].have, true);
});
