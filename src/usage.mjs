// How often each skill was loaded where it stands: by the agent itself or by the person who named it.
// "Not used" is said only when an agent that sees the skill has logs, all of them were read and nothing in them is in doubt;
// otherwise there is no data.
import path from 'node:path';
import { AGENTS } from './config.mjs';
import { real, skillAt } from './files.mjs';
import { describe } from './report.mjs';
import { DAYS, keepsLogs, remembered, scan } from './session-logs.mjs';

export { DAYS, remembered, scan };

const key = p => (process.platform === 'win32' ? p.toLowerCase() : p);
// A folder as an agent names it, the same place without links in the way, and the original it leads to.
const namesOf = dir => {
  const parent = real(path.dirname(dir));
  return new Set([dir, parent && path.join(parent, path.basename(dir)), real(dir)].filter(Boolean).map(key));
};

// logs: the answer of scan() or remembered(). Returns loads of a row of the plan and a sum of several rows.
export function counter(logs) {
  const byFolder = new Map();
  const called = new Map();
  const names = dir => called.get(dir) ?? called.set(dir, namesOf(dir)).get(dir);
  // Loaded from a folder that is gone: it may be this skill before it moved, or the one of a deleted checkout.
  const lost = new Set();
  for (const load of logs.loads.filter(l => AGENTS.includes(l.agent))) {
    for (const name of names(load.dir)) byFolder.set(name, [...(byFolder.get(name) ?? []), load]);
    if (!real(load.dir)) lost.add(path.basename(load.dir));
  }

  const row = (target, r) => {
    const about = describe(r);
    if (!about.path || !skillAt(about.path)) return null;
    const places = [r.at, ...(r.links ?? []).map(l => l.at), ...(r.aside ?? []).map(a => a.at)].filter(p => p && real(p));
    const loads = new Set(places.flatMap(p => [...names(p)]).flatMap(name => byFolder.get(name) ?? []));
    // The agent of a flat folder lives elsewhere, its logs are not here.
    const seeing = target.flat ? [] : AGENTS.filter(id => about.seen[id] && keepsLogs(id));
    const known = seeing.some(id => logs.agents[id].sessions) && !seeing.some(id => logs.agents[id].unread) && !lost.has(r.name);
    return { loads, known };
  };
  // Loads of a skill in any folder; whether nobody used it is not known there.
  const at = dir => ({ loads: new Set([...names(dir)].flatMap(name => byFolder.get(name) ?? [])), known: false });
  return { row, at, sum };
}

// One skill may stand in several places: it is unused when it is unused in each of them.
export function sum(rows) {
  const loads = [...new Set(rows.flatMap(r => [...r.loads]))];
  const person = loads.filter(l => l.by === 'person').length;
  return {
    state: loads.length ? 'used' : rows.length && rows.every(r => r.known) ? 'unused' : 'unknown',
    count: loads.length,
    byAgent: loads.length - person,
    byPerson: person,
    last: loads.length ? Math.max(...loads.map(l => l.time)) : null,
  };
}

// Whose logs were read: sessions 0 – there are none, keeps false – the program does not know its logs.
export const sources = logs => AGENTS.map(id => ({ id, keeps: keepsLogs(id), sessions: logs.agents[id]?.sessions ?? 0, unread: logs.agents[id]?.unread ?? 0 }));
