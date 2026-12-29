// Compares the folders of one target with its row in skills.json. Changes nothing.
// A row of the answer: code and state – what is with the skill, todo – what sync will do ('install', 'remove' or 'take'),
// stop – the person must decide, warn – worth a look, advice – what to do.
import fs from 'node:fs';
import path from 'node:path';
import { title } from './clients.mjs';
import { AGENTS, device, LIB, linked } from './config.mjs';
import { brokenLink, hash, inside, names, real, skillAt, stat } from './files.mjs';
import { asideSkills, folderName, leadsToLibrary, linkFolders, mainFolder, meant, removable } from './folders.mjs';
import * as marks from './marks.mjs';
import { GLOBAL, where } from './packs.mjs';
import { accepted } from './project-git.mjs';
import { flaws } from './skill-file.mjs';
import { named } from './safe.mjs';
import { completed, current, has, knows, merge, nameOf, ownDir, sourceDir, version } from './store.mjs';
import { msg, states } from './texts.mjs';
import { workspaceRow, workspaceSkills } from './workspaces.mjs';

// A skill lies in a place, and the library has nothing to do with it.
export const PAST = ['stranger', 'stranger-differs', 'aside', 'dead-link'];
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
  if (place.sources.missing) rows.push(mark({ name: place.sources.missing, todo: null, warn: true }, 'part-absent'));
  return rows.sort((a, b) => (a.name < b.name ? -1 : 1));
}

// Everything to know about the target before judging one skill.
function survey(target) {
  const sources = workspaceSkills(target);
  const main = mainFolder(target.root);
  const folders = linkFolders(target);
  const dirs = [main, ...folders.map(f => f.dir)];
  const wanted = new Map([...target.want.values()].map(s => [s.name, s]));
  const aside = asideSkills(target);
  return {
    target,
    sources,
    main,
    folders,
    wanted,
    aside,
    isGlobal: target.id === 'global',
    isLink: linked(target),
    marks: linked(target) ? new Map() : marks.trusted(target.root),
    insideLibrary: !target.flat && dirs.some(d => real(d) && inside(real(d), LIB)),
    names: [...new Set([...sources.keys(), ...wanted.keys(), ...target.rivals.keys(), ...dirs.flatMap(names), ...aside.keys()])],
  };
}

