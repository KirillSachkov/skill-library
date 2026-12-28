// Everything the panel shows, in one answer. Nothing here goes to the network.
import path from 'node:path';
import * as act from '../actions.mjs';
import { ALL, canAsk, limitOf, title } from '../clients.mjs';
import { AGENTS, config, device, LIB, lock, readJson, short } from '../config.mjs';
import { tightest, usage } from '../context.mjs';
import { findAgents, packageVersion, storage } from '../device.mjs';
import { bare, files, real, skillAt } from '../files.mjs';
import { ownFolder, readers } from '../folders.mjs';
import { canUndo, entries } from '../journal.mjs';
import { page } from '../github.mjs';
import { L, lang } from '../lang.mjs';
import { state as gitOfLibrary } from '../library-git.mjs';
import { GLOBAL, isPack, PACK, parse } from '../packs.mjs';
import { gitState, label, pathOf, plan, print } from '../plan.mjs';
import { standing } from '../publish.mjs';
import { describe } from '../report.mjs';
import { visible } from '../safe.mjs';
import { RULES, open as findings } from '../scan.mjs';
import { details, flaws } from '../skill-file.mjs';
import { authorOf, clashes, has, originOf, ownDir } from '../store.mjs';
import * as trash from '../trash.mjs';
import { shown } from '../updates.mjs';
import * as used from '../usage.mjs';

export const captions = () => {
  const data = readJson(path.join(LIB, 'captions.json'), {});
  // The first format kept captions under topics.
  return data.topics ? Object.assign({}, ...Object.values(data.topics)) : data;
};

