// Compares the folders of one target with its row in skills.json. Changes nothing.
// A row of the answer: code and state – what is with the skill, todo – what sync will do ('install' or 'remove'),
// stop – the person must decide, warn – worth a look, advice – what to do.
import path from 'node:path';
import { title } from './clients.mjs';
import { AGENTS, config, device, LIB, lock, sharesGit } from './config.mjs';
import { brokenLink, hash, inside, names, real, skillAt, stat } from './files.mjs';
import { connect, connection, inLibrary, leadsToLibrary, linkFolders, mainFolder, meant, ownDir, removable } from './folders.mjs';
import { GLOBAL } from './packs.mjs';
import { flaws } from './skill-file.mjs';
import { authored, current, knowPlain } from './sources.mjs';
import { msg, states } from './texts.mjs';
import { workspaceRow, workspaceSkills } from './workspaces.mjs';

const mark = (row, code, detail, more) => Object.assign(row, { code, state: states[code](detail) }, more);

export function inspect(target) {
  const place = survey(target);
  const rows = place.names.map(name => {
    const row = blank(name, place);
    try {
      judge(row, place);
    } catch (e) {
      mark(row, 'unreadable', e.message, { todo: null, stop: Boolean(row.skill), warn: true });
    }
    return row;
  });
  rows.push(...uselessMinuses(place));
  const present = new Set(rows.map(r => r.name));
  for (const name of place.recorded ?? [])
    if (!present.has(name)) rows.push(mark({ name, todo: null, advice: msg.lost(target.id, name) }, 'lost'));
  if (place.sources.missing) rows.push(mark({ name: place.sources.missing, todo: null, warn: true }, 'part-absent'));
  return rows.sort((a, b) => (a.name < b.name ? -1 : 1));
}

// Everything to know about the target before judging one skill.
function survey(target) {
  const sources = workspaceSkills(target);
  const main = mainFolder(target.root);
  const folders = linkFolders(target);
  const dirs = [main, ...folders.map(f => f.dir)];
  const byName = skills => new Map([...skills.values()].map(s => [s.name, s]));
  const wanted = byName(target.want);
  return {
    target,
    sources,
    main,
    folders,
    wanted,
    isGlobal: target.id === 'global',
    placed: lock.placed[target.id] ?? [],
    // Skills of the project's own that the library knows about.
    recorded: target.id === 'global' ? null : (config.projects[target.id].own ?? []),
    insideLibrary: !target.flat && dirs.some(d => real(d) && inside(real(d), LIB)),
    names: [...new Set([...sources.keys(), ...wanted.keys(), ...target.rivals.keys(), ...dirs.flatMap(names)])],
  };
}

function blank(name, { target, main, folders, wanted, isGlobal }) {
  const skill = wanted.get(name);
  const isLink = Boolean(skill?.own && (isGlobal || sharesGit(target.root)));
  const to = skill && meant(skill.ref, target);
  return {
    name,
    skill,
    at: path.join(main, name),
    links: folders.map(f => ({ ...f, at: path.join(f.dir, name), ...(f.use && to && !to.agent(f.agent) && { use: false, off: true }) })),
    // Which agents the skill is for; false – the shared folder stays free of it.
    shared: !to || to.shared,
    ...(to && { meant: to.agent }),
    // Your own skill is a link to the original globally and in the project that holds the library, elsewhere a copy.
    isLink,
    // For colleagues whose Git writes no links: every agent's folder holds files.
    copies: Boolean(target.copies) && !isLink,
    code: '',
    state: '',
    todo: null,
  };
}

function judge(row, place) {
  if (workspaceRow(row, place)) return;
  const { name, skill, at } = row;
  const rivals = place.target.rivals.get(name);
  if (rivals) return conflict(row, rivals);

  const there = [at, ...row.links.map(l => l.at)].filter(p => stat(p));
  if (skill && !skill.own && !lock.sources[skill.source]) return mark(row, 'unread', skill.ref, { stop: true });
  if (skill && lock.sources[skill.source] && there.some(p => skillAt(p) && !removable(p, name)))
    knowPlain(skill);
  // Whether everything that stands here can be replaced without a loss.
  const leadsToMain = p => p !== at && real(p) === real(at);
  const safe = there.every(p => removable(p, name) || (leadsToMain(p) && removable(at, name)));

  if (!skill) return notListed(row, place, there, safe);
  if (place.insideLibrary) return mark(row, 'inside-library', null, { stop: true });
  const inShared = row.links.find(l => (l.use || l.off) && Boolean(l.off) === row.shared && real(l.dir) && real(l.dir) === real(place.main));
  if (inShared) return mark(row, 'one-folder', title(inShared.agent), { stop: true, advice: msg.oneFolder(inShared.dir, place.main) });
  if (!row.shared && !row.links.some(l => l.use)) return mark(row, 'elsewhere', null, there.length && safe ? { todo: 'remove' } : {});
  if (!there.length) return mark(row, 'absent', null, { todo: 'install' });
  if (!safe && !there.every(p => sameByHand(p, skill))) return changed(row, place);
  return compare(row, there);
}

// Two different skills with one name.
function conflict(row, rivals) {
  const pack = p => (p === GLOBAL ? msg.fromGlobal() : p);
  const from = s => `${s.ref} (${[...s.packs].map(pack).join(', ') || msg.fromRow()})`;
  const minuses = rivals.filter(s => !s.packs.has(GLOBAL)).map(s => `"-${s.ref}"`);
  mark(row, 'conflict', rivals.map(from).join(msg.and()), {
    advice: msg.keepOne(minuses.join(msg.or())),
    stop: true,
  });
}

// The version that is needed now, but installed by something else.
function sameByHand(p, skill) {
  if (brokenLink(p) || !stat(real(p)).isDirectory()) return false;
  return !inLibrary(p) && hash(real(p)) === current(skill);
}

