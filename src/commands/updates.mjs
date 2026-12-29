// update: what authors changed, or the common skill of a version, then exactly what was shown is taken.
import { lock, short } from '../config.mjs';
import { fail } from '../errors.mjs';
import { decide, exclusive } from '../journal.mjs';
import { L } from '../lang.mjs';
import { sayFindings } from '../print.mjs';
import { isCalled } from '../safe.mjs';
import { msg } from '../texts.mjs';
import * as updates from '../updates.mjs';

const github = (source, a, b) => (source.includes('://') ? null : `https://github.com/${source}/compare/${a}...${b}`);

export function update([source], on) {
  if (on.skip) {
    if (!source) fail(msg.nameSource());
    exclusive(() => decide({ what: source, detail: L('version skipped', 'версия пропущена') }, () => updates.skip(source)));
    return { data: { skipped: source }, say: () => console.log(L('Hidden until the next version', 'Скрыта до следующей версии')) };
  }
  if (on.apply) {
    const { result } = exclusive(() => decide({ what: L('Update', 'Обновление'), detail: source ?? (({ ids }) => ids.join(', ')) }, () => updates.accept(source, on.new)));
    return {
      code: result.clash.length || (on.new && result.packs.some(p => p.added.length)) ? 1 : 0,
      data: { accepted: result.ids, clash: result.clash, packs: result.packs },
      say() {
        console.log(L(`Versions accepted: ${result.ids.join(', ')}. To place them in projects: skl sync`, `Версии приняты: ${result.ids.join(', ')}. Разложить по проектам: skl sync`));
        for (const c of result.clash) console.log(msg.clash(c.key, c.files.join(', '), short(c.dir)));
        result.packs.forEach(sayFollowed);
      },
    };
  }
  const { list, failed } = updates.look(source, on.back);
  return {
    data: { updates: list, failed },
    say() {
      for (const s of Object.keys(lock.sources)) if (!list[s] && (!source || isCalled(s, source)) && !failed.some(f => f.source === s)) console.log(`${s}: ${msg.noNewVersions()}`);
      for (const f of failed) console.log(`${f.source}: ${f.why}`);
      for (const [name, u] of Object.entries(list)) {
        console.log(u.common ? `\n${name}: ${L(`${u.common} has changed`, `изменился ${u.common}`)}` : `\n${name}: ${u.from.slice(0, 8)} → ${u.to.slice(0, 8)}`);
        if (!u.common && github(name, u.from, u.to)) console.log(`  ${github(name, u.from, u.to)}`);
        if (u.lost) console.log(`  ${L(`The text it was made from is not kept, so it is compared with ${u.common} whole`, `Текст, с которого она началась, не сохранился, поэтому она сравнивается с ${u.common} целиком`)}`);
        const { pack } = u;
        for (const s of u.skills) {
          console.log(`  ${s.name}: ${s.gone ? msg.authorRemoved() : s.patch.map(p => p.file).join(', ')}${s.left ? ` (${L('left the pack', 'вышел из пака')})` : ''}`);
          if (s.edited) console.log(`    ${s.clash.length ? L(`you changed the same lines: ${s.clash.join(', ')}. You will finish the text by hand`, `ты менял те же строки: ${s.clash.join(', ')}. Текст закончишь вручную`) : L('your changes stay, both texts fit together', 'твои правки останутся, оба текста складываются')}`);
          if (s.findings) sayFindings(s.findings, '    ');
        }
        const added = u.added.filter(n => !pack?.added.some(s => s.name === n));
        if (added.length) console.log(`  ${L('New from the author', 'Новые у автора')}: ${added.join(', ')}`);
        if (pack) sayNews(pack);
      }
      if (Object.keys(list).length) console.log(`\n${L('To accept these versions: skl update --apply. To hide one: skl update <source> --skip', 'Принять эти версии: skl update --apply. Скрыть: skl update <источник> --skip')}`);
      if (Object.values(list).some(u => u.pack?.added.length)) console.log(L('To take the new skills of the packs too: skl update --apply --new', 'Взять и новые скиллы паков: skl update --apply --new'));
    },
  };
}

// What has changed in a pack besides the texts.
function sayNews({ name, flaw, when, added, gone, needs }) {
  console.log(`  ${L(`Pack ${name}`, `Пак ${name}`)}`);
  if (flaw) console.log(`    ${flaw}. ${L('Its composition stays as you have it', 'Состав останется таким, как у тебя')}`);
  if (when) console.log(`    ${L('now it is for', 'теперь он для случая')}: ${when}`);
  for (const s of added) {
    console.log(`    + ${s.name}  ${s.description.slice(0, 100)}`);
    if (s.needs.length) console.log(`      ${L('needs', 'не работает без')} ${s.needs.join(', ')}`);
    if (s.neededBy.length) console.log(`      ${L(`${s.neededBy.join(', ')} will not work without it`, `без него не заработает: ${s.neededBy.join(', ')}`)}`);
    sayFindings(s.findings, '      ');
  }
  for (const s of gone) console.log(`    – ${s.name}: ${L('no longer in the pack of the author, yours keeps it until you drop it', 'у автора в паке его больше нет, у тебя останется, пока не уберёшь')}`);
  for (const n of needs) console.log(`    ${n.on ? L(`${n.name} now needs ${n.need}`, `${n.name} теперь не работает без ${n.need}`) : L(`${n.name} no longer needs ${n.need}`, `${n.name} теперь работает и без ${n.need}`)}`);
}

// What was taken, and the exact commands for what still waits for the person.
function sayFollowed({ name, flaw, joined, added, gone }) {
  const list = (title, items) => items.length && console.log(`\n${title}\n${items.map(s => `  ${s.command}`).join('\n')}`);
  if (flaw) console.log(`\n${L(`Pack ${name}`, `Пак ${name}`)}: ${flaw}. ${L('Its composition stays as you have it', 'Состав остался таким, как у тебя')}`);
  if (joined.length) console.log(`\n${L(`New in the pack ${name}`, `Новые в паке ${name}`)}: ${joined.join(', ')}`);
  list(L(`The author has added to the pack ${name}. To take a skill`, `Автор добавил в пак ${name}. Взять скилл`), added.filter(s => !s.stopped));
  list(L(`New in the pack ${name}, stopped by the check. Read it first: skl get <address>. To take it anyway`, `Новое в паке ${name}, остановлено проверкой. Сначала прочитай: skl get <адрес>. Взять всё равно`), added.filter(s => s.stopped));
  list(L(`The author has taken out of the pack ${name}, yours keeps it. To take it out here too`, `Автор убрал из пака ${name}, у тебя осталось. Убрать и здесь`), gone);
}
