// init, connect, use, leave, locate, pull, save, log, undo: the library and this computer.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { sync } from '../apply.mjs';
import { title } from '../clients.mjs';
import * as cfg from '../config.mjs';
import * as dev from '../device.mjs';
import { fail } from '../errors.mjs';
import * as journal from '../journal.mjs';
import { L } from '../lang.mjs';
import * as repo from '../library-git.mjs';
import { validate } from '../packs.mjs';
import { table } from '../print.mjs';

const again = () => L('Repeat with --apply', 'Повтори с --apply');
const list = value => value?.split(',').map(s => s.trim()).filter(Boolean);
const talk = () => process.stdin.isTTY && process.stdout.isTTY;
async function askLine(question) {
  const io = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await io.question(question)).trim();
  } finally {
    io.close();
  }
}

export async function init([folder], on) {
  if (cfg.device.library && fs.existsSync(cfg.device.library) && !folder)
    fail(L(`This computer already uses ${cfg.device.library}. Name a folder for another library`, `Этот компьютер уже использует ${cfg.device.library}. Для другой библиотеки назови папку`));
  let at = folder;
  if (!at && talk() && !on.apply) at = await askLine(L(`Folder for your library [${dev.defaultFolder()}]: `, `Папка для библиотеки [${dev.defaultFolder()}]: `));
  at = path.resolve((at || dev.defaultFolder()).replace(/^~(?=\/|$)/, cfg.USER));
  if (fs.existsSync(path.join(at, 'skills.json'))) return connect([at], on);
  const agents = dev.checkAgents(list(on.agents) ?? cfg.device.agents ?? dev.findAgents());
  const there = dev.standing();
  const data = { library: at, agents, standing: there };
  const about = () => {
    if (cfg.device.left) console.log(L(`This creates a new, empty library. To bring the former one back: skl connect ${cfg.wayBack()}\n`, `Это новая, пустая библиотека. Вернуть прежнюю: skl connect ${cfg.wayBack()}\n`));
    else if (cfg.device.library) console.log(L(`This creates a new, empty library. The former one was in ${cfg.device.library}; to bring it back: skl connect <repository>\n`, `Это новая, пустая библиотека. Прежняя была в ${cfg.device.library}; вернуть её: skl connect <репозиторий>\n`));
    console.log(`${L('Library', 'Библиотека')}: ${cfg.short(at)}\n${L('Agents', 'Агенты')}: ${agents.map(title).join(', ')}`);
    if (there.length) {
      console.log(L(`\nAlready installed globally, the program leaves them alone (${there.length}):`, `\nУже стоят глобально, программа их не трогает (${there.length}):`));
      table(there.map(s => [s.name, s.source ?? L('source unknown', 'источник неизвестен')]));
      console.log(L('  To take one: skl adopt global <skill>', '  Взять под управление: skl adopt global <скилл>'));
    }
  };
  let go = on.apply;
  if (!go && talk() && !on.json) {
    about();
    go = /^(y|yes|д|да|)$/i.test(await askLine(L('\nCreate? [Y/n] ', '\nСоздать? [Д/н] ')));
    if (!go) return { data, say() {} };
  }
  if (!go) return { data, say: () => (about(), console.log(`\n${again()}`)) };
  dev.create(at, agents);
  const answer = sync('global', { apply: true, concerns: (_, name) => name === 'skill-library' });
  return {
    code: answer.code,
    data: { ...data, applied: true },
    say() {
      if (on.apply) about();
      answer.say();
      console.log(L('\nNext: open a new chat with your agent and say “set up my skill library”.\nIt will connect your projects and sort the skills you have. To look yourself: skl ui', '\nДальше: открой новый чат с агентом и скажи «настрой библиотеку скиллов».\nОн подключит проекты и разберёт скиллы, которые уже есть. Посмотреть самому: skl ui'));
    },
  };
}

export function connect([where], on) {
  if (!where) fail(L('Name a repository or a folder: skl connect <repository or folder>', 'Назови репозиторий или папку: skl connect <репозиторий или папка>'));
  if (!on.apply) {
    const to = dev.isFolder(where) ? where : cfg.short(path.resolve(on.to ?? dev.defaultFolder()));
    const cloned = to === where ? '' : L(` It will be cloned into ${to}.`, ` Она ляжет в ${to}.`);
    return { data: { from: where, to }, say: () => console.log(`${L(`${where} becomes the library of this computer.${cloned} Only the global set will be installed`, `${where} станет библиотекой этого компьютера.${cloned} Поставится только глобальный набор`)}\n${again()}`) };
  }
  dev.connect(where, { to: on.to, agents: list(on.agents) });
  validate();
  const projects = dev.findProjects(list(on.projects) ?? []);
  cfg.saveDevice({ projects: { ...cfg.device.projects, ...projects.found } });
  const answer = sync('global', { apply: true });
  return { code: answer.code, data: { library: cfg.LIB, projects, ...answer.data }, say: () => (console.log(`${L('Library', 'Библиотека')}: ${cfg.short(cfg.LIB)}\n${L('Agents', 'Агенты')}: ${cfg.AGENTS.map(title).join(', ')}`), sayProjects(projects), answer.say()) };
}

