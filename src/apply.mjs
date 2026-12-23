// Shows a plan and carries it out. Every command that changes folders ends here.
import { config } from './config.mjs';
import { exclusive, record } from './journal.mjs';
import { count, L } from './lang.mjs';
import { targets } from './packs.mjs';
import { adopt, carryOut, gitNote, label, plan, prepare } from './plan.mjs';
import { advise, table } from './print.mjs';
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

// Returns { data, say, code }: data for --json, say() prints the same for a person.
export function sync(only, { apply, follow, empty, concerns, at, by = 'skl', quiet = false } = {}) {
  const work = () => {
    const places = plan(only, { concerns, at });
    const shown = places.filter(p => p.todo.length || p.stop.length || p.warn.length);
    // All sources must be at hand before the first write: prepare() stops the program otherwise.
    const flawed = new Map(shown.map(p => [p, prepare(p.todo)]));
    const notes = new Map(shown.map(p => [p, p.todo.length ? gitNote(p.target) : null]));
    const done = [];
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
        adopt(p);
        for (const row of p.todo) {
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
    return { places, shown, flawed, notes, done };
  };
  const { places, shown, flawed, notes } = apply ? exclusive(work) : work();
  const planned = shown.reduce((n, p) => n + p.todo.length, 0);
  const stopped = shown.reduce((n, p) => n + p.stop.length, 0);
  const row = r => ({ name: r.name, action: r.todo, code: r.code, state: r.state, ...(r.advice && { advice: r.advice }) });
  return {
    code: stopped ? 1 : 0,
    data: {
      applied: Boolean(apply),
      changes: planned,
      decisions: stopped,
      absent: places.filter(p => !p.exists).map(p => p.target.id),
      targets: shown.map(p => ({ id: p.target.id, path: p.target.root, todo: p.todo.map(row), stop: p.stop.map(row), warn: p.warn.map(row) })),
    },
    say() {
      const verbs = { install: msg.install(), remove: msg.remove() };
      for (const p of places) if (!p.exists && p.target.manage && only) console.log(`\n${label(p.target)}: ${msg.projectSkipped()}`);
      for (const p of shown) {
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
      if (!planned) console.log(`\n${empty ?? msg.nothingToChange()}`);
      else console.log(`\n${apply ? msg.done(planned) : follow ? msg.foldersWait() : msg.thisIsPlan()}`);
      if (stopped) console.log(msg.needDecision(stopped));
    },
  };
}

export const titleOf = id => (id === 'global' ? msg.global() : (config.projects[id]?.title ?? id));