// lean: for the tab in Herdr, without the parts that cost much and that it does not show.
export function state({ lean = false } = {}) {
  const places = plan();
  const words = bare(captions());
  const logs = used.remembered();
  const loads = logs && used.counter(logs);
  const loadsOf = new Map();
  const skills = new Map();
  const seen = {};

  const targets = places.map(p => {
    const { target: t } = p;
    const rows = p.rows.map(row => {
      const about = describe(row);
      // A copy of a skill that now stands above is still that skill.
      const id = row.skill?.ref ?? (row.code.startsWith('twin') ? t.above.get(row.name)?.ref : null) ?? null;
      const dir = about.path && skillAt(about.path) ? real(about.path) : null;
      const mine = loads?.row(t, row);
      if (mine && id) loadsOf.set(id, [...(loadsOf.get(id) ?? []), mine]);
      return { ...about, id, dir, usage: mine ? used.sum([mine]) : null, fp: row.todo ? print(p, row) : null, key: row.take?.key ?? null, rivals: t.rivals.get(row.name)?.map(s => ({ ref: s.ref, above: s.packs.has(GLOBAL) })) };
    });
    seen[t.id] = rows;
    const git = lean ? null : gitState(t);
    return {
      id: t.id,
      title: label(t),
      path: t.id === 'global' ? '~/.agents/skills' : pathOf(t),
      exists: p.exists,
      flat: t.flat,
      parent: t.parent ?? null,
      includes: t.includes ?? null,
      files: (t.id === 'global' ? device.copies : t.copies) ? 'copies' : 'links',
      edits: t.edits ?? 'ask',
      store: t.store === false ? 'no' : 'yes',
      packs: t.items.filter(isPack).map(i => i.slice(PACK.length)),
      want: [...t.want.values()].map(s => ({ ref: s.ref, packs: [...s.packs], by: s.by })),
      git: git && { branch: git.branch, dirty: git.dirty.length },
      rows,
    };
  });

  // Every skill of the library: its text, whose it is and what other texts it is connected with.
  for (const id of act.known()) {
    const { name, label: version } = parse(id);
    const dir = ownDir(id);
    const from = originOf(id)?.from ?? null;
    try {
      const d = details(dir);
      skills.set(id, {
        id,
        name,
        label: version,
        author: authorOf(id),
        // A version for one project remembers the common skill it was made from.
        base: from && !from.includes('/') && has(from) ? from : null,
        caption: words[name] ?? d.description,
        description: d.description,
        byName: Boolean(d.manual.claude),
        manual: d.manual,
        lines: d.text.split('\n').length,
        size: d.text.length,
        files: files(dir).length,
        flaws: flaws(dir, name),
        findings: findings(id, dir).map(titled),
        needs: config.needs?.[id] ?? [],
        neededBy: act.neededBy(id),
        only: config.only?.[id] ?? null,
        usage: loadsOf.has(id) ? used.sum(loadsOf.get(id)) : null,
      });
    } catch (e) {
      skills.set(id, { id, name, label: version, author: authorOf(id), base: null, caption: e.message, description: '', byName: false, manual: {}, lines: 0, size: 0, files: 0, flaws: e.message, findings: [], needs: [], neededBy: [], only: null, usage: null });
    }
  }

  for (const t of targets) {
    const list = [...(t.id === 'global' || t.flat ? [] : seen.global), ...t.rows].filter(r => r.dir && r.todo !== 'remove' && r.code !== 'aside');
    const visible = [...new Map(list.map(r => [r.name, r])).values()].map(r => ({ name: r.name, spared: r.spared, ...textOf(r, skills) }));
    // The agent of a flat folder lives elsewhere, its limit is not known here.
    t.chars = t.flat ? { agent: null, chars: 0, limit: null } : tightest(visible);
    t.byAgent = t.flat ? [] : AGENTS.map(id => usage(id, visible));
    t.count = visible.length;
  }
  // Global skills the library does not know, also links that lead nowhere.
  const strangers = seen.global.filter(r => r.found).map(r => ({ name: r.name, code: r.code, state: r.state, texts: r.texts ?? [], other: Boolean(r.other), path: r.dir ? short(r.dir) : r.path, description: r.dir ? textOf(r, skills).description : '' }));
  // Only now: the global rows are counted in every project.
  for (const t of targets) for (const r of t.rows) delete r.dir;

  const git = gitOfLibrary();
  const published = new Map(standing(Boolean(git?.own)).map(({ pack, ...far }) => [pack, far]));
  const common = {
    version: packageVersion(),
    lang: lang(),
    days: used.DAYS,
    library: { path: short(LIB), git },
    agents: AGENTS.map(aboutAgent),
    targets,
    skills: [...skills.values()].sort((a, b) => (a.name < b.name ? -1 : 1)),
    packs: Object.entries(config.packs).map(([id, p]) => ({ id, when: p.when ?? '', skills: p.skills, from: p.from ?? null, page: p.from ? page(p.from) : null, publish: published.get(id) ?? null })),
    updates: Object.entries(shown()).map(([id, u]) => ({ id, ...u, common: u.common ?? null, skills: u.skills.map(withTitles), ...(u.pack && { pack: { ...u.pack, added: u.pack.added.map(withTitles) } }) })),
    clashes: clashes().map(aboutClash),
  };
  if (lean) return common;

  const found = findAgents();
  const log = entries().filter(e => e.library === LIB).slice(-100).reverse();
  return {
    ...common,
    storage: storage(),
    window: device.window ?? null,
    logs: logs && used.sources(logs).map(a => ({ ...a, title: title(a.id) })),
    readers: readers().map(g => ({ id: g.id, title: g.agents.map(title).join(', ') })),
    others: ALL.filter(id => found.includes(id) && !AGENTS.includes(id)).map(aboutAgent),
    allAgents: ALL.filter(id => !AGENTS.includes(id)).map(id => ({ id, title: title(id) })),
    sources: Object.entries(lock.sources).map(([id, commit]) => ({ id, commit: commit.slice(0, 7), before: lock.before[id]?.slice(0, 7) ?? null })),
    strangers,
    closed: Object.entries(config.closed ?? {}).map(([name, why]) => ({ name, why })),
    trash: trash.list().map(e => ({ id: e.id, name: e.name, at: e.at, copy: Boolean(e.copy || e.local), target: e.target ?? null })),
    trashDays: trash.DAYS,
    log: log.map(e => ({ id: e.id, at: e.at, what: e.what, detail: e.detail, undone: Boolean(e.undone), canUndo: canUndo(e) })),
    rules: Object.values(RULES).map(([level, text]) => ({ level, title: text() })),
  };
}

// What the check has found, in words.
const titled = f => ({ ...f, file: visible(f.file), title: RULES[f.rule][1]() });
const withTitles = x => (x.findings ? { ...x, findings: x.findings.map(titled) } : x);

const texts = new Map();
function textOf(row, skills) {
  const known = ['ok', 'flawed'].includes(row.code) && skills.get(row.id);
  if (known) return { description: known.description, manual: known.manual };
  if (!texts.has(row.dir)) texts.set(row.dir, details(row.dir));
  return texts.get(row.dir);
}

function aboutAgent(id) {
  const own = level => ownFolder(id, level);
  const limit = limitOf(id, device.window);
  return { id, title: title(id), asked: canAsk(id), links: Boolean(own('global') || own('project')), global: `~/${own('global') ?? '.agents/skills'}`, project: own('project') ?? '.agents/skills', limit: limit?.chars ?? null };
}

// Two texts that a person has to finish: where they lie and which files wait.
export const aboutClash = c => ({ key: c.key, files: c.clash, path: short(c.dir), place: c.place?.target ?? null });
