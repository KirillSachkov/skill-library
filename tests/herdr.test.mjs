// The Skills tab in Herdr: what it asks the program, and how it comes to the window and leaves it.
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { assert, commit, exists, FLOW, fs, git, PACKAGE, path, read, skill, team, world, write } from './world.mjs';

const { equal, deepEqual, match, ok, notEqual } = assert;
const ASK = path.join(PACKAGE, 'src', 'herdr', 'ask.mjs');
const asker = w => (ask, data = {}) => {
  const run = spawnSync(process.execPath, [ASK, JSON.stringify({ ask, ...data })], { cwd: w.root, encoding: 'utf8', env: w.env() });
  return run.stdout ? JSON.parse(run.stdout) : { broken: run.stderr };
};

// --- Questions

test('a look tells the skills of the thread’s project and is not repeated while nothing changes', t => {
  const w = world(t);
  w.ready();
  commit(w.shop);
  const ask = asker(w);
  const inside = path.join(w.shop, 'src');
  fs.mkdirSync(inside);
  const seen = ask('look', { folder: inside });
  deepEqual(seen.at, { top: w.shop, project: w.shop });
  deepEqual(seen.here.map(x => [x.name, x.description, x.byName]), [['build', 'Skill build', false], ['test', 'Skill test', false]]);
  ok(seen.library.targets.some(p => p.id === 'shop') && seen.library.skills.length === 3 && !seen.library.rules);
  equal(seen.lang, 'en');
  deepEqual(ask('look', { folder: inside, have: seen.stamp }), { same: true });
  write(path.join(inside, 'app.js'), 'x');
  deepEqual(ask('look', { folder: inside, have: seen.stamp }), { same: true });

  // An edit by an agent, its commit, a new text in the library: each of them is news.
  let have = seen.stamp;
  for (const change of [() => skill(w.at(w.shop, 'build'), 'edited here'), () => commit(w.shop), () => skill(path.join(w.lib, 'skills', 'wiki'), 'v2')]) {
    change();
    const next = ask('look', { folder: inside, have });
    notEqual(next.stamp, have);
    ok(next.library);
    have = next.stamp;
  }
  equal(ask('look', {}).at, null);
});

test('a thread in a worktree belongs to the project it was made from', t => {
  const w = world(t);
  commit(w.site);
  const tree = path.join(w.root, 'trees', 'fix');
  git(w.site, 'worktree', 'add', '-q', tree);
  skill(w.claude(tree, 'pages'), 'v1', 'disable-model-invocation: true\n');
  const seen = asker(w)('look', { folder: tree });
  // Git writes the whole path of the project, on Windows the temporary folder has a short one, too.
  const whole = fs.realpathSync.native;
  deepEqual([seen.at.top, whole(seen.at.project), seen.here.map(x => [x.name, x.byName])], [tree, whole(w.site), [['pages', true]]]);
  const plain = path.join(w.root, 'plain');
  fs.mkdirSync(plain);
  deepEqual(asker(w)('look', { folder: plain }).at, { top: plain, project: plain });
});

test('a switch puts its skill in place and leaves the rest waiting', t => {
  const w = world(t);
  const ask = asker(w);
  // Nothing of the list of shop is in place yet.
  deepEqual(ask('turn', { target: 'shop', item: 'wiki', on: true }).done, 1);
  ok(exists(w.at(w.shop, 'wiki')) && !exists(w.at(w.shop, 'build')));
  ask('turn', { target: 'shop', item: 'wiki', on: false });
  ok(!exists(w.at(w.shop, 'wiki')));
  match(ask('turn', { target: 'shop', item: 'nobody', on: true }).error, /nobody/);
  deepEqual(w.use('shop'), ['pack:dev']);
});

test('a pack for all projects tells first what it changes, and gives the copies back when it leaves', t => {
  const w = world(t);
  w.ready();
  const ask = asker(w);
  const own = () => [exists(w.at(w.shop, 'build')), exists(w.at(w.shop, 'test')), exists(w.at(w.user, 'build'))];
  const before = [w.json(), own()];
  const both = ['build', 'test'];
  // Only thought through.
  deepEqual(ask('foresee', { target: 'global', item: 'pack:dev', on: true }).places, [{ id: 'global', comes: both, goes: [] }, { id: 'shop', comes: [], goes: both }]);
  deepEqual([w.json(), own()], before);
  ask('turn', { target: 'global', item: 'pack:dev', on: true });
  deepEqual(own(), [false, false, true]);
  deepEqual(ask('foresee', { target: 'global', item: 'pack:dev', on: false }).places, [{ id: 'global', comes: [], goes: both }, { id: 'shop', comes: both, goes: [] }]);
  ask('turn', { target: 'global', item: 'pack:dev', on: false });
  deepEqual([w.json(), own()], before);
});

