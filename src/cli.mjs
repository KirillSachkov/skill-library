// The command line: names, options and their help live in one table.
import * as library from './commands/library.mjs';
import * as found from './commands/found.mjs';
import { pack } from './commands/packs.mjs';
import * as skills from './commands/skills.mjs';
import * as targets from './commands/targets.mjs';
import { update } from './commands/updates.mjs';
import { usage } from './commands/usage.mjs';
import * as cfg from './config.mjs';
import { packageVersion, refreshOwnSkill } from './device.mjs';
import { fail } from './errors.mjs';
import { exclusive } from './journal.mjs';
import { L, setLang } from './lang.mjs';
import { validate } from './packs.mjs';
import * as program from './commands/program.mjs';
import { ui } from './panel/server.mjs';

// options: flag → true for a switch, or a word for a value. free: works without a library.
const ON = { apply: true };
const COMMANDS = {
  init: { run: library.init, free: true, options: { ...ON, agents: 'a,b' }, use: '[folder]', about: () => L('create your library on this computer', 'создать библиотеку на этом компьютере') },
  connect: { run: library.connect, free: true, options: { ...ON, to: 'folder', agents: 'a,b', projects: 'folder' }, use: '[repository|folder]', about: () => L('use a library that already exists; bring back the one you left', 'подключить готовую библиотеку или вернуть отключённую') },
  use: { run: library.use, free: true, options: { ...ON, agents: 'a,b' }, use: '[folder]', about: () => L('the library moved or has an old format', 'библиотека переехала или в прежнем формате') },
  locate: { run: library.locate, options: { projects: 'folder', skip: true }, use: '[project folder]', about: () => L('where projects are on this computer', 'где лежат проекты на этом компьютере') },
  leave: { run: library.leave, free: true, options: ON, use: '', about: () => L('disconnect the library, skills stay', 'отключить библиотеку, скиллы останутся') },
  doctor: { run: program.doctor, free: true, options: {}, use: '', about: () => L('what is where, what is wrong and what repairs it', 'что где лежит, что не так и чем исправить') },
  upgrade: { run: program.upgrade, free: true, options: ON, use: '', about: () => L('update the program', 'обновить программу') },
  uninstall: { run: program.uninstall, free: true, options: ON, use: '', about: () => L('leave and remove the program, skills stay', 'отключить и удалить программу, скиллы останутся') },
  ui: { run: ui, options: { port: 'number', 'no-open': true }, use: '', about: () => L('open the panel in the browser', 'открыть панель в браузере') },
  status: { run: targets.status, options: { check: true }, use: '[target]', about: () => L('what is installed and what differs', 'что стоит и что расходится') },
  usage: { run: usage, options: {}, use: '[target]', about: () => L('how often each skill is loaded and which are not used', 'как часто загружают каждый скилл и какие не используются') },
  sync: { run: targets.runSync, options: { ...ON, only: 'a,b', at: 'folder' }, use: '[target]', about: () => L('bring folders to what is written', 'привести папки к записанному') },
  add: { run: targets.add, options: { ...ON, name: 'name', flat: true, accept: true }, use: '<target> [pack|skill]...', about: () => L('install; a new project is named by its folder', 'поставить; новый проект назови его папкой') },
  drop: { run: targets.drop, options: { ...ON, to: 'a,b' }, use: '<target> <pack|skill>...', about: () => L('take away; --to moves to projects', 'убрать; --to переносит в проекты') },
  settle: { run: targets.settle, options: { ...ON, 'take-library': true, 'keep-mine': true, keep: 'reference' }, use: '<target> <skill>', about: () => L('choose between two versions', 'выбрать одну из двух версий') },
  forget: { run: targets.forget, options: { ...ON, remove: true }, use: '<project>', about: () => L('stop managing a project', 'снять проект с управления') },
  agents: { run: targets.agents, options: { ...ON, all: true }, use: '[target] | add|drop <agent>', about: () => L('ask the agents what they see', 'спросить агентов, что они видят') },
  scan: { run: found.scan, options: { all: true }, use: '[folder]', about: () => L('find skills past the library; a folder or --all looks deeper', 'найти скиллы мимо библиотеки; папка или --all – искать глубже') },
  keep: { run: found.keep, options: ON, use: '<target> [skill]...', about: () => L('a found skill stays where it is, under control', 'найденный скилл остаётся на месте, под управлением') },
  files: { run: found.filesOf, options: ON, use: '<project> links|copies', about: () => L('links or copies for agents; copies suit Windows', 'ссылки или копии для агентов; копии – для Windows') },
  find: { run: skills.find, free: true, options: {}, use: '<words>', about: () => L('search the skills.sh catalogue', 'искать в каталоге skills.sh') },
  get: { run: skills.get, options: { accept: true }, use: '<skill|repository>...', about: () => L('download, check and read before installing', 'скачать, проверить и прочитать до установки') },
  new: { run: skills.create, options: { ...ON, when: 'text', in: 'project' }, use: '<name>', about: () => L('create your own skill; --in keeps it in one project', 'создать свой скилл; --in – только в одном проекте') },
  adopt: { run: skills.adopt, options: ON, use: '<project> <skill> | <folder>', about: () => L('take a skill of a project or a folder into the library', 'забрать в библиотеку скилл проекта или папки') },
  move: { run: skills.moveSkill, options: ON, use: '<skill> <project|library>', about: () => L('a skill of one project gets another home', 'скилл одного проекта переезжает') },
  rename: { run: skills.rename, options: ON, use: '<old> <new>', about: () => L('rename your own or a project’s skill', 'переименовать свой скилл или скилл проекта') },
  mode: { run: skills.mode, options: ON, use: '<skill>... auto|name', about: () => L('the agent chooses it or waits for its name', 'агент выбирает сам или только по имени') },
  only: { run: skills.only, options: ON, use: '<skill> <agent>... | all', about: () => L('which agents get the skill', 'каким агентам виден скилл') },
  remove: { run: skills.remove, options: ON, use: '<skill>', about: () => L('delete into the trash', 'удалить в корзину') },
  restore: { run: skills.restore, options: ON, use: '[skill]', about: () => L('the trash and the way back from it', 'корзина и возврат из неё') },
  check: { run: skills.check, options: { accept: true }, use: '[skill]...', about: () => L('look for dangerous places', 'искать опасные места') },
  update: { run: update, options: { ...ON, back: true, skip: true }, use: '[source]', about: () => L('new versions from authors', 'новые версии у авторов') },
  pack: { run: pack, options: { ...ON, when: 'text', accept: true, remove: true, unpack: true }, use: 'new|add|drop|edit|rename|delete <pack> [skill]...', about: () => L('sets of skills', 'наборы скиллов') },
  pull: { run: library.pull, options: {}, use: '', about: () => L('fetch the library, if it has its own repository', 'забрать библиотеку, если у неё свой репозиторий') },
  save: { run: library.save, options: { ...ON, message: 'text' }, use: '', about: () => L('commit and push the library', 'сохранить библиотеку в Git') },
  log: { run: library.log, options: {}, use: '[count]', about: () => L('what was done', 'что делалось') },
  undo: { run: library.undo, options: ON, use: '[number]', about: () => L('undo an operation', 'вернуть операцию') },
};
const COMMON = { json: true, library: 'folder', help: true };

