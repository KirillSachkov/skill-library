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
const CHANGED = ['edited', 'clash', 'foreign', 'dropped-edited', 'only-here'];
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
    if (r.code === 'dropped-edited' || (r.code === 'only-here' && !r.ref)) settle('library', L('Remove', 'Убрать'), { sure: true });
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
// What authors have changed and the person has not taken yet.
export const news = s => s.updates.filter(u => u.skills.length || u.pack);
export function newsText({ skills, pack }) {
  // A skill may leave the pack of the author and still change in his repository.
  const changed = skills.filter(x => !(x.gone && x.left)).length;
  const list = x => x.map(y => y.name).join(', ');
  return [
    changed && L(`changed: ${count(changed, ['skill', 'skills'], ['', '', ''])}`, `изменилось: ${count(changed, ['', ''], ['скилл', 'скилла', 'скиллов'])}`),
    pack?.added.length && L(`new: ${list(pack.added)}`, `новые: ${list(pack.added)}`),
    pack?.gone.length && L(`gone: ${list(pack.gone)}`, `ушли: ${list(pack.gone)}`),
  ].filter(Boolean).join(' · ') || L('the pack is put together anew', 'пак собран иначе');
}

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

// --- The whole picture

// scope: "all" – every place, "here" – the project on show, "global".
export const placesIn = (s, scope, here) => (scope === 'all' ? s.targets : scope === 'global' ? [globalOf(s)] : here ? [here] : []).filter(Boolean);
// What only a person can answer: a skill that differs, or two texts to finish.
export const asked = (s, places) => [
  ...places.flatMap(at => stuck(at).map(row => ({ key: `${at.id}/${row.name}`, at, row }))),
  ...s.clashes.filter(c => places.some(p => p.id === (c.place ?? GLOBAL))).map(c => ({ key: `merge/${c.key}`, clash: c })),
];
// What a sync will do, a skill a line however many places it goes to.
export function pending(places) {
  const by = new Map();
  for (const at of places)
    for (const r of waiting(at)) {
      const key = `${r.name}/${r.todo}`;
      const x = by.get(key) ?? by.set(key, { key, id: r.id, name: r.ref ?? r.name, call: r.name, path: r.path, state: r.state, places: [], rows: [] }).get(key);
      x.places.push(titleOf(at));
      x.rows.push({ target: at.id, name: r.name, fp: r.fp });
    }
  return [...by.values()];
}
export const rowsOf = list => list.flatMap(x => x.rows);
const line = (x, by) => ({ key: x.id, name: x.id, call: x.name, id: x.id, caption: x.caption || x.description, more: x.description, byName: x.byName, path: null, up: null, by });
// The skills that stand in the scope and those that could: { in, out }, each line with the group it folds into.
export function standing(s, scope, here, lying = []) {
  const author = x => ({ id: `by-${x.author ?? ''}`, title: x.author || L('My own', 'Свои') });
  if (scope === 'all') {
    const used = new Set(s.targets.flatMap(t => t.want.map(w => w.ref)));
    const [stands, rest] = [[], []];
    for (const x of s.skills) (used.has(x.id) ? stands : rest).push(line(x, author(x)));
    return { in: stands, out: rest };
  }
  const place = scope === 'global' ? globalOf(s) : here;
  if (!place) return { in: found(lying, 'here', L('Only here', 'Только здесь')).flatMap(g => g.lines.map(x => ({ ...x, by: { id: g.id, title: g.title } }))), out: [] };
  const lines = groups(s, place, lying).filter(g => g.id !== 'leave').flatMap(g => g.lines.map(x => ({ ...x, by: { id: g.id, title: g.id.startsWith('pack-') ? L(`Pack ${g.title}`, `Пак ${g.title}`) : g.title } })));
  const have = new Set([...lines.map(x => x.id), ...stuck(place).map(r => r.id)]);
  const wait = new Set(waiting(place).map(r => r.name));
  return { in: lines.filter(x => !wait.has(x.call)), out: s.skills.filter(x => !have.has(x.id) && standsIn(s, place, x.id) !== 'here').map(x => ({ ...line(x, author(x)), above: standsIn(s, place, x.id) === 'global' })) };
}
export const unused = s => s.skills.filter(x => x.usage?.state === 'unused');
export const favourites = (s, n = 5) => s.skills.filter(x => x.usage?.count).sort((a, b) => b.usage.count - a.usage.count).slice(0, n);
// Lines under the names they share, in the order the names came.
export function folded(lines) {
  const by = new Map();
  for (const x of lines) (by.get(x.by.id) ?? by.set(x.by.id, { ...x.by, lines: [] }).get(x.by.id)).lines.push(x);
  return [...by.values()].sort((a, b) => Number(b.id === 'by-') - Number(a.id === 'by-'));
}
// Where a pack stands.
export const packStands = (s, id) => s.targets.filter(t => t.packs.includes(id));
// How much of an agent's list of skills the descriptions take, in percent.
export const share = u => (u.limit ? Math.round((u.chars / u.limit) * 100) : null);

// --- What a switch leads to, in words