test('what was done comes with what is there now, and an unchanged library is not worked out twice', t => {
  const w = world(t);
  w.ready();
  const ask = asker(w);
  const { now } = ask('turn', { target: 'shop', item: 'wiki', on: true, then: w.shop });
  ok(now.library.targets.find(p => p.id === 'shop').want.some(x => x.ref === 'wiki'));
  const kept = fs.readdirSync(path.join(w.root, 'cache', 'herdr')).map(f => path.join(w.root, 'cache', 'herdr', f));
  equal(kept.length, 1);
  // The kept answer is given as it is while the folders are the same, and never after a change.
  write(kept[0], read(kept[0]).replace('"days":30', '"days":31'));
  equal(ask('look', { folder: w.shop }).library.days, 31);
  skill(w.at(w.shop, 'late'));
  equal(ask('look', { folder: w.shop }).library.days, 30);
  write(kept[0], 'broken');
  equal(ask('look', { folder: w.shop }).library.days, 30);
});

test('skills of a repository are looked at first, then taken', t => {
  const w = world(t);
  const ask = asker(w);
  const { skills } = ask('source', { address: w.src });
  deepEqual(skills.map(x => [x.name, x.have]), [['build', true], ['plan', false], ['test', true]]);
  const { ref } = skills[1];
  const { now } = ask('add', { target: 'shop', refs: [ref], then: w.shop });
  ok(exists(w.at(w.shop, 'plan')) && now.library.skills.some(x => x.id === 'plan'));
  ok(ask('add', { target: 'shop', refs: [`${w.src}@nothing`] }).error);
  ok(ask('source', { address: `${w.src}-gone` }).error);
});

test('the text of a skill, a comparison and any action of the panel', t => {
  const w = world(t);
  w.ready();
  write(path.join(w.lib, 'skills', 'build', 'more', 'cases.md'), 'x');
  const ask = asker(w);
  const text = ask('read', { dir: path.join(w.lib, 'skills', 'build') });
  deepEqual(text, { text: 'build v1', files: ['LICENSE', 'more/cases.md'] });
  skill(w.at(w.shop, 'test'), 'mine');
  ok(ask('diff', { target: 'shop', name: 'test' }).patch[0].lines.includes('+mine'));
  ask('act', { action: 'mode', with: { ids: ['wiki'], byName: true } });
  match(w.library('wiki'), /disable-model-invocation: true/);
  match(ask('act', { action: 'nothing', with: {} }).error, /nothing/);
  fs.rmSync(path.join(w.config, 'device.json'));
  ok(ask('look', { folder: w.shop }).error);
});

test('the tab tells a public pack, notices an edit of its own files and sends what is behind', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  w.skl(['pack', 'publish', 'team', '--to', r.to, '--apply']);
  const ask = asker(w);
  const seen = ask('look', { folder: null });
  const mine = answer => answer.library.packs.find(p => p.id === 'team').publish;
  deepEqual([mine(seen).page, mine(seen).behind, seen.library.packs.find(p => p.id === 'dev').publish], [r.to, false, null]);
  const note = path.join(w.lib, 'packs/team/images/deep/scheme.svg');
  write(note, '<svg/>');
  const next = ask('look', { folder: null, have: seen.stamp });
  deepEqual([mine(next).behind, mine(next).files], [true, true]);
  write(note, '<svg></svg>');
  const later = ask('look', { folder: null, have: next.stamp });
  write(path.join(w.lib, 'skills/wiki/more/cases.md'), 'x');
  const last = ask('look', { folder: null, have: later.stamp });
  deepEqual(mine(last).changed, ['wiki']);
  write(path.join(w.lib, 'skills/wiki/more/cases.md'), 'another');
  notEqual(ask('look', { folder: null }).stamp, last.stamp);

  const sent = ask('act', { action: 'packUpdate', with: { id: 'team' }, then: null });
  deepEqual([sent.result, mine(sent.now).behind, r.read('images/deep/scheme.svg')], ['sent', false, '<svg></svg>']);
});

test('the scheme of a pack comes as files that the window can draw, and a new one has another name', t => {
  const w = team(t);
  w.flow();
  const ask = asker(w);
  const home = path.join(w.user, '.config', 'herdr-app');
  const { order, routes, pictures, width, problems } = ask('flow', { id: 'team' });
  deepEqual([order, problems, routes.map(r => r.id), pictures.length, width], [true, [], ['full', 'small'], 6, 360]);
  const texts = pictures.map(p => read(path.join(home, p.path)));
  ok(texts.every((svg, i) => svg.includes(`height="${pictures[i].height}"`)) && new Set(texts).size === 6);
  deepEqual(ask('flow', { id: 'team' }).pictures, pictures);

  const old = path.join(home, 'cache/skill-library/0000000000000000.svg');
  write(old, '<svg/>');
  fs.utimesSync(old, new Date(0), new Date(0));
  w.flow({ ...FLOW, steps: FLOW.steps.slice(0, 5) });
  ok(ask('flow', { id: 'team' }).pictures.every(p => !pictures.some(q => q.path === p.path)));
  ok(!exists(old) && exists(path.join(home, pictures[0].path)));

  w.flow('{');
  const broken = ask('flow', { id: 'team' });
  deepEqual([broken.pictures, broken.problems.length], [[], 1]);
  equal(ask('flow', { id: 'dev' }).pictures.length, 2);
});

// --- The window

