// Everything the panel shows, in one answer. Nothing here goes to the network.
import fs from 'node:fs';
import path from 'node:path';
import * as act from '../actions.mjs';
import { ALL, canAsk, folderOf, limitOf, title } from '../clients.mjs';
import { AGENTS, CACHE_DIR, config, device, LIB, lock, readJson, short, USER } from '../config.mjs';
import { tightest, usage } from '../context.mjs';
import { findAgents, packageVersion } from '../device.mjs';
import { digest, files, names, real, skillAt } from '../files.mjs';
import { ownDir } from '../folders.mjs';
import { canUndo, entries } from '../journal.mjs';
import { L, lang } from '../lang.mjs';
import { DAYS, remembered } from '../last-opened.mjs';
import { state as gitOfLibrary } from '../library-git.mjs';
import { GLOBAL, parse } from '../packs.mjs';
import { gitState, label, pathOf, plan, print } from '../plan.mjs';
import { describe } from '../report.mjs';
import { RULES, open as findings } from '../scan.mjs';
import { details, flaws } from '../skill-file.mjs';
import { withNotices } from '../sources.mjs';
import * as trash from '../trash.mjs';
import { shown } from '../updates.mjs';

export const captions = () => {
  const data = readJson(path.join(LIB, 'captions.json'), {});
  // The first format kept captions under topics.
  return data.topics ? Object.assign({}, ...Object.values(data.topics)) : data;
};

export const localId = (target, name) => `${target}:${name}`;

export function state() {
  const places = plan();
  const words = captions();
  const opened = remembered();
  const dirs = new Map();
  const skills = new Map();
  const seen = {};

  const targets = places.map(p => {
    const { target: t } = p;
    const rows = p.rows.map(row => {
      const about = describe(row);
      // A copy of a skill that now stands above is still that skill.
      const id = row.skill?.ref ?? (row.code.startsWith('twin') ? t.above.get(row.name)?.ref : null) ?? (row.owners?.length ? null : localId(t.id, row.name));
      const dir = about.path && skillAt(about.path) ? real(about.path) : null;
      if (row.skill && dir && ['ok', 'flawed'].includes(row.code)) dirs.set(row.skill.ref, dir);
      return { ...about, id, dir, fp: row.todo ? print(p, row) : null, rivals: t.rivals.get(row.name)?.map(s => ({ ref: s.ref, above: s.packs.has(GLOBAL) })) };
    });
    seen[t.id] = rows;
    const git = gitState(t);
    return {
      id: t.id,
      title: label(t),
      path: t.id === 'global' ? '~/.agents/skills' : pathOf(t),
      exists: p.exists,
      manage: t.manage,
      parent: t.parent ?? null,
      includes: t.includes ?? null,
      copies: Boolean(t.copies),
      use: t.items,
      want: [...t.want.values()].map(s => ({ ref: s.ref, packs: [...s.packs], by: s.by })),
      git: git && { branch: git.branch, dirty: git.dirty.length },
      rows,
    };
  });

  const add = (id, name, source, dir, more = {}) => {
    if (skills.has(id) || !dir) return;
    try {
      const d = details(dir);
      const list = files(dir);
      skills.set(id, {
        id,
        name,
        source,
        caption: words[name] ?? d.description,
        description: d.description,
        manual: d.manual,
        lines: d.text.split('\n').length,
        size: d.text.length,
        files: list.length,
        flaws: flaws(dir, name),
        findings: findings(id, dir).map(f => ({ ...f, title: RULES[f.rule][1]() })),
        opened: opened?.[name] ?? null,
        ...more,
      });
    } catch {
      /* unreadable: its row already says so */
    }
  };
  for (const ref of act.known()) {
    const { name, own, source } = parse(ref);
    const dir = own ? ownDir(name) : (dirs.get(ref) ?? cached(ref));
    add(ref, name, own ? 'own' : source, dir, { needs: config.needs?.[ref] ?? [], neededBy: act.neededBy(ref) });
    if (!skills.has(ref)) skills.set(ref, { id: ref, name, source: own ? 'own' : source, caption: words[name] ?? '', description: '', manual: {}, files: 0, lines: 0, size: 0, findings: [], needs: [], neededBy: [], absent: true });
    skills.get(ref).byName = config.manual?.includes(ref) || Boolean(skills.get(ref).manual.claude);
  }
  for (const t of targets)
    for (const row of t.rows)
      if (row.id && row.id === localId(t.id, row.name) && (row.local || !row.todo)) add(row.id, row.name, 'project', row.dir, { project: t.id, found: row.found });
  for (const [group, folders] of Object.entries(config.shown ?? {})) targets.push(shownOnly(group, folders, add));
  for (const s of skills.values()) s.byName ??= Boolean(s.manual.claude);

  for (const t of targets) {
    const list = [...(t.id === 'global' ? [] : seen.global), ...t.rows].filter(r => r.dir && r.todo !== 'remove');
    const visible = [...new Map(list.map(r => [r.name, r])).values()].map(r => ({ name: r.name, ...textOf(r, skills) }));
    t.chars = tightest(visible);
    t.byAgent = AGENTS.map(id => usage(id, visible));
    t.count = visible.length;
    for (const r of t.rows) delete r.dir;
  }

  const found = findAgents();
  const updates = shown();
  const log = entries().filter(e => e.library === LIB).slice(-100).reverse();
  return {
    version: packageVersion(),
    lang: lang(),
    window: device.window ?? null,
    days: DAYS,
    opened: Boolean(opened),
    library: { path: short(LIB), git: gitOfLibrary() },
    agents: AGENTS.map(aboutAgent),
    others: ALL.filter(id => found.includes(id) && !AGENTS.includes(id)).map(aboutAgent),
    allAgents: ALL.filter(id => !AGENTS.includes(id)).map(id => ({ id, title: title(id) })),
    targets,
    skills: [...skills.values()].sort((a, b) => (a.name < b.name ? -1 : 1)),
    packs: Object.entries(config.packs).map(([id, p]) => ({ id, title: p.title ?? id, when: p.when ?? '', skills: p.skills })),
    sources: Object.entries(lock.sources).map(([id, commit]) => ({ id, commit: commit.slice(0, 7), before: lock.before[id]?.slice(0, 7) ?? null, update: updates[id] ?? null })),
    closed: Object.entries(config.closed ?? {}).map(([name, why]) => ({ name, why })),
    trash: trash.list().map(e => ({ id: e.id, name: e.name, at: e.at, copy: Boolean(e.copy), local: Boolean(e.local), target: e.target ?? null })),
    trashDays: trash.DAYS,
    log: log.map(({ id, at, what, detail, undone, changes, undo, library }) => ({ id, at, what, detail, undone: Boolean(undone), canUndo: canUndo({ undone, changes, undo, library }) })),
    rules: Object.values(RULES).map(([level, text]) => ({ level, title: text() })),
  };
}