const names = list => (list.length > 3 ? `${list.slice(0, 3).join(', ')} ${L(`and ${list.length - 3} more`, `и ещё ${list.length - 3}`)}` : list.join(', '));
// "to shop", "from every project".
export const into = at => (at.id === GLOBAL ? L('every project', 'все проекты') : at.title);
export const outOf = at => (at.id === GLOBAL ? L('every project', 'всех проектов') : at.title);
export function consequences(s, places) {
  const wide = places.some(p => p.id === GLOBAL && p.comes.length);
  const title = id => (id === GLOBAL ? L('globally', 'глобально') : s.targets.find(t => t.id === id)?.title ?? id);
  const skills = n => L(count(n, ['skill', 'skills'], ['', '', '']), count(n, ['', ''], ['скилл', 'скилла', 'скиллов']));
  const out = [];
  for (const kind of ['comes', 'goes']) {
    // Places where the same happens share a line.
    const by = new Map();
    for (const p of places) if (p[kind].length) (by.get(p[kind].join()) ?? by.set(p[kind].join(), { list: p[kind], at: [] }).get(p[kind].join())).at.push(title(p.id));
    for (const { list, at } of by.values())
      out.push({ kind, title: kind === 'comes' ? L(`Comes: ${skills(list.length)}`, `Встанет: ${skills(list.length)}`) : wide ? L(`Own copies go, the global ones serve instead: ${skills(list.length)}`, `Уйдут свои копии, вместо них глобальные: ${skills(list.length)}`) : L(`Goes: ${skills(list.length)}`, `Уйдёт: ${skills(list.length)}`), where: names(at), what: names(list) });
  }
  return out;
}

// --- A pack for everybody

// The mark of a pack; null: it stands only in this library.
export const publicOf = ({ publish: far, from }) =>
  far ? { word: !far.sent ? L('not sent', 'не отправлен') : far.behind ? L('behind', 'отстаёт') : L('published', 'опубликован'), waits: far.behind } : from ? { word: L(`by ${from}`, `от ${from}`), waits: false } : null;
export const late = s => s.packs.filter(p => p.publish?.behind);
// Herdr names the colours of a theme and does not tell whether it is a dark one.
const isDark = color => [0.3, 0.59, 0.11].reduce((sum, part, i) => sum + part * parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16), 0) < 128;
// The scheme of a pack for the window: the answer to `flow`, the route that is picked, the colour behind the picture, how wide it stands.
export function schemeOf({ order, problems, unseen = null, routes, pictures, width }, chosen, back, room) {
  const route = routes.some(r => r.id === chosen) ? chosen : '';
  const picture = pictures.find(p => p.route === route && p.look === (isDark(back) ? 'dark' : 'light'));
  return {
    route, problems, unseen,
    routes: routes.length ? [['', L('All routes', 'Все маршруты')], ...routes.map(r => [r.id, r.name])] : [],
    picture: picture ? { path: picture.path, w: room, h: Math.round((picture.height / width) * room) } : null,
    order,
  };
}
export const planPage = id => `packs/${id}/publish`;

// What came of an action, for the line under the list. page: where the panel opens to finish it.
export function sentText({ pack, result, job, error }) {
  if (result === 'sent') return { text: L(`${pack} is sent`, `${pack} отправлен`) };
  if (result === 'same') return { text: L(`The repository of ${pack} already holds this`, `В репозитории ${pack} уже лежит то же самое`) };
  if (result === 'failed') return { bad: true, text: error };
  const look = job.findings.filter(f => !f.accepted).length;
  const why = [...job.stops.map(x => x.text), ...(look ? [L(`places to look at: ${look}`, `мест посмотреть: ${look}`)] : [])].join('; ');
  return { bad: true, text: L(`${pack} is not sent: ${why}`, `${pack} не отправлен: ${why}`), page: planPage(pack) };
}
export function savedText({ packs: list = [], unrecorded, asks = [] }) {
  // Files with keys wait for a word, and the word is given in the panel.
  if (asks.length) return { bad: true, text: L(`Saved, but these files may hold keys and wait for your word: ${asks.map(a => a.file).join(', ')}`, `Сохранено, но в этих файлах могут быть ключи, они ждут твоего слова: ${asks.map(a => a.file).join(', ')}`), page: 'settings' };
  const which = test => list.filter(test).map(x => x.pack);
  const [sent, stays] = [which(x => x.result === 'sent'), which(x => x.held)];
  if (unrecorded && !stays.length) return { bad: true, text: unrecorded };
  if (!sent.length && !stays.length) return { text: L('The library is saved', 'Библиотека сохранена') };
  // The line is narrow, so what did not go comes first.
  const text = [L('Saved', 'Сохранено'), stays.length && L(`Not sent: ${stays.join(', ')}`, `Не ушли: ${stays.join(', ')}`), sent.length && L(`Sent: ${sent.join(', ')}`, `Ушли: ${sent.join(', ')}`), unrecorded].filter(Boolean).join('. ');
  return stays.length ? { bad: true, text, page: planPage(stays[0]) } : { text };
}

// --- The library's own Git

export function gitText(git) {
  if (!git) return { text: L('not in Git', 'не в Git'), act: null };
  if (!git.own) return { text: L(`inside ${git.project}`, `внутри ${git.project}`), act: null };
  const asks = git.asks?.length ?? 0;
  const parts = [asks && L(`wait for your word: ${asks}`, `ждут твоего слова: ${asks}`), git.dirty.length && L(`unsaved: ${git.dirty.length}`, `не сохранено: ${git.dirty.length}`), git.ahead && `↑${git.ahead}`, git.behind && `↓${git.behind}`].filter(Boolean);
  // With unsaved changes nothing can be fetched, so saving goes first.
  return { text: parts.join(' · ') || L('saved', 'сохранена'), act: git.dirty.length || git.ahead ? 'save' : git.behind ? 'pull' : asks ? 'look' : null, waits: parts.length > 0 };
}
