// scan, keep, files: what lies past the library and how a project keeps its skills.
import { titleOf } from '../apply.mjs';
import { config, saveDevice, USER } from '../config.mjs';
import { fail } from '../errors.mjs';
import { count, L } from '../lang.mjs';
import * as locals from '../locals.mjs';
import { targetId, targets } from '../packs.mjs';
import { table } from '../print.mjs';
import { search } from '../search.mjs';
import { msg } from '../texts.mjs';
import { change } from './targets.mjs';

const skillsText = n => count(n, ['skill', 'skills'], ['скилл', 'скилла', 'скиллов']);
const again = () => L('Repeat with --apply', 'Повтори с --apply');

// Skills in agents' folders and in connected projects that nobody has decided about.
export const found = only =>
  targets(only)
    .filter(t => t.manage)
    .map(t => ({ id: t.id, title: titleOf(t.id), skills: locals.foundIn(t.id) }))
    .filter(t => t.skills.length);

export function sayFound(list) {
  console.log(`\n${L('Found past the library', 'Найдено мимо библиотеки')}`);
  table(list.map(t => [t.id, t.skills.join(', ')]));
  console.log(L('  Leave where it is: skl keep <target> [skill]. Into the library: skl adopt <target> <skill>. Delete: skl remove <target>:<skill>', '  Оставить на месте: skl keep <цель> [скилл]. В библиотеку: skl adopt <цель> <скилл>. Удалить: skl remove <цель>:<скилл>'));
}

export async function scan([folder], on) {
  if (!folder && !on.all) {
    const list = found();
    return {
      data: { found: list },
      say() {
        if (list.length) sayFound(list);
        else console.log(L('Everything in the agents’ folders and connected projects is known to the library', 'Всё, что стоит у агентов и в подключённых проектах, библиотеке известно'));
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

export function keep([only, ...names], on) {
  const id = only && (targetId(only) ?? fail(msg.noTarget(only, targets().map(t => t.id).join(', '))));
  if (!id) fail(L('Name a place: skl keep <target> [skill]...', 'Назови место: skl keep <цель> [скилл]...'));
  const there = locals.localsOf(id).map(r => r.name);
  const odd = names.find(n => !there.includes(n));
  if (odd) fail(L(`${id} has no skill ${odd} of its own`, `В ${id} нет своего скилла ${odd}`));
  const list = names.length ? names : locals.foundIn(id);
  if (!list.length) return { data: { target: id, skills: [] }, say: () => console.log(L('Nothing to record', 'Записывать нечего')) };
  const place = id === 'global' ? L('stay in the global folder', 'останутся в глобальной папке') : L(`live in ${titleOf(id)}`, `живут в «${titleOf(id)}»`);
  const answer = change({ on, what: list.join(', '), detail: place, goal: id, undo: id === 'global' ? false : undefined }, () => locals.keep(id, list));
  if (id === 'global' && on.apply) saveDevice();
  // Agents that did not see a skill of the project get it: the plan names them.
  return { ...answer, data: { target: id, skills: list, ...answer.data }, say: () => (console.log(`${list.join(', ')}: ${place}`), answer.data.changes ? answer.say() : on.apply || console.log(again())) };
}

// Links are smaller and never drift apart, copies work where Git writes no links.
export function filesOf([only, kind], on) {
  const id = only && targetId(only);
  if (!id || id === 'global' || !['links', 'copies'].includes(kind)) fail(L('skl files <project> links | copies', 'skl files <проект> links | copies'));
  const about = kind === 'copies' ? L('files in every agent folder', 'файлы в папке каждого агента') : L('links to .agents/skills', 'ссылки на .agents/skills');
  return change({ on, what: titleOf(id), detail: about, goal: id }, () => filesMode(id, kind === 'copies'));
}
export function filesMode(id, copies) {
  if (id === 'global') fail(L('Only a project keeps copies', 'Копии бывают только в проекте'));
  const open = locals.foundIn(id);
  if (copies && open.length) fail(L(`First decide about: ${open.join(', ')} (skl keep ${id})`, `Сначала реши про: ${open.join(', ')} (skl keep ${id})`));
  if (copies) config.projects[id].copies = true;
  else delete config.projects[id].copies;
}