const texts = new Map();
function textOf(row, skills) {
  const known = skills.get(row.id);
  if (known && !known.absent) return { description: known.description, manual: known.manual };
  if (!texts.has(row.dir)) texts.set(row.dir, details(row.dir));
  return texts.get(row.dir);
}

function aboutAgent(id) {
  const custom = config.folders?.[id];
  const own = level => (custom ? (typeof custom === 'string' ? custom : custom[level]) : folderOf(id, level));
  const limit = limitOf(id, device.window);
  return { id, title: title(id), asked: canAsk(id), links: Boolean(own('global') || own('project')), global: `~/${own('global') ?? '.agents/skills'}`, project: own('project') ?? '.agents/skills', limit: limit?.chars ?? null };
}

// A skill that stands nowhere is read from the cache; without it the panel shows only its name.
function cached(ref) {
  const { source, name } = parse(ref);
  const commit = lock.sources[source];
  if (!commit) return null;
  const at = path.join(CACHE_DIR, 'sources', `${source.replace(/[^\w.-]+/g, '-').slice(-60)}-${digest(source, 6)}`, commit);
  try {
    return fs.existsSync(at) ? withNotices(source, commit, name) : null;
  } catch {
    return null;
  }
}
export const folderOfSkill = id => {
  const all = plan();
  if (id.startsWith('own/')) return ownDir(parse(id).name);
  for (const p of all)
    for (const row of p.rows) {
      const about = describe(row);
      if ((row.skill?.ref ?? localId(p.target.id, row.name)) === id && about.path && skillAt(about.path)) return real(about.path);
    }
  for (const [group, folders] of Object.entries(config.shown ?? {}))
    for (const dir of folders.map(shownFolder))
      for (const name of names(dir)) if (localId(group, name) === id) return path.join(dir, name);
  return id.includes('@') ? cached(id) : null;
};

// Folders another program looks after: shown, never changed. A path is counted from the library or from the home folder.
const shownFolder = f => path.resolve(LIB, f.replace(/^~(?=\/)/, USER));
function shownOnly(group, folders, add) {
  const rows = folders.flatMap(f => {
    const dir = shownFolder(f);
    return names(dir).filter(n => skillAt(path.join(dir, n))).map(name => ({ id: localId(group, name), name, dir: path.join(dir, name), code: 'local', state: '', todo: null, stop: false, warn: false, packs: [], seen: {} }));
  });
  for (const r of rows) add(r.id, r.name, 'project', r.dir, { project: group });
  return { id: group, title: group, path: folders.join(', '), exists: true, manage: false, shown: true, parent: null, includes: null, use: [], want: [], git: null, rows };
}
