// What the library tells, made ready for the tab: which place is the thread's, its skills by groups, what waits and what a person can answer.
// Nothing is drawn here; tests/shelf.test.mjs runs it.
import { count, L } from './words.js';

export const GLOBAL = 'global';
const full = (p, home) => (p?.startsWith('~/') ? home + p.slice(1) : p);
export const globalOf = s => s?.targets.find(t => t.id === GLOBAL) ?? null;
// The nearest place around a folder; null when the library does not know the project.
export const placeOf = (s, folder, home) =>
  (s?.targets ?? [])
    .filter(t => t.id !== GLOBAL && t.path)
    .map(t => ({ t, at: full(t.path, home) }))
    .filter(({ at }) => folder === at || folder?.startsWith(`${at}/`))
    .sort((a, b) => b.at.length - a.at.length)[0]?.t ?? null;
export const titleOf = place => (place.id === GLOBAL ? L('Global', 'Глобальные') : place.title);
export const skillOf = (s, id) => s?.skills.find(x => x.id === id) ?? null;
export const folderIn = (s, id, home) => `${full(s.library.path, home)}/skills/${id}`;

// --- What is up in a place

export const waiting = place => place.rows.filter(r => r.todo);
// These pass by themselves: with the next sync, or with a commit in the project.
const CALM = ['twin-early', 'draft'];
export const stuck = place => place.rows.filter(r => !r.todo && (r.stop || (r.warn && !CALM.includes(r.code))));
export const loose = place => waiting(place).length + stuck(place).length;

const PAST = ['stranger', 'stranger-differs', 'aside', 'dead-link'];
const CHANGED = ['edited', 'clash', 'foreign', 'dropped-edited'];
// Whether there are two texts to compare.
export const differs = row => CHANGED.includes(row.code) || ['client-differs', 'twin-differs', 'stranger-differs'].includes(row.code);

// The answers to one row, the best first. sure: a text gives way, so it is asked twice. The same choices as in panel/src/decide.tsx.
export function answers(place, r) {
  const at = { target: place.id, name: r.name };
  const isAll = place.id === GLOBAL;
  const out = [];
  const add = (label, action, data, { main = false, sure = false } = {}) => out.push({ id: `${action}-${data.keep ?? data.item ?? ''}-${data.from ?? data.on ?? ''}`, label, action, data, main, sure });
  const settle = (keep, label, more = {}) => add(label, 'settle', { ...at, keep, ...(more.from && { from: more.from }) }, more);
  const toggle = (item, on, label) => add(label, 'toggle', { target: place.id, item, on });
  const library = () => settle('library', L('The library’s text', 'Текст библиотеки'), { sure: true });
  const takeFrom = from => L(`Take from ${from}`, `Взять из ${from}`);
  const leaves = L('Remove from here', 'Убрать отсюда');

  if (r.found && PAST.includes(r.code)) {
    if (r.code === 'dead-link') {
      add(L('Remove the link', 'Убрать ссылку'), 'away', at);
      return out;
    }
    for (const from of r.texts?.length > 1 ? r.texts : [null]) {
      const label = from ? takeFrom(from) : r.other ? L('This text for all', 'Этот текст для всех') : L('Into the library', 'В библиотеку');
      if (r.other) settle('all', label, { from, main: !from });
      else add(label, 'adopt', from ? { ...at, from } : at, { main: !from });
    }
    if (r.other) library();
    if (isAll) add(L('Leave it', 'Оставить'), 'keep', { names: [r.name] });
    add(L('Remove', 'Убрать'), 'away', at, { sure: true });
    return out;
  }
  for (const x of r.rivals?.filter(x => x.above || !r.rivals.some(y => y.above)) ?? []) settle(x.ref, x.above ? L('Keep the global one', 'Оставить глобальный') : L(`Keep ${x.ref}`, `Оставить ${x.ref}`));
  if (CHANGED.includes(r.code)) {
    settle('all', L('For all', 'Для всех'), { main: true });
    if (!isAll) settle('here', L('Only here', 'Только здесь'));
    if (r.code === 'dropped-edited') settle('library', L('Remove', 'Убрать'), { sure: true });
    else library();
  }
  if (r.code === 'client-differs') {
    for (const from of r.texts ?? [])
      if (r.ref) settle('all', takeFrom(from), { from });
      else add(takeFrom(from), 'adopt', { ...at, from });
    if (r.ref) library();
  }
  if (r.code === 'doubled') settle('library', L('Remove the copy', 'Убрать копию'), { sure: true });
  if (r.code === 'twin-differs') settle('library', leaves, { sure: true });
  if (r.code === 'unlisted') {
    toggle(r.name, true, L('Keep here', 'Оставить здесь'));
    settle('library', leaves, { sure: true });
  }
  if (r.code === 'gone') {
    toggle(r.ref, false, L('Not needed here', 'Здесь не нужен'));
    settle('library', L('Bring back', 'Вернуть'));
  }
  if (r.code === 'missing') toggle(r.ref, false, L('Take off the list', 'Убрать из списка'));
  if (r.code === 'needed') {
    toggle(`-${r.name}`, false, L(`Bring back ${r.name}`, `Вернуть ${r.name}`));
    if (r.by) toggle(r.by, false, L(`Remove ${r.by}`, `Убрать ${r.by}`));
  }
  if (r.code === 'idle-minus') toggle(`-${r.name}`, false, L('Clear', 'Очистить'));
  return out;
}

// --- What stands where