function sayProjects({ found, several, absent }) {
  if (Object.keys(found).length) table(Object.entries(found).map(([n, at]) => [n, cfg.short(at)]));
  for (const [name, places] of Object.entries(several)) console.log(L(`  ${name}: several copies, choose one: skl locate ${name} <folder>\n    `, `  ${name}: несколько копий, выбери: skl locate ${name} <папка>\n    `) + places.map(cfg.short).join('\n    '));
  if (absent.length) console.log(L(`  Not found: ${absent.join(', ')}. Search in a folder: skl locate --projects ~/Work`, `  Не найдены: ${absent.join(', ')}. Искать в папке: skl locate --projects ~/Work`));
}

export function locate([name, folder], on) {
  if (name && on.skip) {
    cfg.saveDevice({ skip: [...new Set([...(cfg.device.skip ?? []), name])] });
    return { data: { skipped: name }, say: () => console.log(L(`${name} is not expected here`, `${name} здесь не нужен`)) };
  }
  if (name) {
    if (!folder) fail(L('skl locate <project> <folder>', 'skl locate <проект> <папка>'));
    dev.place(name, folder);
    return { data: { [name]: cfg.rootOf(name) }, say: () => console.log(`${name}: ${cfg.short(cfg.rootOf(name))}`) };
  }
  const projects = dev.findProjects(list(on.projects) ?? []);
  cfg.saveDevice({ projects: { ...cfg.device.projects, ...projects.found } });
  return { data: projects, say: () => sayProjects(projects) };
}

export function use([folder], on) {
  if (!folder) fail(L('Name the library folder: skl use <folder>', 'Назови папку библиотеки: skl use <папка>'));
  const at = path.resolve(folder);
  if (!on.apply) return { data: { library: at }, say: () => console.log(`${L(`${cfg.short(at)} becomes the library of this computer; an old format is converted`, `${cfg.short(at)} станет библиотекой этого компьютера; прежний формат будет переведён`)}\n${again()}`) };
  const converted = dev.move(at, list(on.agents));
  validate();
  const answer = sync(undefined, { follow: true });
  return { code: answer.code, data: { library: cfg.LIB, converted, ...answer.data }, say: () => (console.log(`${L('Library', 'Библиотека')}: ${cfg.short(cfg.LIB)}${converted ? L(' (converted to the new format)', ' (переведена в новый формат)') : ''}`), answer.say()) };
}

// Everything the library holds is in a repository elsewhere, so its folder may be deleted.
function saved() {
  const now = repo.state();
  return Boolean(now?.remote && !now.ahead && !now.dirty.length);
}

export function leave(_, on) {
  const links = dev.links();
  const data = { links: links.map(l => l.at), saved: saved() };
  const warn = () => data.saved || console.log(L('Do not delete the library folder yet: it holds what its repository does not. Save first: skl save', 'Папку библиотеки пока не удаляй: в ней есть то, чего нет в репозитории. Сначала сохрани: skl save'));
  if (!on.apply) return { data, say: () => (console.log(L(`${links.length} links become copies. The library folder and all skills stay`, `Ссылок станет копиями: ${links.length}. Папка библиотеки и все скиллы останутся`)), warn(), console.log(again())) };
  dev.leave();
  return { data, say: () => (console.log(L(`Done. The agents see the same skills, the program no longer manages them.\nTo bring the library back: skl connect ${cfg.wayBack()}`, `Готово. Агенты видят те же скиллы, программа ими больше не управляет.\nВернуть библиотеку: skl connect ${cfg.wayBack()}`)), warn()) };
}

export function pull() {
  const now = repo.pull();
  cfg.open();
  const answer = sync(undefined, { follow: true });
  return { code: answer.code, data: { git: now, ...answer.data }, say: () => (console.log(L('The library is up to date', 'Библиотека свежая')), answer.say()) };
}

export function save(_, on) {
  const now = repo.toSave();
  if (!on.apply)
    return { data: now, say: () => (now.dirty.length ? now.dirty.forEach(f => console.log(`  ${f}`)) : console.log(L('No changed files', 'Изменённых файлов нет')), console.log(`${now.remote ? L('Commit and push', 'Коммит и отправка') : L('Commit; there is no remote yet', 'Коммит; удалённого репозитория пока нет')}. ${again()}`)) };
  const after = repo.save(on.message ?? 'Update the skill library');
  return { data: after, say: () => console.log(L('Saved', 'Сохранено')) };
}

export function log([amount]) {
  const all = journal.entries().filter(e => e.library === cfg.LIB).slice(-(Number(amount) || 20)).reverse();
  return { data: all, say: () => (table(all.map(e => [e.id, e.at.slice(0, 16).replace('T', ' '), `${e.what} ${e.detail}`.trim(), e.undone ? L('undone', 'возвращено') : journal.canUndo(e) ? '' : '·']), ''), all.length || console.log(L('The journal is empty', 'Журнал пуст'))) };
}

export function undo([id], on) {
  const all = journal.entries();
  const entry = id ? all.find(e => e.id === Number(id)) : all.findLast(journal.canUndo);
  if (!entry) fail(L('Nothing to undo', 'Возвращать нечего'));
  if (!on.apply) return { data: entry, say: () => console.log(`${entry.id}  ${entry.what} ${entry.detail}\n${again()}`) };
  return journal.exclusive(() => {
    journal.undo(entry.id, 'skl');
    const answer = sync(undefined, { follow: true });
    return { code: answer.code, data: { undone: entry.id, ...answer.data }, say: () => (console.log(`${L('Undone', 'Возвращено')}: ${entry.what} ${entry.detail}`), answer.say()) };
  });
}
