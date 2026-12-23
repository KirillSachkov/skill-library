// update: what authors changed, then exactly the shown version is accepted.
import { lock } from '../config.mjs';
import { fail } from '../errors.mjs';
import { decide, exclusive } from '../journal.mjs';
import { L } from '../lang.mjs';
import { msg } from '../texts.mjs';
import * as updates from '../updates.mjs';
import { sayFindings } from './skills.mjs';

const github = (source, a, b) => (source.includes('://') ? null : `https://github.com/${source}/compare/${a}...${b}`);

export function update([source], on) {
  if (on.apply) {
    const { result } = exclusive(() => decide({ what: L('Update', 'Обновление'), detail: source ?? '' }, () => updates.accept(source)));
    return { data: { accepted: result }, say: () => console.log(L(`Versions accepted: ${result.join(', ')}. To place them in projects: skl sync`, `Версии приняты: ${result.join(', ')}. Разложить по проектам: skl sync`)) };
  }
  if (on.skip) {
    if (!source) fail(msg.nameSource());
    exclusive(() => decide({ what: source, detail: L('version skipped', 'версия пропущена') }, () => updates.skip(source)));
    return { data: { skipped: source }, say: () => console.log(L('Hidden until the next version', 'Скрыта до следующей версии')) };
  }
  const { list, failed } = updates.look(source, on.back);
  return {
    data: { updates: list, failed },
    say() {
      for (const s of Object.keys(lock.sources)) if (!list[s] && (!source || s === source) && !failed.some(f => f.source === s)) console.log(`${s}: ${msg.noNewVersions()}`);
      for (const f of failed) console.log(`${f.source}: ${f.why}`);
      for (const [name, u] of Object.entries(list)) {
        console.log(`\n${name}: ${u.from.slice(0, 8)} → ${u.to.slice(0, 8)}`);
        if (github(name, u.from, u.to)) console.log(`  ${github(name, u.from, u.to)}`);
        for (const s of u.skills) {
          console.log(`  ${s.name}: ${s.gone ? msg.authorRemoved() : s.patch.map(p => p.file).join(', ')}`);
          if (s.findings) sayFindings(s.findings, '    ');
        }
        if (u.added.length) console.log(`  ${L('New from the author', 'Новые у автора')}: ${u.added.join(', ')}`);
      }
      if (Object.keys(list).length) console.log(`\n${L('To accept these versions: skl update --apply. To hide one: skl update <source> --skip', 'Принять эти версии: skl update --apply. Скрыть: skl update <источник> --skip')}`);
    },
  };
}
