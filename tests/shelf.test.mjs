// What the tab in Herdr makes of the library's answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answers, asked, call, comes, consequences, differs, favourites, folded, folderIn, found, gitText, groups, late, loose, many, news, newsText, packs, packStands, pending, placeOf, placesIn, publicOf, rowsOf, savedText, schemeOf, search, sentText, share, standing, standsIn, stuck, unused, useOf, waiting } from '../herdr/skill-library/shelf.js';

const expect = got => ({ toEqual: want => assert.deepEqual(got, want), toBe: want => assert.strictEqual(got, want) });

const row = (name, more = {}) => ({ id: name, name, ref: name, code: 'ok', state: 'ok', todo: null, stop: false, warn: false, found: false, path: `/home/me/shop/.agents/skills/${name}`, fp: null, ...more });
const want = (ref, pack, by = null) => ({ ref, packs: pack ? [pack] : [], by });
const skill = (id, more = {}) => ({ id, name: id.split('@')[0], author: null, caption: `${id} caption`, description: `Use for ${id}`, byName: false, lines: 10, usage: null, needs: [], neededBy: [], ...more });
const place = (id, more = {}) => ({ id, title: id, path: `~/${id}`, flat: false, packs: [], want: [], rows: [], ...more });
const state = (targets, more = {}) => ({ days: 30, library: { path: '~/skill-library' }, updates: [], clashes: [], packs: [{ id: 'base', when: 'everywhere', skills: ['notes'] }, { id: 'code', when: 'there is code', skills: ['tdd', 'review'] }],
  skills: [skill('notes'), skill('tdd', { author: 'someone/skills' }), skill('review'), skill('deploy', { byName: true })], targets, ...more });
const all = place('global', { packs: ['base'], want: [want('notes', 'base')], rows: [row('notes')] });

test('a folder belongs to the nearest place around it', () => {
  const s = state([all, place('shop'), place('cart', { path: '~/shop/packages/cart' }), place('shop-old'), place('away', { path: null })]);
  const at = dir => placeOf(s, dir, '/home/me')?.id ?? null;
  expect([at('/home/me/shop'), at('/home/me/shop/src'), at('/home/me/shop/packages/cart/src'), at('/home/me/shop-old'), at('/home/me/site'), at('/home/me')]).toEqual(['shop', 'shop', 'cart', 'shop-old', null, null]);
  expect(placeOf(null, '/home/me/shop', '/home/me')).toBe(null);
  expect(folderIn(s, 'deploy@shop', '/home/me')).toBe('/home/me/skill-library/skills/deploy@shop');
});

test('skills stand by where they come from, each once', () => {
  const shop = place('shop', { packs: ['code'], want: [want('tdd', 'code'), want('review', 'code'), want('deploy')], rows: [
    row('tdd'), row('review', { todo: 'install', state: 'will be new' }), row('deploy'), row('notes', { code: 'twin', state: 'a copy' }), row('lint', { id: null, code: 'workspace', ref: null }),
    row('old', { id: null, todo: 'remove', state: 'will leave' }), row('mine', { id: null, code: 'edited', stop: true }), row('spare', { code: 'idle-minus', warn: true })] });
  const s = state([all, shop]), l = groups(s, shop, [{ name: 'lint', description: 'Checks the shop', byName: true, path: '/p/lint' }]);
  expect(l.map(g => [g.title, g.lines.map(x => x.name)])).toEqual([['Will leave', ['old']], ['code', ['tdd', 'review']], ['One by one', ['deploy']], ['Global already', ['notes']], ['Only here', ['lint']]]);
  expect([l[1].lines[1].up, l[2].lines[0].byName, l[4].lines[0].caption, l[4].lines[0].byName]).toEqual(['will be new', true, 'Checks the shop', true]);
  expect([waiting(shop).length, stuck(shop).map(r => r.name), many(shop)]).toEqual([2, ['mine', 'spare'], 6]);
  expect(loose(shop)).toBe(4);
  expect(groups(s, all).map(g => g.title)).toEqual(['base']);
  expect(found([{ name: 'lint', description: 'Checks', byName: false, path: '/p' }], 'here', 'Only here')[0].lines[0].caption).toBe('Checks');
  expect(found([], 'here', '')).toEqual([]);
});

test("what passes by itself isn't asked about", () => {
  expect(stuck(place('shop', { rows: [row('a', { code: 'draft', warn: true }), row('b', { code: 'twin-early', warn: true }), row('c', { code: 'flawed', warn: true }), row('d', { stop: true, todo: 'take' })] })).map(r => r.name)).toEqual(['c']);
});

