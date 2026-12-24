// scan, keep: skills that the library does not know, and what to decide about each.
import { ADVICE, census } from '../census.mjs';
import { device, saveDevice, USER } from '../config.mjs';
import { fail } from '../errors.mjs';
import { inspect, PAST } from '../inspect.mjs';
import { count, L } from '../lang.mjs';
import { targets } from '../packs.mjs';
import { plan } from '../plan.mjs';
import { table } from '../print.mjs';
import { search } from '../search.mjs';
import { DAYS, readLogs } from './usage.mjs';

const skillsText = n => count(n, ['skill', 'skills'], ['скилл', 'скилла', 'скиллов']);
const again = () => L('Repeat with --apply', 'Повтори с --apply');

// Skills that other programs or the person put into the global folder. Those of connected projects are taken by sync.
const strangers = () => inspect(targets('global')[0]).filter(r => PAST.includes(r.code));
export const found = () => strangers().filter(r => r.found).map(r => r.name);

export function sayFound(list) {
  console.log(`\n${L('Global skills the library does not have', 'Глобальные скиллы, которых нет в библиотеке')}: ${list.join(', ')}`);
  console.log(L('  Into the library: skl adopt global <skill>. Leave as they are: skl keep <skill>', '  В библиотеку: skl adopt global <скилл>. Оставить как есть: skl keep <скилл>'));
  console.log(L('  Where each is used and what to do with it: skl scan', '  Где каждый используется и что с ним делать: skl scan'));
}

export async function scan([folder], on) {
  const logs = await readLogs(on);
  if (!folder && !on.all) {
    const list = found();
    const all = census(plan(), logs);
    return {
      data: { found: list, ...all },
      say() {
        sayCensus(all);
        if (!list.length) console.log(L('Everything in the global folder is known to the library', 'Всё, что стоит глобально, библиотеке известно'));
        console.log(`\n${L('Look elsewhere: skl scan <folder>, the whole home folder: skl scan --all', 'Искать в другом месте: skl scan <папка>, вся домашняя папка: skl scan --all')}`);
      },
    };
  }
  const result = await search(folder ?? USER);
  const { copies, ...disk } = result;
  const all = census(plan(), logs, copies);
  return { data: { ...disk, ...all }, say: () => (saySearch(disk), sayCensus(all)) };
}

// The question to decide, and the command for each answer.
const QUESTIONS = {
  'dead-link': () => [L('Links that lead nowhere: take them away', 'Ссылки в никуда: убрать'), 'skl drop global <…>'],
  choose: () => [L('Agents have different texts in one place: choose one', 'У агентов в одном месте разные тексты: выбрать один'), 'skl adopt <…> --from …'],
  compare: () => [L('Different texts in different places: one skill for everybody, or versions of projects?', 'В разных местах разные тексты: один скилл на всех или версии проектов?'), 'skl settle <…> --keep all | here'],
  twin: () => [L('Stands both globally and in projects: one of them is enough', 'Стоит и глобально, и в проектах: хватит одного'), 'skl adopt global <…>, skl drop global <…>'],
  aside: () => [L('Lie in a folder of one agent: move to the common one', 'Лежат в папке одного агента: переложить в общую'), 'skl adopt <…>'],
  idle: () => [L(`Nobody called them for ${DAYS} days: are they needed?`, `Никто не звал ${DAYS} дней: нужны ли они?`), 'skl drop global <…>, skl adopt global <…>'],
  move: () => [L('Stand globally, but are called only in one or two projects: move there?', 'Стоят глобально, а звали их только в одном-двух проектах: перенести туда?'), 'skl drop global <…> --to …'],
  global: () => [L('Called in different places: leave them global', 'Звали в разных местах: оставить глобально'), 'skl adopt global <…>'],
  ask: () => [L('Global: needed everywhere or only in some projects?', 'Глобальные: нужны везде или только некоторым проектам?'), 'skl adopt global <…>, skl drop global <…> --to …'],
  shared: () => [L('The same text in several projects: one skill', 'Один текст в нескольких проектах: это один скилл'), 'skl add <…>, skl sync'],
  project: () => [L('Of one project: stay there, the library takes a copy', 'Нужны одному проекту: останутся в нём, библиотека возьмёт копию'), 'skl add <…>, skl sync'],
  loose: () => [L('Lie outside projects: take them if you need them', 'Лежат вне проектов: забрать, если нужны'), 'skl adopt <…>'],
};
const placeText = c => [c.kind === 'global' ? L('global', 'глобально') : c.title, c.folder && `(${c.folder})`].filter(Boolean).join(' ');
// Places with one text stand together, ≠ divides different texts.
const placesText = s => {
  const groups = new Map();
  for (const c of s.copies) groups.set(c.text, [...(groups.get(c.text) ?? []), placeText(c)]);
  return [...groups.values()].map(list => (list.length > 4 ? [...list.slice(0, 3), L(`${list.length - 3} more`, `ещё ${list.length - 3}`)] : list).join(', ')).join(' ≠ ');
};
const callsText = ({ usage: u }) =>
  !u || u.state === 'unknown'
    ? ''
    : u.state === 'unused'
      ? L('not called', 'не звали')
      : `${L(`called ${u.count}`, `звали ${u.count}`)}${u.from.length ? `: ${u.from.slice(0, 3).map(f => `${f.place} ${f.count}`).join(', ')}${u.from.length > 3 ? '…' : ''}` : ''}`;
function sayCensus({ skills, settled }) {
  for (const code of ADVICE) {
    const list = skills.filter(s => s.advice === code);
    if (!list.length) continue;
    const [question, commands] = QUESTIONS[code]();
    console.log(`\n${question}`);
    table(list.map(s => [s.name, placesText(s), callsText(s)]));
    console.log(`  → ${commands.replaceAll('<…>', L('<place> <skill>', '<место> <скилл>')).replaceAll(L('global <place> ', 'global <место> '), 'global ')}`);
  }
  if (settled) console.log(`\n${L(`In the library and in order: ${skillsText(settled)}`, `В библиотеке и в порядке: ${skillsText(settled)}`)}`);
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
