// The command line: names, options and their help live in one table.
import fs from 'node:fs';
import path from 'node:path';
import * as library from './commands/library.mjs';
import * as found from './commands/found.mjs';
import { pack } from './commands/packs.mjs';
import * as skills from './commands/skills.mjs';
import * as targets from './commands/targets.mjs';
import { update } from './commands/updates.mjs';
import { usage } from './commands/usage.mjs';
import { herdr } from './commands/herdr.mjs';
import * as cfg from './config.mjs';
import { PACKAGE, packageVersion, refreshOwnSkill } from './device.mjs';
import { fail } from './errors.mjs';
import { exclusive } from './journal.mjs';
import { L, setLang } from './lang.mjs';
import { validate } from './packs.mjs';
import * as program from './commands/program.mjs';
import { json, printable } from './safe.mjs';
import { ui } from './panel/server.mjs';

// options: flag → true for a switch, or a word for a value. free: works without a library.
const ON = { apply: true };
const COMMANDS = {
  init: { run: library.init, free: true, options: { ...ON, agents: 'a,b' }, use: '[folder]', about: () => L('create your library on this computer', 'создать библиотеку на этом компьютере') },
  connect: { run: library.connect, free: true, options: { ...ON, to: 'folder', agents: 'a,b', projects: 'folder' }, use: '[repository|folder]', about: () => L('use a library that already exists; bring back the one you left', 'подключить готовую библиотеку или вернуть отключённую') },
  use: { run: library.use, free: true, options: { ...ON, agents: 'a,b' }, use: '[folder]', about: () => L('the library moved or has an old format', 'библиотека переехала или в прежнем формате') },
  locate: { run: library.locate, options: { projects: 'folder', skip: true }, use: '[project folder]', about: () => L('where projects are on this computer', 'где лежат проекты на этом компьютере') },
  leave: { run: library.leave, free: true, options: ON, use: '', about: () => L('disconnect the library, skills stay', 'отключить библиотеку, скиллы останутся') },
  doctor: { run: program.doctor, free: true, options: ON, use: '', about: () => L('what is where, what is wrong and what repairs it; --apply takes passwords out of addresses', 'что где лежит, что не так и чем исправить; --apply убирает пароли из адресов') },
  upgrade: { run: program.upgrade, free: true, options: ON, use: '', about: () => L('update the program', 'обновить программу') },
  uninstall: { run: program.uninstall, free: true, options: ON, use: '', about: () => L('leave and remove the program, skills stay', 'отключить и удалить программу, скиллы останутся') },
  ui: { run: ui, options: { port: 'number', 'no-open': true }, use: '[page]', about: () => L('open the panel in the browser, at once on a page: packs/name', 'открыть панель в браузере, можно сразу на странице: packs/имя') },
  herdr: { run: herdr, options: ON, use: '[off]', about: () => L('a Skills tab in the window of Herdr, with herdr-kit', 'вкладка «Скиллы» в окне Herdr, где стоит herdr-kit') },
  status: { run: targets.status, options: { check: true }, use: '[target]', about: () => L('what is installed and what differs', 'что стоит и что расходится') },
  usage: { run: usage, options: {}, use: '[target]', about: () => L('how often each skill is loaded and which are not used', 'как часто загружают каждый скилл и какие не используются') },
  sync: { run: targets.runSync, options: { ...ON, only: 'a,b', at: 'folder' }, use: '[target]', about: () => L('bring folders to what is written', 'привести папки к записанному') },
  add: { run: targets.add, options: { ...ON, name: 'name', as: 'pack name', flat: true, accept: true }, use: '<target> [pack|skill|owner/repo]...', about: () => L("install; owner/repo is somebody's whole pack, a new project is named by its folder", 'поставить; owner/repo – чужой пак целиком, новый проект назови его папкой') },
  drop: { run: targets.drop, options: { ...ON, to: 'a,b', from: 'folder' }, use: '<target> <pack|skill>...', about: () => L('take away; --to moves to projects', 'убрать; --to переносит в проекты') },
  settle: { run: targets.settle, options: { ...ON, keep: 'all|here|library', from: 'folder' }, use: '<target> <skill>', about: () => L('a project changed a skill: for all, for it alone, or take the library text', 'проект изменил скилл: для всех, только здесь или вернуть текст библиотеки') },
  variant: { run: targets.variant, options: ON, use: '<skill> <project|public>', about: () => L('a version of the skill for one project or for published packs', 'своя версия скилла для одного проекта или для опубликованных паков') },
  resolve: { run: targets.resolve, options: ON, use: '[skill]', about: () => L('take a text merged by hand', 'принять текст, слитый вручную') },
  set: { run: targets.set, options: ON, use: '<project|global> <option> <value>', about: () => L('files links|copies, edits ask|take|leave, store yes|no', 'files links|copies, edits ask|take|leave, store yes|no') },
  forget: { run: targets.forget, options: { ...ON, remove: true }, use: '<project>', about: () => L('stop managing a project', 'снять проект с управления') },
  agents: { run: targets.agents, options: { ...ON, all: true }, use: '[target] | add|drop <agent>', about: () => L('ask the agents what they see', 'спросить агентов, что они видят') },
  scan: { run: found.scan, options: { all: true }, use: '[folder]', about: () => L('what to decide about skills past the library: where they stand, which differ, which are called; a folder or --all looks deeper', 'что решить о скиллах мимо библиотеки: где стоят, чем отличаются, звали ли их; папка или --all – искать глубже') },
  keep: { run: found.keep, options: ON, use: '[skill]...', about: () => L('a global skill of another program stays as it is', 'глобальный скилл другой программы остаётся как есть') },
  find: { run: skills.find, free: true, options: {}, use: '<words>', about: () => L('search the skills.sh catalogue', 'искать в каталоге skills.sh') },
  get: { run: skills.get, options: { accept: true }, use: '<skill|repository>...', about: () => L('download, check and read before installing', 'скачать, проверить и прочитать до установки') },
  new: { run: skills.create, options: { ...ON, when: 'text', in: 'project' }, use: '<name>', about: () => L('create a skill; --in lists it for a project', 'создать скилл; --in запишет его проекту') },
  adopt: { run: skills.adopt, options: { ...ON, from: 'folder' }, use: '<target> <skill> | <folder>', about: () => L('take a skill into the library now', 'забрать скилл в библиотеку сейчас') },
  rename: { run: skills.rename, options: ON, use: '<old> <new>', about: () => L('rename a skill everywhere', 'переименовать скилл везде') },
  mode: { run: skills.mode, options: ON, use: '<skill>... auto|name', about: () => L('who starts it: the agent and you (auto) or only you (name)', 'кто запускает: агент и ты (auto) или только ты (name)') },
  only: { run: skills.only, options: ON, use: '<skill> <agent>... | all', about: () => L('which agents get the skill', 'каким агентам виден скилл') },
  remove: { run: skills.remove, options: ON, use: '<skill>', about: () => L('delete into the trash', 'удалить в корзину') },
  restore: { run: skills.restore, options: ON, use: '[skill]', about: () => L('the trash and the way back from it', 'корзина и возврат из неё') },
  check: { run: skills.check, options: { accept: true }, use: '[skill]...', about: () => L('look for dangerous places', 'искать опасные места') },
  update: { run: update, options: { ...ON, new: true, back: true, skip: true }, use: '[source|skill]', about: () => L('news from authors and from common skills; --new takes new skills of packs too', 'новое у авторов и в общих скиллах; --new берёт и новые скиллы паков') },
  pack: { run: pack, options: { ...ON, when: 'text', accept: true, remove: true, unpack: true, to: 'owner/repo', private: true, license: 'MIT|file', off: true, svg: 'file', dark: true, route: 'id' }, use: 'new|add|drop|edit|rename|delete|flow|publish <pack> [skill]...', about: () => L('sets of skills; flow shows their order of work, publish gives a pack a repository for others', 'наборы скиллов; flow показывает порядок их работы, publish – свой репозиторий пака для других') },
  pull: { run: library.pull, options: {}, use: '', about: () => L('fetch the library, if it has its own repository', 'забрать библиотеку, если у неё свой репозиторий') },
  save: { run: library.save, options: { ...ON, message: 'text', accept: true }, use: '', about: () => L('commit and push the library, then send the published packs that changed', 'сохранить библиотеку в Git и отправить изменившиеся опубликованные паки') },
  log: { run: library.log, options: {}, use: '[count]', about: () => L('what was done', 'что делалось') },
  undo: { run: library.undo, options: ON, use: '[number]', about: () => L('undo an operation', 'вернуть операцию') },
};
const COMMON = { json: true, library: 'folder', help: true };

