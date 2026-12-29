// Shows a plan and carries it out. Every command that changes folders ends here.
import * as act from './actions.mjs';
import { decide, exclusive, record } from './journal.mjs';
import { lock, saveLock } from './config.mjs';
import { count, L } from './lang.mjs';
import { targets } from './packs.mjs';
import { carryOut, gitNote, label, markAll, plan, prepare, unmarked } from './plan.mjs';
import { advise, table } from './print.mjs';
import { current, isText, keepHere, keys, remember, sourceDir } from './store.mjs';
import { msg, states } from './texts.mjs';

export const changesText = n => count(n, ['change', 'changes'], ['изменение', 'изменения', 'изменений']);

// Which skill each target gets, to see what a decision moves.
export function wants() {
  const seen = {};
  for (const t of targets()) {
    const all = [...t.above.values(), ...t.want.values(), ...[...t.rivals.values()].flat()];
    seen[t.id] = Object.fromEntries(all.map(s => [s.name, `${t.want.has(s.ref)} ${t.above.has(s.name)} ${s.ref}`]));
  }
  return seen;
}
export function movedSince(before) {
  const after = wants();
  const moved = {};
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const [a, b] = [before[id] ?? {}, after[id] ?? {}];
    moved[id] = new Set([...Object.keys(a), ...Object.keys(b)].filter(name => a[name] !== b[name]));
  }
  return (target, name) => moved[target.id]?.has(name) ?? false;
}

// First the library takes what the projects changed, then the folders are brought to the library.
// The first part is staged even for a plan, so the plan already shows where the new text will go.
function takeAll(only, { concerns, at, apply, by }) {
  const rows = at ? [] : plan(only, { concerns }).flatMap(p => p.todo.filter(r => r.todo === 'take').map(r => ({ target: p.target, row: r })));
  if (!rows.length) return rows;
  const what = L('Taken into the library', 'Взято в библиотеку');
  const detail = rows.map(({ target, row }) => `${row.name} (${label(target)})`).join(', ');
  const { result } = decide({ by, what, detail, write: Boolean(apply) }, () => rows.map(({ target, row }) => act.take(target, row)));
  if (apply) result.forEach(mark => mark());
  return rows;
}

// A skill may be edited right in the library folder. The text that goes to the projects is kept: later edits are compared with it.
function keepTexts() {
  const late = keys().filter(key => lock.versions[key]?.[0] !== current(key));
  // Two computers with one text, less a file that stays on one of them, do not put their own first in turn.
  const same = late.filter(key => isText(current(key), lock.versions[key]?.[0]));
  same.forEach(key => keepHere(current(key), sourceDir(key)));
  const fresh = late.filter(key => !same.includes(key));
  fresh.forEach(key => remember(key, current(key), sourceDir(key)));
  if (fresh.length) saveLock();
}

// Returns { data, say, code }: data for --json, say() prints the same for a person.
export function sync(only, { apply, follow, empty, concerns, at, by = 'skl', quiet = false } = {}) {
  const work = () => {
    const taken = takeAll(only, { concerns, at, apply, by });
    const places = plan(only, { concerns, at });
    const marked = places.map(p => [p.target, unmarked(p).length]).filter(([, n]) => n);
    const shown = places.filter(p => p.todo.length || p.stop.length || p.warn.length);
    // All sources must be at hand before the first write: prepare() stops the program otherwise.
    const flawed = new Map(shown.map(p => [p, prepare(p.todo)]));
    const notes = new Map(shown.map(p => [p, p.todo.length ? gitNote(p.target) : null]));
    const done = [];
    if (apply) keepTexts();
    if (apply)
      for (const [i, seen] of places.entries()) {
        // What was installed above changes the rows below: a copy goes once the upper one stands.
        const p = done.length ? plan(seen.target.id, { concerns, at })[0] : seen;
        places[i] = p;
        if (shown.includes(seen)) shown[shown.indexOf(seen)] = p;
        else if (p.todo.length) shown.push(p);
        if (p !== seen) {
          flawed.set(p, flawed.get(seen) ?? []);
          notes.set(p, notes.get(seen) ?? null);
        }
        markAll(p);
        for (const row of p.todo.filter(r => r.todo !== 'take')) {
          carryOut(p.target, row);
          done.push([p.target.id, row.name]);
        }
      }
    if (done.length && !quiet)
      record({
        by,
        what: L('Sync', 'Синхронизация'),
        detail: `${changesText(done.length)}: ${[...new Set(done.map(([id]) => label({ id })))].join(', ')}`,
        undo: false,
      });
    return { taken, places, marked, shown, flawed, notes, done };
  };
  const { taken, places, marked, shown, flawed, notes } = apply ? exclusive(work) : work();
  // A place where the taken text already stands is not a change of its own: its row is shown once.
  for (const p of shown) p.todo = p.todo.filter(r => r.todo !== 'take');
  const planned = taken.length + shown.reduce((n, p) => n + p.todo.length, 0);
  const stopped = shown.reduce((n, p) => n + p.stop.length, 0);
  const row = r => ({ name: r.name, action: r.todo, code: r.code, state: r.state, ...(r.advice && { advice: r.advice }) });
  return {
    code: stopped ? 1 : 0,
    data: {
      applied: Boolean(apply),
      changes: planned,
      decisions: stopped,
      taken: taken.map(({ target, row: r }) => ({ target: target.id, name: r.name, key: r.take.key, state: r.state })),
      marked: Object.fromEntries(marked.map(([t, n]) => [t.id, n])),
      absent: places.filter(p => !p.exists).map(p => p.target.id),
      targets: shown.map(p => ({ id: p.target.id, path: p.target.root, todo: p.todo.map(row), stop: p.stop.map(row), warn: p.warn.map(row) })),
    },
    say() {
      const verbs = { install: msg.install(), remove: msg.remove() };
      for (const p of places) if (!p.exists && only) console.log(`\n${label(p.target)}: ${msg.projectSkipped()}`);
      if (taken.length) {
        console.log(`\n${L('Into the library', 'В библиотеку')}`);
        table(taken.map(({ target, row: r }) => [r.take.key, L(`from ${label(target)}`, `из ${label(target)}`), r.state]));
      }
      for (const p of shown) {
        if (!p.todo.length && !p.stop.length && !p.warn.length) continue;
        console.log(`\n${label(p.target)}`);
        table([
          ...p.todo.map(r => [verbs[r.todo], r.name, r.state]),
          ...p.stop.map(r => [msg.leaveAlone(), r.name, r.state]),
          ...p.warn.map(r => [msg.attention(), r.name, r.state]),
          ...flawed.get(p).map(r => [msg.attention(), r.name, states.flawed(r.what)]),
        ]);
        advise([...p.stop, ...p.warn, ...flawed.get(p)]);
        if (notes.get(p)) console.log(`  ${msg.gitBefore()}: ${notes.get(p)}`);
      }
      if (marked.length && !quiet) console.log(`\n${L('The versions of the skills are written down in', 'Версии скиллов записываются в')}: ${marked.map(([t]) => label(t)).join(', ')} (.agents/skills.lock.json)`);
      if (!planned) console.log(`\n${empty ?? (marked.length ? (apply ? L('Written down.', 'Записано.') : msg.thisIsPlan()) : msg.nothingToChange())}`);
      else console.log(`\n${apply ? msg.done(planned) : follow ? msg.foldersWait() : msg.thisIsPlan()}`);
      if (stopped) console.log(msg.needDecision(stopped));
    },
  };
}

export const titleOf = id => (id === 'global' ? msg.global() : id);