test('each question has its answers, and one that takes a text away is asked twice', () => {
  const shop = place('shop'), said = (p, r) => answers(p, r).map(a => [a.action, a.data.keep ?? a.data.item ?? a.data.from ?? null, a.sure]);
  const edited = row('tdd', { code: 'edited', stop: true });
  expect(said(shop, edited)).toEqual([['settle', 'all', false], ['settle', 'here', false], ['settle', 'library', true]]);
  expect(said(all, edited)).toEqual([['settle', 'all', false], ['settle', 'library', true]]);
  expect(answers(shop, edited).filter(a => a.main).length).toBe(1);
  expect([null, 'tdd'].map(ref => answers(shop, row('tdd', { code: 'only-here', stop: true, ref })).at(-1).label)).toEqual(['Remove', 'The library’s text']);
  expect(said(shop, row('new', { code: 'stranger', found: true, texts: [] }))).toEqual([['adopt', null, false], ['away', null, true]]);
  expect(said(shop, row('new', { code: 'stranger-differs', found: true, texts: ['.claude', '.codex'] }))).toEqual([['adopt', '.claude', false], ['adopt', '.codex', false], ['away', null, true]]);
  expect(said(all, row('tdd', { code: 'stranger', found: true, other: true, texts: [] }))).toEqual([['settle', 'all', false], ['settle', 'library', true], ['keep', null, false], ['away', null, true]]);
  expect(said(shop, row('x', { code: 'dead-link', found: true }))).toEqual([['away', null, false]]);
  expect(said(shop, row('x', { code: 'unlisted' }))).toEqual([['toggle', 'x', false], ['settle', 'library', true]]);
  expect(said(shop, row('x', { code: 'needed', by: 'review' }))).toEqual([['toggle', '-x', false], ['toggle', 'review', false]]);
  expect(said(shop, row('x', { code: 'conflict', rivals: [{ ref: 'x', above: true }, { ref: 'x@shop', above: false }] }))).toEqual([['settle', 'x', false]]);
  expect(said(shop, row('x', { code: 'unheard-of' }))).toEqual([]);
  expect([differs(edited), differs(row('x', { code: 'gone' }))]).toEqual([true, false]);
});

test('where a skill stands, and packs as switches', () => {
  const shop = place('shop', { packs: ['code'], want: [want('tdd', 'code'), want('deploy'), want('review', undefined, 'deploy')] }), s = state([all, shop]);
  expect([standsIn(s, shop, 'tdd'), standsIn(s, shop, 'notes'), standsIn(s, shop, 'none'), standsIn(s, null, 'notes')]).toEqual(['here', 'global', null, 'global']);
  expect([comes(shop, 'tdd'), comes(shop, 'deploy'), comes(shop, 'review'), comes(shop, 'notes')]).toEqual([{ by: 'pack', of: 'code' }, { by: 'list', of: null }, { by: 'need', of: 'deploy' }, null]);
  expect(packs(s, shop).map(p => [p.id, p.on, p.above, p.n])).toEqual([['base', true, true, 1], ['code', true, false, 2]]);
  expect(packs(s, all).map(p => [p.id, p.on, p.above])).toEqual([['base', true, false], ['code', false, false]]);
});

test('the search looks for every word, and news without changes are none', () => {
  const lines = [{ name: 'a', caption: 'about notes', more: 'for a team' }, { name: 'notes', caption: '' }];
  expect([search(lines, 'NOTES'), search(lines, 'team notes'), search(lines, '  ')].map(l => l.map(x => x.name))).toEqual([['notes', 'a'], ['a'], ['a', 'notes']]);
  expect(news(state([all], { updates: [{ id: 'a/b', skills: [] }, { id: 'c/d', skills: [{ ref: 'tdd' }] }] })).map(u => u.id)).toEqual(['c/d']);
});

test("its use, and how it's called", () => {
  const s = state([all]);
  expect([useOf(s, skill('a', { usage: { state: 'used', count: 2 } })), useOf(s, skill('a', { usage: { state: 'unused', count: 0 } })), useOf(s, skill('a'))]).toEqual(['used 2 times in 30 days', 'never used', '']);
  expect([call('tdd', 'claude'), call('tdd', 'codex')]).toEqual(['/tdd ', '$tdd ']);
});

