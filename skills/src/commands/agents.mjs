// agents: спрашивает самих агентов, какие скиллы они видят, и сверяет с тем, что стоит.
import { ask, title } from '../clients.mjs';
import { AGENTS } from '../config.mjs';
import { skillAt, temporaryDir } from '../files.mjs';
import { targets } from '../packs.mjs';
import { table } from '../print.mjs';
import { details } from '../skill-file.mjs';
import { msg } from '../texts.mjs';
import { report } from './status.mjs';

export async function agents(only) {
  const { places, rows } = await look(only);
  let clean = true;
  for (const place of places) {
    const answers = rows.filter(r => r.place === place.id);
    console.log(`\n${place.label}  ${msg.expectedVisible()}: ${place.skills.length}`);
    table(answers.map(r => [title(r.agent), answer(r)]));
    if (!place.untouched && answers.some(r => r.error || r.missing.length || r.twice.length)) clean = false;
  }
  if (rows.every(r => r.absent)) {
    console.log(msg.noAgents());
    process.exitCode = 1;
    return;
  }
  const skipped = [
    ...new Set(places.flatMap(p => rows.filter(r => r.place === p.id && r.absent).map(r => title(r.agent)))),
  ];
  const rest = skipped.length ? msg.notCheckedAgents(skipped.join(', ')) : '';
  console.log(`\n${clean ? msg.agentsSeeAll() + rest : msg.agentsDiffer()}`);
  if (!clean) process.exitCode = 1;
}

function answer(row) {
  if (row.absent) return msg.agentAbsent();
  if (row.error) return msg.agentError(row.error);
  const parts = [msg.sees(row.seen) + (row.folders ? msg.byFolders() : '')];
  if (row.manual.length) parts.push(msg.byNameOnly(row.manual.length));
  if (row.missing.length) parts.push(msg.doesNotSee(row.missing.join(', ')));
  if (row.twice.length) parts.push(msg.seesTwice(row.twice.join(', ')));
  return parts.join('; ');
}

export async function look(only) {
  const chosen = new Set(targets(only).map(t => t.id));
  const present = report().targets.filter(t => t.exists);
  const global = present.find(t => t.id === 'global');
  // Глобальные проверяем в пустой папке, чтобы не примешались скиллы проекта.
  const empty = temporaryDir('skills-empty-');
  const places = present
    .filter(t => chosen.has(t.id))
    .map(t => ({
      id: t.id,
      label: t.label,
      untouched: t.untouched,
      root: t === global ? empty : t.root,
      skills: [...new Map([...installed(global), ...installed(t)].map(s => [s.name, s])).values()],
    }));
  return { places, rows: await ask(AGENTS, places) };
}

function installed(target) {
  return target.skills
    .filter(s => s.path && skillAt(s.path))
    .map(s => {
      const { claude, codex } = details(s.path).manual;
      return { name: s.name, manual: claude || codex, seen: s.seen };
    });
}