// up: what is going on with a skill, in the program's words.
function lineOf(s, r, lying) {
  const x = skillOf(s, r.id);
  const own = x ? null : lying.find(d => d.name === r.name);
  return {
    key: r.name,
    name: r.ref ?? r.name,
    call: r.name,
    id: x?.id ?? null,
    caption: x ? x.caption || x.description : r.owners?.map(o => o.label).join(', ') || own?.description || '',
    byName: Boolean((x ?? own)?.byName),
    path: r.path ?? own?.path ?? null,
    up: r.todo || r.code === 'draft' ? r.state : null,
  };
}
// Skills as they lie in a folder of a project the library does not know.
export const found = (lying, id, title) =>
  lying.length ? [{ id, title, lines: lying.map(x => ({ key: x.name, name: x.name, call: x.name, id: null, caption: x.description, byName: x.byName, path: x.path, up: null })) }] : [];

// Rows that only ask something stand among the questions.
const ASIDE = ['needed', 'idle-minus', 'part-absent'];
// The skills of a place by where they come from. lying: the folder itself, for what a skill past the library says of itself.
export function groups(s, place, lying = []) {
  const all = globalOf(s);
  const nested = place.id !== GLOBAL && !place.flat;
  const asked = new Set(stuck(place));
  const used = new Set();
  const out = [];
  const add = (id, title, test) => {
    const rows = place.rows.filter(r => !asked.has(r) && !ASIDE.includes(r.code) && !used.has(r.name) && test(r));
    rows.forEach(r => used.add(r.name));
    if (rows.length) out.push({ id, title, lines: rows.map(r => lineOf(s, r, lying)) });
  };
  const wanted = r => place.want.find(w => w.ref === r.ref);
  add('leave', L('Will leave', 'Уйдут'), r => r.todo === 'remove');
  for (const p of s.packs) add(`pack-${p.id}`, p.id, r => wanted(r)?.packs[0] === p.id);
  add('own', L('One by one', 'Отдельно'), r => Boolean(wanted(r)));
  add('inside', L('From the projects inside', 'Из проектов внутри'), r => Boolean(r.owners?.length));
  add('above', L('Global already', 'Уже стоят глобально'), r => nested && all.want.some(w => w.ref === r.id));
  add('here', place.id === GLOBAL ? L('Not in the library', 'Не из библиотеки') : L('Only here', 'Только здесь'), () => true);
  return out;
}
export const many = place => place.rows.filter(r => r.todo !== 'remove' && !ASIDE.includes(r.code)).length;

// Packs as switches of a place. above: it stands globally, so there is nothing to switch here.
export const packs = (s, place) =>
  s.packs.map(p => {
    const own = place.packs.includes(p.id);
    const above = !own && place.id !== GLOBAL && !place.flat && Boolean(globalOf(s)?.packs.includes(p.id));
    return { id: p.id, when: p.when, n: p.skills.length, on: own || above, above };
  });
// How a skill has come to a place: by the list itself, by a pack, or because another skill needs it.
export function comes(place, id) {
  const w = place?.want.find(x => x.ref === id);
  if (!w) return null;
  if (w.packs.length) return { by: 'pack', of: w.packs[0] };
  return w.by ? { by: 'need', of: w.by } : { by: 'list', of: null };
}
export const standsIn = (s, place, id) => (comes(place, id) ? 'here' : comes(globalOf(s), id) && !place?.flat ? 'global' : null);

// --- The whole library

// Every word has to be there somewhere; a skill with the words in its name comes first.
export function search(lines, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return lines;
  const named = x => words.every(w => x.name.toLowerCase().includes(w));
  const hit = lines.filter(x => {
    const all = `${x.name} ${x.caption} ${x.more ?? ''}`.toLowerCase();
    return words.every(w => all.includes(w));
  });
  return [...hit.filter(named), ...hit.filter(x => !named(x))];
}
export const searched = (list, text) => (text ? list.map(g => ({ ...g, lines: search(g.lines, text) })).filter(g => g.lines.length) : list);
// By who wrote them, the person's own first.
export function catalogue(s) {
  const by = new Map();
  for (const x of s.skills) {
    const author = x.author ?? '';
    if (!by.has(author)) by.set(author, []);
    by.get(author).push({ key: x.id, name: x.id, call: x.name, id: x.id, caption: x.caption || x.description, more: x.description, byName: x.byName, path: null, up: null });
  }
  return [...by].sort(([a], [b]) => Number(Boolean(a)) - Number(Boolean(b)) || a.localeCompare(b)).map(([author, lines]) => ({ id: `by-${author}`, title: author || L('My own', 'Свои'), lines }));
}
// What authors have changed and the person has not taken yet.
export const news = s => s.updates.filter(u => u.skills.length);

export const useOf = (s, x) =>
  x.usage?.count
    ? L(`used ${count(x.usage.count, ['time', 'times'], ['', '', ''])} in ${s.days} days`, `${count(x.usage.count, ['', ''], ['вызов', 'вызова', 'вызовов'])} за ${s.days} дней`)
    : x.usage?.state === 'unused' ? L('never used', 'ни разу не использован') : '';

// --- Words for the agent

export const call = (name, agent) => `${agent === 'codex' ? '$' : '/'}${name} `;
export const askMerge = c =>
  L(
    `Finish merging the skill ${c.key}: in ${c.path} (${c.files.join(', ')}) both texts stand between the marks <<<<<<< and >>>>>>>. Keep the sense of both, remove the marks, show me the result, then run: skl resolve ${c.key} --apply`,
    `Закончи слияние скилла ${c.key}: в ${c.path} (${c.files.join(', ')}) оба текста стоят между метками <<<<<<< и >>>>>>>. Сохрани смысл обоих, убери метки, покажи мне результат, потом запусти: skl resolve ${c.key} --apply`,
  );