function blank(name, { target, main, folders, wanted, aside, isLink }) {
  const skill = wanted.get(name);
  const to = skill && meant(skill.ref, target);
  return {
    name,
    skill,
    at: path.join(main, name),
    links: folders.map(f => ({ ...f, at: path.join(f.dir, name), ...(f.use && to && !to.agent(f.agent) && { use: false, off: true }) })),
    // Copies in folders the library puts nothing into.
    aside: aside.get(name) ?? [],
    // Which agents the skill is for; false – the shared folder stays free of it.
    shared: !to || to.shared,
    ...(to && { meant: to.agent }),
    // A link to the library, or a copy that travels with the project.
    isLink: Boolean(skill && isLink),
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
  if (!skill) return notListed(row, place, there);
  if (place.insideLibrary) return mark(row, 'inside-library', null, { stop: true });
  const inShared = row.links.find(l => (l.use || l.off) && Boolean(l.off) === row.shared && real(l.dir) && real(l.dir) === real(place.main));
  if (inShared) return mark(row, 'one-folder', title(inShared.agent), { stop: true, advice: msg.oneFolder(inShared.dir, place.main) });
  if (!has(skill.ref)) return missing(row, place, there);
  if (!there.length) return absent(row, place);

  const lone = lonely(place, name, skill.ref, folders(there));
  const value = p => lone.get(p)?.value ?? hash(p);
  const texts = folders(there).map(value);
  const strange = folders(there).filter(p => isEdit(place, name, value(p), skill.ref, texts));
  if (strange.length) return changed(row, place, strange, lone);
  if (!there.every(p => fits(p, there, row))) return mark(row, 'occupied', null, { stop: true, advice: msg.freePlace() });
  if (!row.shared && !row.links.some(l => l.use)) return mark(row, 'elsewhere', null, { todo: 'remove' });
  compare(row, there);
  refill(row, lone, value);
  const git = row.todo === 'install' && folders(there).find(p => ownGit(p) && (row.isLink || value(p) !== current(skill.ref)));
  if (git) return mark(row, 'own-git', ownGit(git), { todo: null, stop: true, advice: msg.freeGit(ownGit(git)) });
  const twice = row.aside.filter(a => AGENTS.includes(a.agent)).map(a => a.at);
  if (row.code === 'ok' && twice.length) doubled(row, place, twice);
}

// Real folders with a skill, links apart.
const folders = there => there.filter(p => !stat(p).isSymbolicLink() && skillAt(p));
const ownGit = p => (stat(path.join(p, '.git')) ? path.join(p, '.git') : null);
// The copies that came without the files Git hides, by their paths: { dir – the copy with them, missing, value }.
// value: the text of the library that it is with them. Without it somebody has edited the copy too.
function lonely(place, name, key, copies) {
  const put = place.marks.get(name);
  const found = new Map();
  for (const p of copies) {
    const print = hash(p);
    if (print === put?.version || (has(key) && print === current(key))) continue;
    const former = put && put.version !== (has(put.key) ? current(put.key) : null) ? version(put.key, put.version) : null;
    const tries = [...(has(key) ? [[key, sourceDir(key)]] : []), ...(former ? [[put.key, former]] : [])].map(([k, from]) => ({ from, ...completed(k, p, from) })).filter(c => c.missing.length);
    const same = tries.find(c => hash(c.dir) === hash(c.from));
    // The edit began from the former text, so it is compared with that one.
    if (same) found.set(p, { ...same, value: hash(same.from) });
    else if (tries.length) found.set(p, tries.at(-1));
  }
  return found;
}
// Before a copy is replaced or taken away the missing files are laid into it: then it is a text the library knows.
function refill(row, lone, value) {
  const list = [...lone].filter(([, c]) => c.value);
  if (!list.length || !row.todo) return;
  row.fill = list.map(([at, { missing, from }]) => ({ at, missing, from }));
  const names = named([...new Set(list.flatMap(([, c]) => c.missing))]);
  if (row.code !== 'old') return;
  const only = list.every(([p]) => value(p) === current(row.skill.ref));
  row.state = only ? states.old(names) : `${states.old()}, ${msg.comesBack(names)}`;
}
// Whether what stands here can be replaced: a link, a text the library has, or a way to the shared folder that has it.
function fits(p, there, { name, at }) {
  if (removable(p, name) || folders([p]).length) return true;
  return p !== at && real(p) === real(at) && there.includes(at) && (removable(at, name) || folders([at]).length > 0);
}

// The mark of the project knows which version was put here. Everything else is somebody's edit, also a step back to an old text.
// Without a mark the copy is judged by the versions the library had.
// texts: all copies of the project. An old text next to the one that was put here is a copy that lags behind.
function isEdit(place, name, value, key, texts) {
  if (value === current(key)) return false;
  const put = place.marks.get(name);
  return put && !texts.includes(put.version) ? true : value !== put?.version && !knows(name, value);
}

// Two versions of one skill.
function conflict(row, rivals) {
  const pack = p => (p === GLOBAL ? msg.fromGlobal() : p);
  const from = s => `${s.ref} (${[...s.packs].map(pack).join(', ') || msg.fromRow()})`;
  const above = rivals.some(s => s.packs.has(GLOBAL));
  mark(row, 'conflict', rivals.map(from).join(msg.and()), {
    advice: above ? msg.notGlobal(rivals[0].ref) : msg.keepOne(rivals.map(s => s.ref).join(msg.or())),
    stop: true,
  });
}

function absent(row, place) {
  if (!row.shared && !row.links.some(l => l.use)) return mark(row, 'elsewhere');
  // Somebody deleted it from the project by hand: whether it leaves the project is a decision.
  if (place.marks.has(row.name)) return mark(row, 'gone', null, { stop: true, advice: msg.gone(place.target.id) });
  return mark(row, 'absent', null, { todo: 'install' });
}

// skills.json names the skill, but the library has no folder for it yet: a project may be the only one that has it.
function missing(row, place, there) {
  const [dir] = folders(there);
  if (!dir) return mark(row, 'missing', null, { stop: true, advice: msg.missing(row.skill.ref) });
  return take(row, place, 'new', { key: row.skill.ref, dir, mine: dir });
}

// --- The skill lies in a folder but is not on the list

function notListed(row, place, there) {
  const { name } = row;
  const { target } = place;
  if (!there.length) return asideOnly(row, place);
  const mine = folders(there);
  const put = place.marks.get(name);
  const lone = put && has(put.key) ? lonely(place, name, put.key, mine) : new Map();
  const safe = there.every(p => removable(p, name) || (lone.get(p)?.value && !ownGit(p)) || (p !== row.at && real(p) === real(row.at) && removable(row.at, name)));
  const managed = place.marks.has(name) || there.some(p => leadsHere(p, name));
  const upper = target.above.get(name);
  if (upper) {
    const code = compareTwin(upper, there);
    mark(row, code, null, { warn: code !== 'twin' });
    if (code === 'twin-early' || place.insideLibrary || !managed) return;
    row.warn = false;
    return safe ? Object.assign(row, { todo: 'remove' }) : Object.assign(row, { stop: true, advice: msg.choose(target.id, name) });
  }
  if (managed && !place.insideLibrary) {
    if (safe) return mark(row, 'dropped', null, { todo: 'remove' }), refill(row, lone);
    return Object.assign(mark(row, 'dropped-edited', null, { stop: true, advice: msg.choose(target.id, name), mine: mine[0] }));
  }

  if (there.every(brokenLink)) return mark(row, 'dead-link', null, { found: notKept(row, place), advice: msg.deadLink(target.id, name) });
  if (place.isGlobal) {
    const all = different([...there, ...row.aside.map(a => a.at)]);
    return past(row, place, all.length > 1 ? 'stranger-differs' : 'stranger', all);
  }
  // Links to a folder of another program: its files are not ours.
  if (!target.store || !mine.length) return mark(row, 'local', null, { local: true });
  row.found = true;
  if (different(mine).length > 1) return twoTexts(row, place, 'adopt', different(mine));
  const [dir] = mine;
  if (has(name) && hash(dir) !== current(name))
    return knows(name, hash(dir))
      ? mark(row, 'unlisted', null, { warn: true, advice: msg.unlisted(target.id, name) })
      : mark(row, 'foreign', null, { stop: true, mine: dir, advice: msg.choose(target.id, name) });
  return take(row, place, has(name) ? 'listed' : 'new', { key: name, dir, mine: dir });
}
const notKept = (row, place) => !(place.isGlobal && device.kept?.includes(row.name));
// One path for each different text.
const different = paths => [...new Map(paths.filter(skillAt).map(p => [hash(real(p)), p]).reverse()).values()].reverse();
// The skill lies only where the library does not look.
function asideOnly(row, place) {
  if (!place.isGlobal && !place.target.store) return mark(row, 'local', null, { local: true });
  past(row, place, 'aside', different(row.aside.map(a => a.at)));
}
// A skill past the library. all: one path for each text, other: the library has one more text under this name.
function past(row, place, code, all) {
  const { name } = row;
  const { id } = place.target;
  const texts = all.map(p => folderName(place.target, p));
  const other = has(name) && all.some(p => hash(real(p)) !== current(name));
  const advice = all.length > 1 ? msg.chooseText(other ? 'settle' : 'adopt', id, name, texts) : other ? msg.choose(id, name) : code === 'aside' ? msg.aside(id, name) : null;
  mark(row, code, texts.join(', '), { found: notKept(row, place), advice, texts, other });
}
// Agents have different texts of one skill in one place.
function twoTexts(row, place, command, all) {
  const texts = all.map(p => folderName(place.target, p));
  mark(row, 'client-differs', null, { stop: true, texts, advice: msg.chooseText(command, place.target.id, row.name, texts) });
}
// The skill stands as it should, and one agent has a copy more in a folder of its own.
function doubled(row, { target }, twice) {
  const texts = twice.map(p => folderName(target, p));
  const others = different(twice).filter(p => hash(real(p)) !== current(row.skill.ref)).map(p => folderName(target, p));
  mark(row, 'doubled', texts.join(', '), { warn: true, texts, other: others.length > 0, advice: msg.doubled(target.id, row.name, others) });
}
// Also a link to a skill that the library has just lost.
const leadsHere = (p, name) => {
  if (!stat(p).isSymbolicLink()) return false;
  if (real(p)) return leadsToLibrary(p, name) && inside(real(p), LIB);
  const to = path.resolve(real(path.dirname(p)), fs.readlinkSync(p));
  return path.dirname(to) === path.dirname(ownDir('x')) && nameOf(path.basename(to)) === name;
};

// The copy below goes only when the skill above really stands there for every agent.
function compareTwin(skill, there) {
  const same = p => skillAt(p) && has(skill.ref) && hash(real(p)) === current(skill.ref);
  const { level } = skill;
  if (!level.root) return 'twin-early';
  const folders = linkFolders(level).filter(f => f.use);
  const to = meant(skill.ref, level);
  const upper = [...(to.shared ? [mainFolder(level.root)] : []), ...folders.filter(f => to.agent(f.agent)).map(f => f.dir)].map(dir => path.join(dir, skill.name));
  if (!upper.every(same)) return 'twin-early';
  return there.every(same) ? 'twin' : 'twin-differs';
}

// --- The skill is on the list

// The library takes a new text from the place, once the project has accepted it.
function take(row, place, code, what) {
  row.mine = what.mine;
  if (!accepted(place.target, what.mine)) return mark(row, 'draft', null, { warn: true });
  return mark(row, code, null, { todo: 'take', take: what });
}

// The copy was edited in the project.
function changed(row, place, strange, lone) {
  judgeEdit(row, place, strange, lone);
  const missing = new Set(strange.flatMap(p => lone.get(p)?.missing ?? []));
  if (missing.size && row.code !== 'apart') row.state += `. ${msg.staysHere(named([...missing]))}`;
}
function judgeEdit(row, place, strange, lone) {
  const { name, skill } = row;
  const { target } = place;
  if (different(strange).length > 1) return twoTexts(row, place, 'settle', different(strange));
  const [dir] = strange;
  const put = place.marks.get(name);
  const ask = code => mark(row, code, null, { stop: true, mine: dir, advice: msg.choose(target.id, name) });
  if (!put) return ask('foreign');
  if (target.edits === 'leave') return mark(row, 'apart', null, { mine: dir });
  if (!accepted(target, dir)) return mark(row, 'draft', null, { warn: true, mine: dir });
  if (put.key !== skill.ref) return ask('edited');
  let text = lone.get(dir)?.dir ?? dir;
  if (current(skill.ref) !== put.version) {
    const base = version(skill.ref, put.version);
    const merged = base && merge(skill.ref, base, sourceDir(skill.ref), text);
    if (!merged || merged.clash.length) return ask('clash');
    text = merged.dir;
  }
  if (target.edits !== 'take' && where(skill.ref).length > 1) return ask('edited');
  take(row, place, 'edited', { key: skill.ref, dir: text, mine: dir });
}

function compare(row, there) {
  const own = real(ownDir(row.skill.ref));
  const fresh = p => hash(real(p)) === current(row.skill.ref);
  // A copy is a folder of the project. Only an agent's own folder may hold a link, and it leads to that copy.
  const apart = p => stat(p).isSymbolicLink() && (p === row.at || real(p) !== real(row.at));
  const good = p => (row.isLink ? real(p) === own : !apart(p) && fresh(p));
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
