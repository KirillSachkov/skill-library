// Common parts of the answers in the terminal.
import { bare } from './files.mjs';
import { count, L } from './lang.mjs';
import { visible } from './safe.mjs';
import { RULES } from './scan.mjs';
import { states } from './texts.mjs';

export function table(rows, indent = '  ') {
  if (!rows.length) return;
  const width = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length)));
  for (const r of rows)
    console.log(
      indent +
        r
          .map((c, i) => String(c).padEnd(width[i]))
          .join('  ')
          .trimEnd(),
    );
}

// One piece of advice for all skills it suits.
export function advise(rows) {
  for (const advice of new Set(rows.map(r => r.advice).filter(Boolean))) {
    const same = rows.filter(r => r.advice === advice).map(r => r.name);
    const text = same.length === 1 ? advice.replace(/<имя>|<name>/g, same[0]) : advice;
    console.log(`  → ${same.join(', ')}: ${text}`);
  }
}

export function sayFindings(findings, indent = '  ') {
  for (const f of findings) {
    const mark = f.level === 'stop' ? L('STOP', 'СТОП') : L('look', 'посмотри');
    console.log(`${indent}${mark}: ${RULES[f.rule][1]()} – ${visible(f.file)}${f.line ? `:${f.line}` : ''}\n${indent}    ${f.text}`);
  }
}

// What look() of install.mjs has found: the skills of a repository or a folder, and the pack they make.
// keys: the names the skills get in the library when a name is taken there.
export function sayRepository({ source, commit, pack, flaw, skills, broken = [] }, keys = bare({})) {
  if (source) console.log(`${source}  ${commit.slice(0, 8)}  ${count(skills.length, ['skill', 'skills'], ['скилл', 'скилла', 'скиллов'])}`);
  if (pack) console.log(`${L(`Pack ${pack.name}`, `Пак ${pack.name}`)}${pack.when && `: ${pack.when}`}`);
  if (flaw) console.log(`  ${flaw}`);
  for (const s of skills) {
    console.log(`  ${s.name}${s.have ? L('  (in the library)', '  (уже в библиотеке)') : ''}  ${s.description.slice(0, 100)}`);
    if (keys[s.name] && keys[s.name] !== s.name) console.log(`    ${L(`another ${s.name} is in the library already, so this one comes as ${keys[s.name]}`, `другой ${s.name} уже есть в библиотеке, поэтому этот придёт как ${keys[s.name]}`)}`);
    if (pack?.needs[s.name]?.length) console.log(`    ${L('needs', 'не работает без')} ${pack.needs[s.name].join(', ')}`);
    if (pack && !pack.skills.includes(s.name)) console.log(`    ${L('lies beside the pack, take it by its address', 'лежит рядом с паком, берётся по своему адресу')}`);
    if (s.flaws) console.log(`    ${states.flawed(s.flaws)}`);
    sayFindings(s.findings, '    ');
  }
  for (const b of broken) console.log(`  ${b.name}: ${b.why}`);
}
