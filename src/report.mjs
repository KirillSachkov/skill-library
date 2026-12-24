// What stands where, as data: for status --json, for the question to the agents and for the panel.
import { AGENTS, config, lock } from './config.mjs';
import { skillAt } from './files.mjs';
import { lang } from './lang.mjs';
import { label, pathOf, plan } from './plan.mjs';

export function report(only, options) {
  return {
    lang: lang(),
    agents: AGENTS,
    packs: config.packs,
    needs: config.needs ?? {},
    sources: lock.sources,
    targets: plan(only, options).map(({ target: t, exists, rows }) => ({
      id: t.id,
      label: label(t),
      root: t.root,
      path: pathOf(t),
      exists,
      items: t.items,
      flat: Boolean(t.flat),
      skills: rows.map(describe),
    })),
  };
}

export function describe(row) {
  const { at, links = [], aside = [] } = row;
  const sees = id => Boolean(at) && (skillAt(links.find(l => l.agent === id)?.at ?? at) || aside.some(a => a.agent === id));
  return {
    owners: row.owners,
    advice: row.advice ?? null,
    ...(row.texts && { texts: row.texts, other: Boolean(row.other) }),
    name: row.name,
    ref: row.skill?.ref ?? null,
    packs: [...(row.skill?.packs ?? [])],
    code: row.code,
    ...(row.by && { by: row.by }),
    state: row.state,
    todo: row.todo,
    stop: Boolean(row.stop),
    warn: Boolean(row.warn),
    local: Boolean(row.local),
    found: Boolean(row.found),
    path: at ? ([at, ...links.map(l => l.at), ...aside.map(a => a.at)].find(skillAt) ?? at) : null,
    seen: Object.fromEntries(AGENTS.map(id => [id, sees(id)])),
    ...(row.meant && { spared: AGENTS.filter(id => !row.meant(id)) }),
  };
}