// --- The skill lies in a folder but is not on the list

function notListed(row, place, there, safe) {
  const { name } = row;
  const managed = place.placed.includes(name);
  const upper = place.target.above.get(name);
  const twin = Boolean(upper);
  if (twin) {
    const code = compareTwin(upper, there);
    mark(row, code, null, { warn: code !== 'twin' });
    if (code === 'twin-early') return;
  } else {
    nameStranger(row, place, there, safe, managed);
  }

  const isOwnLink = p => stat(p).isSymbolicLink() && real(p) && real(p) === real(ownDir(name));
  const ours = managed || (place.isGlobal && there.some(isOwnLink));
  if (place.insideLibrary || !ours) return;
  if (!twin) mark(row, safe ? 'dropped' : 'dropped-edited');
  row.warn = false;
  if (safe) row.todo = 'remove';
  else Object.assign(row, { stop: true, advice: msg.saveEdits() });
}

// The copy below goes only when the skill above really stands there for every agent.
function compareTwin(skill, there) {
  const same = p => skillAt(p) && hash(real(p)) === current(skill);
  const { level } = skill;
  if (!level.root) return 'twin-early';
  const folders = linkFolders(level).filter(f => f.use);
  const to = meant(skill.ref, level);
  const upper = [...(to.shared ? [mainFolder(level.root)] : []), ...folders.filter(f => to.agent(f.agent)).map(f => f.dir)].map(dir => path.join(dir, skill.name));
  if (!upper.every(same)) return 'twin-early';
  return there.every(same) ? 'twin' : 'twin-differs';
}

function nameStranger(row, place, there, safe, managed) {
  // A recorded skill is the project's own even when its files once came from the library.
  const recorded = place.recorded?.includes(row.name);
  const known = !recorded && there.length && safe && !there.every(brokenLink);
  if (!managed && (authored(place.target.root, row.name) || !known)) own(row, place);
  if (!managed && authored(place.target.root, row.name)) return mark(row, 'original');
  if (!managed && known) return mark(row, 'unlisted', null, { warn: true });
  if (place.isGlobal) return mark(row, 'stranger');
  const blind = AGENTS.filter(id => !skillAt(row.links.find(l => l.agent === id)?.at ?? row.at));
  if (row.local && !row.found) {
    const states = row.links.filter(l => l.use).map(l => [l, connection(place.target, row.name, l)]);
    const other = states.find(([, s]) => s === 'differs');
    if (other) return mark(row, 'client-differs', title(other[0].agent), { stop: true, advice: msg.oneOfTwo() });
    // Recorded skills are shown to every connected agent by sync.
    if (blind.length || states.some(([, s]) => s === 'connect'))
      return mark(row, blind.length ? 'hidden' : 'unconnected', blind.map(title).join(', '), { todo: 'install', write: () => connect(place.target, row.name) });
  }
  if (blind.length) return mark(row, 'hidden', blind.map(title).join(', '));
  return mark(row, 'local');
}
// The skill belongs to this place, not to the library. found: nobody has decided about it yet.
function own(row, place) {
  row.local = true;
  row.found = !(place.isGlobal ? device.kept : place.recorded)?.includes(row.name);
}

// --- The skill is on the list

// Not what the program installed: it must not be replaced, the person decides.
function changed(row, place) {
  const { name, at, links } = row;
  row.stop = true;
  const mainIsOurs = removable(at, name);
  if (!mainIsOurs && !place.isGlobal && !place.placed.includes(name)) {
    return mark(row, 'foreign', null, { advice: msg.keepOrTake() });
  }
  row.advice = msg.saveEdits();
  const other = mainIsOurs && links.find(l => stat(l.at) && !removable(l.at, name));
  return other ? mark(row, 'client-differs', title(other.agent)) : mark(row, 'edited');
}

function compare(row, there) {
  const own = real(ownDir(row.name));
  const fresh = p => hash(real(p)) === current(row.skill);
  const good = p => (row.isLink ? real(p) === own : !leadsToLibrary(p, row.name) && fresh(p));
  const install = { todo: 'install' };
  if (there.some(brokenLink)) return mark(row, 'broken-link', null, install);
  if (!there.every(good)) return mark(row, there.every(fresh) ? 'other-link' : 'old', null, install);
  const isLink = l => stat(l.dir)?.isSymbolicLink() || stat(l.at)?.isSymbolicLink();
  const joined = l => (row.copies ? stat(l.at) && !isLink(l) && fresh(l.at) : real(l.at) === real(row.at));
  if (row.links.some(l => l.off && stat(l.at)) || (!row.shared && stat(row.at))) return mark(row, 'wider', null, install);
  const connected = row.links.every(l => !l.use || (row.shared ? joined(l) : stat(l.at)));
  if ((row.shared && !stat(row.at)) || !connected) return mark(row, 'partial', null, install);

  const bad = flaws(real(there[0]), row.name);
  return bad ? mark(row, 'flawed', bad, { warn: true, advice: msg.fixFlaws() }) : mark(row, 'ok');
}

// --- Minuses that get in the way or do nothing

function uselessMinuses({ target, main }) {
  const rows = [];
  const add = (name, code, detail, advice) =>
    rows.push(mark({ name, todo: null, warn: true, advice }, code, detail));
  for (const [name, by] of target.needed) {
    const present = [main, ...linkFolders(target).map(f => f.dir)].some(dir => skillAt(path.join(dir, name))) || target.above.has(name);
    if (!present) add(name, 'needed', by, msg.bringBack(name, by)), (rows.at(-1).by = by);
  }
  for (const key of target.idle) add(key, 'idle-minus', null, msg.deleteMinus(key));
  return rows;
}
