// Compares the folders of one target with its row in skills.json. Changes nothing.
// A row of the answer: code and state – what is with the skill, todo – what sync will do ('install', 'remove' or 'take'),
// stop – the person must decide, warn – worth a look, advice – what to do.
import fs from 'node:fs';
import path from 'node:path';
import { title } from './clients.mjs';
import { AGENTS, device, LIB, linked } from './config.mjs';
import { brokenLink, files, hash, inside, names, real, skillAt, stat } from './files.mjs';
import { asideSkills, folderName, leadsToLibrary, linkFolders, mainFolder, meant, removable } from './folders.mjs';
import * as marks from './marks.mjs';
import { GLOBAL, where } from './packs.mjs';
import { ignoring, openToGit, ownGits } from './git-rules.mjs';
import { accepted } from './project-git.mjs';
import { flaws } from './skill-file.mjs';
import { named } from './safe.mjs';
import { base, completed, current, has, isCurrent, isOurs, isText, knows, merge, nameOf, ownDir, ownKeys, sameText, sourceDir } from './store.mjs';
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
  exposed(rows, place);
  rows.push(...uselessMinuses(place));
  if (place.sources.missing) rows.push(mark({ name: place.sources.missing, todo: null, warn: true }, 'part-absent'));
  return rows.sort((a, b) => (a.name < b.name ? -1 : 1));
}

// A file with keys that one project hides comes to every project with the skill, and there Git may take it with the next commit.
// Git is asked once for the whole place.
function exposed(rows, { target, isGlobal }) {
  if (isGlobal) return;
  const root = real(target.root);
  // Git sees nothing behind a link, so the folder is named by where it really is.
  const seen = p => {
    const above = real(path.dirname(p));
    return path.relative(root, above && inside(above, root) ? path.join(above, path.basename(p)) : p).replaceAll(path.sep, '/');
  };
  const found = rows
    .filter(r => r.skill && !r.isLink && !r.stop && (r.todo === 'install' || r.code === 'ok') && has(r.skill.ref) && ownKeys(r.skill.ref).length)
    .map(row => ({ row, files: [...(row.shared ? [row.at] : []), ...(row.copies || !row.shared ? row.links.filter(l => l.use).map(l => l.at) : [])].flatMap(p => ownKeys(row.skill.ref).map(f => `${seen(p)}/${f}`)) }));
  if (!found.length) return;
  const open = new Set(openToGit(root, found.flatMap(x => x.files)));
  for (const { row, files } of found) {
    const list = files.filter(f => open.has(f));
    if (!list.length) continue;
    const text = msg.openKeys(named(list));
    if (row.todo) row.state += `. ${text}`;
    else mark(row, 'open-key', text, { warn: true, advice: msg.closeKeys(list.map(ignoring)) });
  }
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
  const value = p => hash(lone.get(p)?.dir ?? p);
  const texts = folders(there).map(value);
  const strange = folders(there).filter(p => isEdit(place, name, value(p), skill.ref, texts));
  // The place gets one text, so a copy that nobody can bring back is a text to choose from as well.
  if (strange.length) return changed(row, place, folders(there).filter(p => strange.includes(p) || !proven(name, p, lone)), lone);
  if (!there.every(p => fits(p, there, row))) return mark(row, 'occupied', null, { stop: true, advice: msg.freePlace() });
  if (!row.shared && !row.links.some(l => l.use)) mark(row, 'elsewhere', null, { todo: 'remove' });
  else compare(row, there, lone);
  if (row.todo) return makeRoom(row, place, there, lone, skill.ref);
  const twice = row.aside.filter(a => AGENTS.includes(a.agent)).map(a => a.at);
  if (row.code === 'ok' && twice.length) doubled(row, place, twice);
}