test('the scope chooses the places, and what waits is told once a skill', () => {
  const shop = place('shop', { rows: [row('tdd', { todo: 'install', state: 'not there', fp: '1' }), row('review', { code: 'edited', stop: true })] });
  const cart = place('cart', { rows: [row('tdd', { todo: 'install', state: 'not there', fp: '2' })] });
  const s = state([all, shop, cart], { clashes: [{ key: 'deploy', place: 'cart' }, { key: 'notes', place: null }] });
  expect([placesIn(s, 'all', shop), placesIn(s, 'here', shop), placesIn(s, 'global', shop), placesIn(s, 'here', null)].map(l => l.map(p => p.id))).toEqual([['global', 'shop', 'cart'], ['shop'], ['global'], []]);
  const list = pending(s.targets);
  expect(list.map(x => [x.name, x.places])).toEqual([['tdd', ['shop', 'cart']]]);
  expect(rowsOf(list)).toEqual([{ target: 'shop', name: 'tdd', fp: '1' }, { target: 'cart', name: 'tdd', fp: '2' }]);
  expect([asked(s, s.targets), asked(s, [shop]), asked(s, [all])].map(l => l.map(x => x.key))).toEqual([['shop/review', 'merge/deploy', 'merge/notes'], ['shop/review'], ['merge/notes']]);
});

test('what stands and what could, folded by where it comes from', () => {
  const shop = place('shop', { packs: ['code'], want: [want('tdd', 'code'), want('deploy')], rows: [row('tdd'), row('deploy', { todo: 'install' })] });
  const s = state([all, shop]);
  const seen = (scope, here) => Object.values(standing(s, scope, here)).map(l => l.map(x => `${x.name}: ${x.by.title}`));
  expect(seen('all')).toEqual([['notes: My own', 'tdd: someone/skills', 'deploy: My own'], ['review: My own']]);
  // What waits for a sync stands in the list of its own.
  expect(seen('here', shop)).toEqual([['tdd: Pack code'], ['notes: My own', 'review: My own']]);
  expect(standing(s, 'here', shop).out.map(x => x.above)).toEqual([true, false]);
  expect(standing(s, 'here', null, [{ name: 'lint', description: 'Checks', byName: false, path: '/p' }]).in.map(x => x.by.title)).toEqual(['Only here']);
  expect(folded(standing(s, 'all').in).map(g => [g.title, g.lines.length])).toEqual([['My own', 2], ['someone/skills', 1]]);
  expect(packStands(s, 'code').map(p => p.id)).toEqual(['shop']);
});

test('what a switch leads to, in words', () => {
  const s = state([all, place('shop'), place('cart')]);
  const said = places => consequences(s, places).map(x => [x.kind, x.title, x.where, x.what]);
  expect(said([{ id: 'global', comes: ['a', 'b'], goes: [] }, { id: 'shop', comes: [], goes: ['a', 'b'] }, { id: 'cart', comes: [], goes: ['a', 'b'] }])).toEqual([['comes', 'Comes: 2 skills', 'globally', 'a, b'], ['goes', 'Own copies go, the global ones serve instead: 2 skills', 'shop, cart', 'a, b']]);
  expect(said([{ id: 'shop', comes: [], goes: ['a', 'b', 'c', 'd', 'e'] }])).toEqual([['goes', 'Goes: 5 skills', 'shop', 'a, b, c and 2 more']]);
  expect(said([])).toEqual([]);
});

test('numbers and the Git of the library', () => {
  const s = state([all], { skills: [skill('a', { usage: { count: 2, state: 'used' } }), skill('b', { usage: { count: 7, state: 'used' } }), skill('c', { usage: { count: 0, state: 'unused' } }), skill('d')] });
  expect([favourites(s).map(x => x.id), unused(s).map(x => x.id)]).toEqual([['b', 'a'], ['c']]);
  expect([share({ chars: 30, limit: 60 }), share({ chars: 30, limit: null })]).toEqual([50, null]);
  const git = more => gitText({ own: true, dirty: [], asks: [], ahead: 0, behind: 0, ...more });
  expect([git({ asks: [{}] }), git({ asks: [{}], dirty: ['x'] }), git({ asks: [{}], behind: 1 })].map(x => [x.text, x.act])).toEqual([['wait for your word: 1', 'look'], ['wait for your word: 1 · unsaved: 1', 'save'], ['wait for your word: 1 · ↓1', 'pull']]);
  expect([git({}), git({ dirty: ['x'], behind: 2 }), git({ behind: 1 }), git({ own: false, project: 'hub' }), gitText(null)].map(x => [x.text, x.act])).toEqual([['saved', null], ['unsaved: 1 · ↓2', 'save'], ['↓1', 'pull'], ['inside hub', null], ['not in Git', null]]);
});

