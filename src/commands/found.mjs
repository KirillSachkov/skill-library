// scan, keep: skills that the library does not know.
import { device, saveDevice, USER } from '../config.mjs';
import { fail } from '../errors.mjs';
import { inspect } from '../inspect.mjs';
import { count, L } from '../lang.mjs';
import { targets } from '../packs.mjs';
import { table } from '../print.mjs';
import { search } from '../search.mjs';

const skillsText = n => count(n, ['skill', 'skills'], ['скилл', 'скилла', 'скиллов']);
const again = () => L('Repeat with --apply', 'Повтори с --apply');

// Skills that other programs or the person put into the global folder. Those of connected projects are taken by sync.
const strangers = () => inspect(targets('global')[0]).filter(r => r.code === 'stranger');
export const found = () => strangers().filter(r => r.found).map(r => r.name);

export function sayFound(list) {
  console.log(`\n${L('Global skills the library does not have', 'Глобальные скиллы, которых нет в библиотеке')}: ${list.join(', ')}`);
  console.log(L('  Into the library: skl adopt global <skill>. Leave as they are: skl keep <skill>', '  В библиотеку: skl adopt global <скилл>. Оставить как есть: skl keep <скилл>'));
}

export async function scan([folder], on) {
  if (!folder && !on.all) {
    const list = found();
    return {
      data: { found: list },
      say() {
        if (list.length) sayFound(list);
        else console.log(L('Everything in the global folder is known to the library', 'Всё, что стоит глобально, библиотеке известно'));
        console.log(`\n${L('Look elsewhere: skl scan <folder>, the whole home folder: skl scan --all', 'Искать в другом месте: skl scan <папка>, вся домашняя папка: skl scan --all')}`);
      },
    };
  }
  const result = await search(folder ?? USER);
  return { data: result, say: () => saySearch(result) };
}

function saySearch(r) {
  const part = (title, rows, advice) => {
    if (!rows.length) return;
    console.log(`\n${title}`);
    table(rows);
    if (advice) console.log(`  ${advice}`);
  };
  const fresh = r.loose.filter(s => !s.have);
  const more = p => (p.copies.length ? L(`+ ${p.copies.length} more copies`, `+ ещё копий: ${p.copies.length}`) : '');
  part(L('Projects not in the library', 'Проекты не в библиотеке'), r.projects.filter(p => !p.id).map(p => [p.short, skillsText(p.skills.length), more(p)]), L('Connect: skl add <folder>', 'Подключить: skl add <папка>'));
  part(L('Skills outside projects', 'Скиллы вне проектов'), fresh.map(s => [s.name, s.places[0].short, s.places.length > 1 ? L(`+ ${s.places.length - 1} more`, `+ ещё ${s.places.length - 1}`) : '']), L('Into the library: skl adopt <folder>', 'В библиотеку: skl adopt <папка>'));
  part(L('Repositories with skills inside', 'Репозитории со скиллами внутри'), r.holders.map(h => [h.short, skillsText(h.count)]));
  part(L('Belong to programs, not touched', 'Принадлежат программам, не трогаем'), r.programs.map(p => [p.folder, skillsText(p.count)]));
  if (r.loose.length > fresh.length) console.log(`\n${L(`Also outside projects, but the library already has the same names: ${r.loose.length - fresh.length}`, `Ещё вне проектов, но такие имена в библиотеке уже есть: ${r.loose.length - fresh.length}`)}`);
  if (r.inner) console.log(L(`Drafts and copies inside connected projects: ${r.inner}`, `Черновики и копии внутри подключённых проектов: ${r.inner}`));
  const listed = r.projects.filter(p => p.id).length;
  console.log(`\n${L(`${r.folder}: ${r.folders} folders in ${r.seconds} s. Connected projects met: ${listed}`, `${r.folder}: папок ${r.folders} за ${r.seconds} с. Встретилось подключённых проектов: ${listed}`)}`);
}

// A global skill of another program stays as it is, and the library asks about it no more.
export function keep(names, on) {
  const there = strangers().map(r => r.name);
  const odd = names.find(n => !there.includes(n));
  if (odd) fail(L(`${odd} is not a global skill past the library`, `${odd} – не глобальный скилл мимо библиотеки`));
  const list = names.length ? names : found();
  if (!list.length) return { data: { kept: [] }, say: () => console.log(L('Nothing to decide', 'Решать нечего')) };
  if (on.apply) saveDevice({ kept: [...new Set([...(device.kept ?? []), ...list])].sort() });
  return { data: { kept: list }, say: () => console.log(`${list.join(', ')}: ${L('stay in the global folder, the library leaves them alone', 'останутся в глобальной папке, библиотека их не трогает')}${on.apply ? '' : `\n${again()}`}`) };
}