// Real folders with a skill, links apart.
const folders = there => there.filter(p => !stat(p).isSymbolicLink() && skillAt(p));
// The copies that came without the files Git hides, by their paths: { dir – the copy with them, missing, from, same }.
// same: with them it is a text of the library. Otherwise somebody has edited the copy too.
function lonely(place, name, key, copies) {
  const put = place.marks.get(name);
  const found = new Map();
  for (const p of copies) {
    const print = hash(p);
    if (print === put?.version || (has(key) && print === current(key))) continue;
    // An edit began from the text that was put here, so that one is asked last and stays.
    const tries = [...(has(key) ? [[key, sourceDir(key)]] : []), ...(put ? [[put.key, textPut(put)]] : [])]
      .filter(([, from]) => from)
      .map(([k, from]) => ({ from, ...completed(k, p, from) }))
      .filter(c => c.missing.length)
      .map(c => ({ ...c, same: hash(c.dir) === hash(c.from) }));
    const one = tries.find(c => c.same) ?? tries.at(-1);
    if (one) found.set(p, one);
  }
  return found;
}
const textPut = put => (has(put.key) && put.version === current(put.key) ? sourceDir(put.key) : base(put.key, put.version));
const fillOf = lone => [...lone].map(([at, { missing, from }]) => ({ at, missing, from }));
const missingIn = list => named([...new Set(list.flatMap(c => c.missing))]);

// Whether nothing is lost when this copy goes: the library here has had its text. A copy without the files Git hides has a part of such a text.
const proven = (name, p, lone) => lone.get(p)?.same || isOurs(name, hash(lone.get(p)?.dir ?? p));
// Files of a copy that stand otherwise in the texts it can be compared with: the present one and the one that was put there.
function unlike(p, key, put) {
  const texts = [has(key) && sourceDir(key), put && textPut(put)].filter(Boolean);
  const link = at => (stat(at)?.isSymbolicLink() ? fs.readlinkSync(at) : null);
  const same = (a, b) => (link(b) === null ? sameText(a, b) : link(a) === link(b));
  const other = list => files(p).filter(f => !list.some(dir => same(path.join(dir, f), path.join(p, f))));
  return [other(texts), other(texts.slice(0, 1)), ['SKILL.md']].find(list => list.length);
}