function help() {
  const groups = [['init', 'connect', 'use', 'locate', 'doctor', 'upgrade', 'leave', 'uninstall'], ['ui', 'herdr', 'status', 'usage', 'sync', 'add', 'drop', 'variant', 'settle', 'resolve', 'set', 'forget', 'agents'], ['scan', 'keep', 'find', 'get', 'new', 'adopt', 'rename', 'mode', 'only', 'remove', 'restore', 'check', 'update', 'pack'], ['pull', 'save', 'log', 'undo']];
  const width = 66;
  const lines = groups.map(g => g.map(n => `  ${`skl ${n} ${COMMANDS[n].use}`.trim().padEnd(width)} ${COMMANDS[n].about()}`).join('\n'));
  return `${L('Skill Library – one folder with skills for every agent, project and computer.', 'Skill Library – одна папка со скиллами для всех агентов, проектов и компьютеров.')}

${lines.join('\n\n')}

${L(
    `Commands that write show the plan first; repeat with --apply to carry it out. --json answers for programs, --library <folder> takes another library.
Target: global, a project name or a folder. Skill: its name, name@version when the library has several, or owner/repo@name of its author. A minus excludes a skill from the project's packs: -name.
Exit code: 0 – done, 1 – there is a difference or a decision to make, 2 – error.`,
    `Команды, которые что-то пишут, сначала показывают план; выполнить – повторить с --apply. --json – ответ для программ, --library <папка> – другая библиотека.
Цель: global, имя проекта или папка. Скилл: имя, имя@версия, если их несколько, или владелец/репозиторий@имя у автора. Минус исключает скилл из паков проекта: -имя.
Код ответа: 0 – готово, 1 – есть расхождение или нужно решение, 2 – ошибка.`,
  )}`;
}

