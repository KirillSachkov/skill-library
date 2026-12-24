// Every skill in one list: where its copies lie, which of them have the same text, where it was called from, and what to decide.
// Changes nothing. The person decides: the code of the advice only names the question.
import path from 'node:path';
import { config, rootOf, short, USER } from './config.mjs';
import { hash, real, skillAt, stat } from './files.mjs';
import { folderName } from './folders.mjs';
import { label } from './plan.mjs';
import { details } from './skill-file.mjs';
import { current, has } from './store.mjs';
import { counter } from './usage.mjs';

export const ADVICE = ['dead-link', 'choose', 'compare', 'twin', 'aside', 'idle', 'move', 'global', 'ask', 'shared', 'loose', 'project'];
// Few enough projects to keep the skill there and not everywhere.
const FEW = 2;

// places: plan(). logs: the loads. more: [{ name, path, project }] found on the disk outside of connected projects.
export function census(places, logs, more = []) {
  const loads = counter(logs);
  const skills = new Map();
  const add = (name, copy) => skills.set(name, [...(skills.get(name) ?? []), copy]);
  let settled = 0;

  for (const { target, exists, rows } of places) {
    if (!exists || target.flat) continue;
    for (const row of rows) {
      // A pointer to a skill of another project is that project's skill.
      if (row.owners || !row.at) continue;
      const place = { place: target.id, title: label(target), kind: target.id === 'global' ? 'global' : 'project', connected: true, code: row.code, managed: Boolean(row.skill) && !row.stop };
      const seen = new Set();
      const at = [row.at, ...row.links.map(l => l.at), ...row.aside.map(a => a.at)].filter(p => skillAt(p) && !seen.has(real(p)) && seen.add(real(p)));
      const texts = new Map(at.map(p => [hash(real(p)), p]).reverse());
      const isAside = p => row.aside.some(a => a.at === p);
      if (!at.length && row.code === 'dead-link') add(row.name, { ...place, path: row.at, folder: null, text: null });
      const mine = loads.row(target, row);
      for (const [text, p] of [...texts].reverse()) add(row.name, { ...place, path: p, folder: texts.size > 1 || isAside(p) ? folderName(target, p) : null, aside: isAside(p), text, loads: mine });
    }
  }
  for (const { name, path: at, project } of more) {
    if (!skillAt(at)) continue;
    add(name, { place: project ?? short(at), title: project ? path.basename(project) : short(at), kind: project ? 'project' : 'loose', connected: false, code: null, managed: false, path: at, folder: null, text: hash(real(at)), loads: loads.at(at) });
  }

  const list = [];
  for (const [name, copies] of skills) {
    if (copies.every(c => c.managed)) {
      settled++;
      continue;
    }
    const inLibrary = has(name) ? current(name) : null;
    const texts = [...new Set(copies.map(c => c.text).filter(Boolean))];
    const known = copies.filter(c => c.loads);
    const all = known.length ? loads.sum(known.map(c => c.loads)) : null;
    const from = all?.count ? workplaces(known.flatMap(c => [...c.loads.loads])) : [];
    const entry = {
      name,
      description: describe(copies),
      library: inLibrary !== null,
      texts: texts.length,
      copies: copies.map(({ loads: _, managed, ...c }) => ({ ...c, text: c.text && texts.indexOf(c.text) + 1, asLibrary: Boolean(inLibrary) && c.text === inLibrary })),
      usage: all && { state: all.state, count: all.count, last: all.last, from },
    };
    list.push({ ...entry, advice: advise(entry) });
  }
  const order = s => ADVICE.indexOf(s.advice);
  return { skills: list.sort((a, b) => order(a) - order(b) || (a.name < b.name ? -1 : 1)), settled };
}

function advise({ texts, copies, usage }) {
  const [everywhere, projects] = ['global', 'project'].map(kind => copies.filter(c => c.kind === kind));
  if (!texts) return 'dead-link';
  if (new Set(everywhere.map(c => c.text).filter(Boolean)).size > 1) return 'choose';
  if (texts > 1) return new Set(copies.map(c => c.place)).size > 1 ? 'compare' : 'choose';
  if (everywhere.length && projects.length) return 'twin';
  if (everywhere.length) {
    if (usage?.state === 'unused') return 'idle';
    if (usage?.state !== 'used') return copies.some(c => c.aside) ? 'aside' : 'ask';
    return usage.from.length <= FEW && usage.from.every(f => f.project) ? 'move' : 'global';
  }
  if (copies.some(c => c.aside)) return 'aside';
  if (projects.length > 1) return 'shared';
  return projects.length ? 'project' : 'loose';
}

// Where the sessions that loaded the skill worked: a connected project, or a folder. The most frequent first.
function workplaces(loads) {
  const roots = Object.keys(config.projects).map(id => ({ id, root: real(rootOf(id) ?? '') })).filter(x => x.root).sort((a, b) => b.root.length - a.root.length);
  const by = new Map();
  for (const { work } of new Set(loads)) {
    if (!work) continue;
    const at = real(work) ?? work;
    const mine = roots.find(x => at === x.root || at.startsWith(x.root + path.sep));
    const repo = mine ? null : repository(at);
    const key = mine?.id ?? short(repo ?? at);
    const known = by.get(key) ?? { place: key, project: Boolean(mine ?? repo), count: 0 };
    known.count++;
    by.set(key, known);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

// The home folder may be a repository of settings, that is not a project.
function repository(at) {
  for (; path.dirname(at) !== at && at !== (real(USER) ?? USER); at = path.dirname(at)) if (stat(path.join(at, '.git'))) return at;
  return null;
}
function describe(copies) {
  for (const c of copies)
    try {
      if (c.text) return details(c.path).description;
    } catch {
      /* unreadable: the others may say it */
    }
  return '';
}