const far = (more = {}) => ({ to: 'me/code', page: 'https://github.com/me/code', sent: true, broken: false, behind: false, added: [], changed: [], removed: [], files: false, about: false, ...more });
test('a public pack is told from a private one, and what its repository lacks is named', () => {
  const pack = (id, publish, from = null) => ({ id, when: '', skills: [], from, page: null, publish });
  const s = state([all], { packs: [pack('own', null), pack('fresh', far()), pack('code', far({ behind: true, changed: ['tdd'] })), pack('first', far({ sent: false, behind: true, added: ['notes'] })), pack('theirs', null, 'someone/pack')] });
  expect(s.packs.map(p => publicOf(p)?.word ?? null)).toEqual([null, 'published', 'behind', 'not sent', 'by someone/pack']);
  expect(s.packs.map(p => Boolean(publicOf(p)?.waits))).toEqual([false, false, true, true, false]);
  expect(late(s).map(p => p.id)).toEqual(['code', 'first']);
});

test('what came of a sending, and of a saving with packs: one that was stopped is named and leads to its plan', () => {
  const x = (pack, result, more = {}) => ({ pack, result, page: '', job: null, held: ['stopped', 'failed'].includes(result), ...more });
  expect(sentText(x('code', 'sent'))).toEqual({ text: 'code is sent' });
  expect(sentText(x('code', 'same')).bad).toBe(undefined);
  expect(sentText(x('code', 'failed', { error: 'no network' }))).toEqual({ bad: true, text: 'no network' });
  const job = { stops: [{ text: 'tdd needs lint' }], findings: [{ accepted: false }, { accepted: false }, { accepted: true }] };
  expect(sentText(x('code', 'stopped', { job }))).toEqual({ bad: true, text: 'code is not sent: tdd needs lint; places to look at: 2', page: 'packs/code/publish' });

  expect(savedText({ packs: [], asks: [{ file: 'skills/wiki/.env' }] })).toEqual({ bad: true, text: 'Saved, but these files may hold keys and wait for your word: skills/wiki/.env', page: 'settings' });
  expect(savedText({ packs: [] })).toEqual({ text: 'The library is saved' });
  expect(savedText({ packs: [x('base', 'sent'), x('same', 'same')], unrecorded: null })).toEqual({ text: 'Saved. Sent: base' });
  expect(savedText({ packs: [x('base', 'sent'), x('code', 'stopped', { job }), x('late', 'failed')] })).toEqual({ bad: true, text: 'Saved. Not sent: code, late. Sent: base', page: 'packs/code/publish' });
  expect(savedText({ packs: [x('base', 'sent')], unrecorded: 'The library is saved, but…' })).toEqual({ bad: true, text: 'The library is saved, but…' });
});

test('news of a pack is seen when only its composition has changed', () => {
  const pack = (more = {}) => ({ name: 'crew', flaw: null, when: null, added: [], gone: [], needs: [], ...more });
  const u = (id, skills, p) => ({ id, skills, ...(p && { pack: p }) });
  const list = [u('a/a', []), u('b/b', [], pack({ added: [{ name: 'motion' }, { name: 'handoff' }], gone: [{ name: 'icons' }] })), u('c/c', [{ name: 'tdd' }, { name: 'icons', gone: true, left: true }], pack({ gone: [{ name: 'icons' }] })), u('e/e', [{ name: 'icons@e', patch: [], left: true }], pack({ gone: [{ name: 'icons' }] })), u('d/d', [], pack({ when: 'later' }))];
  expect(news(state([all], { updates: list })).map(x => x.id)).toEqual(['b/b', 'c/c', 'e/e', 'd/d']);
  expect(list.slice(1).map(newsText)).toEqual(['new: motion, handoff · gone: icons', 'changed: 1 skill · gone: icons', 'changed: 1 skill · gone: icons', 'the pack is put together anew']);
});

test('the scheme of a pack: the picked route, the look of the window, a mistake', () => {
  const pictures = ['', 'full'].flatMap(route => ['light', 'dark'].map(look => ({ route, look, path: `cache/${route}-${look}.svg`, height: 720 })));
  const flow = { order: true, problems: [], routes: [{ id: 'full', name: 'Full' }], pictures, width: 360 };
  expect(schemeOf(flow, 'full', '#222327ff', 440)).toEqual({ route: 'full', problems: [], unseen: null, routes: [['', 'All routes'], ['full', 'Full']], picture: { path: 'cache/full-dark.svg', w: 440, h: 880 }, order: true });
  // A route that has gone from the description is not held.
  expect(schemeOf(flow, 'small', '#ffffff', 360).picture).toEqual({ path: 'cache/-light.svg', w: 360, h: 720 });
  expect(schemeOf({ ...flow, problems: ['flow.json:3: …'], routes: [], pictures: [] }, '', '#ffffff', 440).picture).toBe(null);
});
