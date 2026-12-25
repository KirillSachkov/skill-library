// What the tab in Herdr makes of the library's answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answers, call, catalogue, comes, differs, folderIn, found, groups, loose, many, news, packs, placeOf, search, searched, standsIn, stuck, useOf, waiting } from '../herdr/skill-library/shelf.js';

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

test('the library goes by authors, and the search looks for every word', () => {
  const s = state([all], { updates: [{ id: 'a/b', skills: [] }, { id: 'c/d', skills: [{ ref: 'tdd' }] }] }), l = catalogue(s);
  expect(l.map(g => [g.title, g.lines.length])).toEqual([['My own', 3], ['someone/skills', 1]]);
  expect(searched(l, 'use tdd').map(g => g.title)).toEqual(['someone/skills']);
  expect(searched(l, '')).toBe(l);
  expect(search([{ name: 'a', caption: 'about notes' }, { name: 'notes', caption: '' }], 'NOTES').map(x => x.name)).toEqual(['notes', 'a']);
  expect(news(s).map(u => u.id)).toEqual(['c/d']);
});

test("its use, and how it's called", () => {
  const s = state([all]);
  expect([useOf(s, skill('a', { usage: { state: 'used', count: 2 } })), useOf(s, skill('a', { usage: { state: 'unused', count: 0 } })), useOf(s, skill('a'))]).toEqual(['used 2 times in 30 days', 'never used', '']);
  expect([call('tdd', 'claude'), call('tdd', 'codex')]).toEqual(['/tdd ', '$tdd ']);
});
