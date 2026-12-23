#!/usr/bin/env node
// Библиотека скиллов: ставит скиллы по проектам так, как записано в skills.json.
// Нужны только Node.js 20+ и Git. Список команд: node skills.mjs help
//
// Программа меняет только папки скиллов, skills.json и skills.lock.json.
// Убирает только то, что сама поставила. Ручные правки не трогает.
//
// Как она устроена:
//   src/commands/      по файлу на команду, начни с sync.mjs
//   src/packs.mjs      читает skills.json: какие скиллы нужны проекту
//   src/workspaces.mjs  собирает указатели на скиллы входящих проектов
//   src/inspect.mjs    сверяет это с тем, что стоит в папках
//   src/folders.mjs    папки агентов: что можно убрать, как поставить копию
//   src/sources.mjs    скачивает чужие скиллы и узнаёт их версии
//   src/clients.mjs    агенты: где ищут скиллы и как спросить, что они видят
//   src/texts.mjs      все сообщения на двух языках
import { validateWorkspaces } from './src/workspaces.mjs';
import { agents } from './src/commands/agents.mjs';
import { add, drop } from './src/commands/edit.mjs';
import { exportLibrary } from './src/commands/export.mjs';
import { get } from './src/commands/get.mjs';
import { map } from './src/commands/map.mjs';
import { status } from './src/commands/status.mjs';
import { sync } from './src/commands/sync.mjs';
import { update } from './src/commands/update.mjs';
import { fail, stop } from './src/errors.mjs';
import { help } from './src/help.mjs';
import { checkRetired } from './src/packs.mjs';
import { msg } from './src/texts.mjs';

// args – слова после команды, on – включённые параметры: { apply: true }.
const COMMANDS = {
  status: { options: ['json', 'check'], run: ([target], on) => status(target, on) },
  get: { options: [], run: refs => get(refs) },
  add: { options: ['apply'], run: (args, on) => add(args, on.apply) },
  drop: { options: ['apply'], run: (args, on) => drop(args, on.apply) },
  sync: { options: ['apply'], run: ([target], on) => sync(target, on.apply) },
  update: { options: ['apply', 'back'], run: ([source], on) => update(source, on) },
  agents: { options: [], run: ([target]) => agents(target) },
  map: { options: ['fast'], run: ([file], on) => map(file, on) },
  export: { options: [], run: ([folder]) => exportLibrary(folder) },
};

async function main([name, ...rest]) {
  checkRetired();
  validateWorkspaces();
  if (!name || ['help', '--help', '-h'].includes(name) || rest.includes('--help')) return console.log(help());
  if (!Object.hasOwn(COMMANDS, name)) fail(msg.noCommand(name));
  const { options, run } = COMMANDS[name];
  const given = rest.filter(a => a.startsWith('--'));
  const odd = given.find(a => !options.includes(a.slice(2)));
  if (odd) fail(msg.noOption(name, odd));
  const on = Object.fromEntries(given.map(a => [a.slice(2), true]));
  await run(
    rest.filter(a => !a.startsWith('--')),
    on,
  );
}

try {
  await main(process.argv.slice(2));
} catch (e) {
  stop(e);
}