function parseArgs(name, rest) {
  const options = { ...COMMANDS[name].options, ...COMMON };
  const args = [];
  const on = {};
  for (let i = 0; i < rest.length; i++) {
    const item = rest[i];
    if (!item.startsWith('--')) {
      args.push(item);
      continue;
    }
    const [key, inline] = item.slice(2).split(/=(.*)/s);
    if (!Object.hasOwn(options, key)) fail(L(`skl ${name} has no option --${key}`, `У skl ${name} нет параметра --${key}`));
    if (options[key] === true) on[key] = true;
    else {
      on[key] = inline ?? rest[++i];
      if (on[key] === undefined) fail(L(`--${key} needs a value`, `Параметру --${key} нужно значение`));
    }
  }
  return { args, on };
}

// Commands print with console.log, wherever they are, so what they print is made safe here, once for all of them.
function safePrinting() {
  const print = console.log;
  console.log = (...parts) => print(...parts.map(p => (typeof p === 'string' ? printable(p) : p)));
  return print;
}

// A stand (tests/stand.mjs) is an invented library to try the program on, and its env.sh leads the program there. A command among
// the files of a stand, or from the sources themselves, that has not read it would write to the person's own library.
function pastStand() {
  if (process.env.SKL_CONFIG_DIR || process.env.SKL_HOME) return;
  const stop = (what, way) => fail(L(`${what[0]}, and this command would write to your own library. ${way[0]}. If your own library is meant: SKL_CONFIG_DIR="${cfg.DEVICE_DIR}"`, `${what[1]}, а эта команда записала бы в твою настоящую библиотеку. ${way[1]}. Если нужна именно она: SKL_CONFIG_DIR="${cfg.DEVICE_DIR}"`), 'stand');
  if (['tests/stand.mjs', '.git'].every(f => fs.existsSync(path.join(PACKAGE, f)))) stop(['This is the program from its sources', 'Это программа из исходников'], ['Make a stand: node tests/stand.mjs', 'Сделай стенд: node tests/stand.mjs']);
  for (let at = process.cwd(), up; at !== up; up = at, at = path.dirname(at))
    for (const dir of [at, path.join(at, '.evidence', 'stand')]) if (fs.existsSync(path.join(dir, '.skl-stand'))) stop(['A stand is here', 'Здесь стоит стенд'], [`Load it first: . "${path.join(dir, 'env.sh')}"`, `Сначала загрузи его: . "${path.join(dir, 'env.sh')}"`]);
}

export async function main([name, ...rest]) {
  const plain = safePrinting();
  setLang(cfg.languageHere());
  if (!name || ['help', '--help', '-h'].includes(name)) return console.log(help());
  if (['version', '--version', '-v'].includes(name)) return console.log(packageVersion());
  if (!Object.hasOwn(COMMANDS, name)) fail(L(`No command ${name}. List: skl help`, `Нет команды ${name}. Список: skl help`));
  const { args, on } = parseArgs(name, rest);
  if (on.help) return console.log(`skl ${name} ${COMMANDS[name].use}\n${COMMANDS[name].about()}\n${Object.entries(COMMANDS[name].options).map(([k, v]) => `  --${k}${v === true ? '' : ` <${v}>`}`).join('\n')}`);
  pastStand();
  if (!COMMANDS[name].free) {
    cfg.open(on.library);
    validate();
    if (name === 'sync' && on.apply) exclusive(refreshOwnSkill);
  }
  const answer = await COMMANDS[name].run(args, on);
  if (!answer) return;
  if (on.json) plain(json(answer.data, 2));
  else answer.say();
  if (answer.code) process.exitCode = answer.code;
}