// A copy is about to be replaced or taken away. Missing files are laid into it first, then it is a text the library knows.
// What nobody else has does not go with it: a history of its own and a text that the library here never had stop the work.
function makeRoom(row, place, there, lone, key) {
  const fresh = p => !lone.has(p) && has(key) && isCurrent(key, hash(p));
  const stands = p => row.todo === 'install' && !row.isLink && fresh(p) && (p === row.at ? row.shared : row.links.some(l => l.at === p && l.use && (row.copies || !row.shared)));
  const goes = folders(there).filter(p => !stands(p));
  const stop = (code, detail, more) => void mark(row, code, detail, { todo: null, stop: true, warn: false, ...more });
  const git = goes.flatMap(p => ownGits(p).map(sub => path.join(p, sub, '.git')))[0];
  if (git) return stop('own-git', git, { advice: msg.freeGit(git) });
  const only = goes.filter(p => !proven(row.name, p, lone));
  if (only.length) return stop('only-here', named([...new Set(only.flatMap(p => unlike(p, key, place.marks.get(row.name))))]), { mine: only[0], advice: msg.choose(place.target.id, row.name) });
  if (!lone.size) return;
  row.fill = fillOf(lone);
  const list = [...lone].filter(([, c]) => c.same);
  if (row.code !== 'old' || !list.length) return;
  // Of a file that is gone from the library too there is nothing to say.
  const held = new Set(files(sourceDir(key)));
  const back = [...new Set(list.flatMap(([, c]) => c.missing))].filter(f => held.has(f));
  if (!back.length) return;
  const lost = named(back);
  row.state = list.every(([, c]) => isCurrent(key, hash(c.dir))) ? states.old(lost) : `${row.state}, ${msg.comesBack(lost)}`;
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
  if (isCurrent(key, value)) return false;
  const put = place.marks.get(name);
  return put && !texts.some(t => isText(t, put.version)) ? true : !isText(value, put?.version) && !knows(name, value);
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
  const lone = put ? lonely(place, name, put.key, mine) : new Map();
  // makeRoom() names what holds such a copy: a history of its own, or a text that nobody else has.
  const known = p => removable(p, name) || Boolean(lone.get(p)?.same) || (mine.includes(p) && knows(name, hash(p)) && (ownGits(p).length > 0 || !proven(name, p, lone)));
  const safe = there.every(p => known(p) || (p !== row.at && real(p) === real(row.at) && known(row.at)));
  const managed = place.marks.has(name) || there.some(p => leadsHere(p, name));
  const leave = () => (Object.assign(row, { todo: 'remove' }), makeRoom(row, place, there, lone, put?.key ?? name));
  const upper = target.above.get(name);
  if (upper) {
    const code = compareTwin(upper, there, lone);
    mark(row, code, null, { warn: code !== 'twin' });
    if (code === 'twin-early' || place.insideLibrary || !managed) return;
    row.warn = false;
    return safe ? leave() : void Object.assign(row, { stop: true, advice: msg.choose(target.id, name) });
  }
  if (managed && !place.insideLibrary) {
    if (safe) return mark(row, 'dropped'), leave();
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
const different = (paths, value = p => hash(real(p))) => [...new Map(paths.filter(skillAt).map(p => [value(p), p]).reverse()).values()].reverse();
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
function compareTwin(skill, there, lone) {
  const same = p => skillAt(p) && has(skill.ref) && hash(real(p)) === current(skill.ref);
  const { level } = skill;
  if (!level.root) return 'twin-early';
  const folders = linkFolders(level).filter(f => f.use);
  const to = meant(skill.ref, level);
  const upper = [...(to.shared ? [mainFolder(level.root)] : []), ...folders.filter(f => to.agent(f.agent)).map(f => f.dir)].map(dir => path.join(dir, skill.name));
  if (!upper.every(same)) return 'twin-early';
  return there.every(p => same(p) || same(lone.get(p)?.dir ?? p)) ? 'twin' : 'twin-differs';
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
  row.fill = fillOf(lone);
  const lost = strange.map(p => lone.get(p)).filter(Boolean);
  if (lost.length && row.code !== 'apart') row.state += `. ${msg.staysHere(missingIn(lost))}`;
}
function judgeEdit(row, place, strange, lone) {
  const { name, skill } = row;
  const { target } = place;
  const whole = p => lone.get(p)?.dir ?? p;
  const texts = different(strange, p => hash(whole(p)));
  if (texts.length > 1) return twoTexts(row, place, 'settle', texts);
  const [dir] = strange;
  const put = place.marks.get(name);
  const ask = code => mark(row, code, null, { stop: true, mine: dir, advice: msg.choose(target.id, name) });
  if (!put) return ask('foreign');
  if (target.edits === 'leave') return mark(row, 'apart', null, { mine: dir });
  if (!accepted(target, dir)) return mark(row, 'draft', null, { warn: true, mine: dir });
  if (put.key !== skill.ref) return ask('edited');
  let text = whole(dir);
  if (put.version !== current(skill.ref)) {
    const merged = joined(skill.ref, put.version, text);
    if (!merged || merged.clash.length) return ask('clash');
    text = merged.dir;
  }
  if (target.edits !== 'take' && where(skill.ref).length > 1) return ask('edited');
  take(row, place, 'edited', { key: skill.ref, dir: text, mine: dir, whole: whole(dir) });
}
// An edit of an earlier text and the present one together. null: the earlier one is not kept.
export function joined(key, from, text, labels) {
  const before = base(key, from);
  if (!before) return null;
  return merge(key, before, sourceDir(key), text, labels);
}

function compare(row, there, lone) {
  const alone = new Set([...lone.keys()].map(real));
  const own = real(ownDir(row.skill.ref));
  const fresh = p => !alone.has(real(p)) && isCurrent(row.skill.ref, hash(real(p)));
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