const app = w => path.join(w.user, '.config', 'herdr-app');
const layoutOf = w => JSON.parse(read(path.join(app(w), 'layouts', 'kit.json')));
const tabs = w => layoutOf(w).children[1].children[0].children.map(n => n.id);
const keysOf = w => JSON.parse(read(path.join(app(w), 'keys.json')));
const mod = (w, ...at) => path.join(app(w), 'mods', 'skill-library', ...at);
const KEY = process.platform === 'darwin' ? 'cmd-shift-s' : 'ctrl-shift-s';
function kit(w, keys = { global: {}, 'layout:kit': { 'f2': 'kit.rename' } }) {
  const block = id => ({ id, type: 'block', content: { mod: 'kit', props: { view: id } } });
  write(path.join(app(w), 'layouts', 'kit.json'), JSON.stringify({ id: 'root', children: [block('list'), { id: 'panel', children: [{ id: 'panel-body', type: 'stack', children: [block('files'), block('changes')] }] }] }));
  write(path.join(app(w), 'keys.json'), JSON.stringify(keys));
}

test('without herdr-kit there is no place for the tab', t => {
  const w = world(t);
  match(w.skl(['herdr'], 2), /herdr-kit/);
  match(w.skl(['herdr', 'off']), /no Skills tab/);
  ok(!exists(app(w)));
});

test('the tab comes once, is updated, and leaves nothing behind', t => {
  const w = world(t);
  kit(w);
  const before = [layoutOf(w), keysOf(w)];
  match(w.skl(['herdr']), /--apply/);
  deepEqual(tabs(w), ['files', 'changes']);
  equal(w.data(['herdr', '--apply']).state, 'on');
  equal(w.data(['herdr', '--apply']).state, 'on');
  deepEqual(tabs(w), ['files', 'changes', 'skill-library']);
  deepEqual([keysOf(w)['layout:kit'][KEY], Object.values(keysOf(w)['mod:skill-library'])[0]], ['kit.tab-skill-library', 'skill-library.close']);
  ok(exists(mod(w, 'main.js')) && read(mod(w, 'place.js')).includes('ask.mjs'));

  // An earlier version of the program put another text there, and a file that is not needed any more.
  write(mod(w, 'main.js'), 'old');
  write(mod(w, 'gone.js'), 'old');
  equal(w.data(['herdr']).state, 'old');
  match(w.skl(['doctor'], 1), /skl herdr --apply/);
  w.skl(['use', '--apply']);
  equal(w.data(['herdr']).state, 'on');
  ok(!exists(mod(w, 'gone.js')));

  // A key taken away by hand does not come back with an update.
  const { 'layout:kit': { [KEY]: _, ...rest }, ...others } = keysOf(w);
  write(path.join(app(w), 'keys.json'), JSON.stringify({ ...others, 'layout:kit': rest }));
  write(mod(w, 'main.js'), 'old');
  w.skl(['use', '--apply']);
  deepEqual([w.data(['herdr']).state, KEY in keysOf(w)['layout:kit']], ['on', false]);

  w.skl(['herdr', 'off']);
  equal(tabs(w).length, 3);
  equal(w.data(['herdr', 'off', '--apply']).state, 'off');
  deepEqual([layoutOf(w), keysOf(w), exists(mod(w))], [...before, false]);
});

test('a key the person uses stays theirs', t => {
  const w = world(t);
  kit(w, { global: { [KEY]: 'tab.new' } });
  w.skl(['herdr', '--apply']);
  equal(keysOf(w)['layout:kit']?.[KEY], undefined);
  // Inside the tab its own keys go first.
  ok(Object.keys(keysOf(w)['mod:skill-library']).length);
  w.skl(['herdr', 'off', '--apply']);
  equal(keysOf(w).global[KEY], 'tab.new');
});

test('the tab leaves with the library and comes back with it', t => {
  const w = world(t);
  w.ready();
  kit(w);
  w.skl(['herdr', '--apply']);
  match(w.skl(['leave']), /tab in Herdr/);
  w.skl(['leave', '--apply']);
  deepEqual([tabs(w), exists(mod(w))], [['files', 'changes'], false]);
  w.skl(['connect', w.lib, '--apply']);
  deepEqual([tabs(w).at(-1), exists(mod(w, 'main.js'))], ['skill-library', true]);
});

test('the tab remembers a Node.js that stays when the terminal closes', t => {
  const w = world(t);
  kit(w);
  const node = process.platform === 'win32' ? 'node.exe' : path.join('bin', 'node');
  const chosen = path.join(w.root, 'fnm', 'aliases', 'default');
  const terminal = path.join(w.root, 'fnm_multishells', '1_2');
  write(path.join(chosen, node), '');
  fs.mkdirSync(path.dirname(terminal));
  fs.symlinkSync(chosen, terminal, 'junction');
  w.path = [path.dirname(path.join(terminal, node)), w.path].join(path.delimiter);
  w.skl(['herdr', '--apply']);
  const place = JSON.parse(read(mod(w, 'place.js')).replace(/^[^{]*/, '').replace(/;\s*$/, ''));
  equal(place.node.toLowerCase(), path.join(chosen, node).toLowerCase());
});
