// status: что стоит и что расходится со skills.json.
import fs from 'node:fs';
import { AGENTS, config, lock } from '../config.mjs';
import { skillAt } from '../files.mjs';
import { inspect } from '../inspect.mjs';
import { lang } from '../lang.mjs';
import { targets } from '../packs.mjs';
import { advise, gitNote, label, table, untouched } from '../print.mjs';
import { msg } from '../texts.mjs';

const differs = row => row.todo || row.stop || row.warn;

export function status(only, { json, check }) {
  const clean = json ? printJson(only) : printText(only);
  if (check && !clean) process.exitCode = 1;
}

function printJson(only) {
  const data = report(only);
  console.log(JSON.stringify(data, null, 2));
  return !data.targets.some(t => !t.untouched && t.skills.some(differs));
}

function printText(only) {
  let clean = true;
  const absent = [];
  for (const t of targets(only)) {
    console.log(`\n${label(t)}  ${t.items.join(', ') || msg.empty()}`);
    if (!fs.existsSync(t.root)) {
      console.log(`  ${msg.projectAbsent()}`);
      absent.push(label(t));
      continue;
    }
    const rows = inspect(t);
    table(rows.map(r => [r.name, r.owners?.map(o => o.label).join(' + ') || (r.skill?.ref.replace(/@.*/, '') ?? '–'), r.state]));
    if (untouched(t)) continue;
    advise(rows);
    const note = gitNote(t);
    if (note) console.log(`  Git: ${note}`);
    if (rows.some(differs)) clean = false;
  }
  const rest = absent.length ? msg.notCheckedProjects(absent.join(', ')) : '';
  console.log(`\n${clean ? msg.allMatches() + rest : msg.differences()}`);
  return clean;
}

// Те же данные для программ и для карты.
export function report(only) {
  return {
    lang: lang(),
    agents: AGENTS,
    packs: config.packs ?? {},
    needs: config.needs ?? {},
    sources: lock.sources,
    targets: targets(only).map(t => {
      const exists = fs.existsSync(t.root);
      return {
        id: t.id,
        label: label(t),
        root: t.root,
        exists,
        items: t.items,
        untouched: untouched(t),
        skills: exists ? inspect(t).map(describe) : [],
      };
    }),
  };
}

function describe(row) {
  const { at, links = [] } = row;
  const sees = id => Boolean(at) && skillAt(links.find(l => l.agent === id)?.at ?? at);
  return {
    owners: row.owners,
    advice: row.advice ?? null,
    name: row.name,
    ref: row.skill?.ref ?? null,
    packs: [...(row.skill?.packs ?? [])],
    code: row.code,
    state: row.state,
    todo: row.todo,
    stop: Boolean(row.stop),
    warn: Boolean(row.warn),
    path: at ? ([at, ...links.map(l => l.at)].find(skillAt) ?? at) : null,
    seen: Object.fromEntries(AGENTS.map(id => [id, sees(id)])),
  };
}