function help() {
  const groups = [['init', 'connect', 'use', 'locate', 'doctor', 'upgrade', 'leave', 'uninstall'], ['ui', 'status', 'usage', 'sync', 'add', 'drop', 'settle', 'files', 'forget', 'agents'], ['scan', 'keep', 'find', 'get', 'new', 'adopt', 'move', 'rename', 'mode', 'only', 'remove', 'restore', 'check', 'update', 'pack'], ['pull', 'save', 'log', 'undo']];
  const width = 58;
  const lines = groups.map(g => g.map(n => `  ${`skl ${n} ${COMMANDS[n].use}`.trim().padEnd(width)} ${COMMANDS[n].about()}`).join('\n'));
  return `${L('Skill Library – one folder with skills for every agent, project and computer.', 'Skill Library – одна папка со скиллами для всех агентов, проектов и компьютеров.')}

${lines.join('\n\n')}

${L(
    `Commands that write show the plan first; repeat with --apply to carry it out. --json answers for programs, --library <folder> takes another library.
Target: global, a project name or a folder. Skill: skills/name, owner/repo@name, project:name or a unique name. A minus excludes a skill from the project's packs: -name.
Exit code: 0 – done, 1 – there is a difference or a decision to make, 2 – error.`,
    `Команды, которые что-то пишут, сначала показывают план; выполнить – повторить с --apply. --json – ответ для программ, --library <папка> – другая библиотека.
Цель: global, имя проекта или папка. Скилл: skills/имя, владелец/репозиторий@имя, проект:имя или просто имя, если оно одно. Минус исключает скилл из паков проекта: -имя.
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

export async function main([name, ...rest]) {
  setLang(cfg.languageHere());
  if (!name || ['help', '--help', '-h'].includes(name)) return console.log(help());
  if (['version', '--version', '-v'].includes(name)) return console.log(packageVersion());
  if (!Object.hasOwn(COMMANDS, name)) fail(L(`No command ${name}. List: skl help`, `Нет команды ${name}. Список: skl help`));
  const { args, on } = parseArgs(name, rest);
  if (on.help) return console.log(`skl ${name} ${COMMANDS[name].use}\n${COMMANDS[name].about()}\n${Object.entries(COMMANDS[name].options).map(([k, v]) => `  --${k}${v === true ? '' : ` <${v}>`}`).join('\n')}`);
  if (!COMMANDS[name].free) {
    cfg.open(on.library);
    validate();
    if (name === 'sync' && on.apply) exclusive(refreshOwnSkill);
  }
  // "library" as an option of settle has another meaning, so settle uses its own words.
  if (name === 'settle') Object.assign(on, { library: on['take-library'], mine: on['keep-mine'] });
  const answer = await COMMANDS[name].run(args, on);
  if (!answer) return;
  if (on.json) console.log(JSON.stringify(answer.data, null, 2));
  else answer.say();
  if (answer.code) process.exitCode = answer.code;
}
