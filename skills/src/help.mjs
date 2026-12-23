import { L } from './lang.mjs';

export const help = () =>
  L(
    `Skill library. Needs only Node.js 20+ and Git.

  node skills.mjs status [target] [--check]  what is installed and what differs from skills.json; --check makes a difference an error
  node skills.mjs status [target] --json     the same for programs
  node skills.mjs get <skill>...             download third-party skills to read before installing
  node skills.mjs add target <pack|skill>...  [--apply]  show what will be installed; --apply writes skills.json and installs
  node skills.mjs drop target <pack|skill>... [--apply]  the same for removal
  node skills.mjs sync [target] [--apply]    show the plan; --apply carries it out
  node skills.mjs update [source] [--apply]  what authors changed; --apply accepts what was shown
  node skills.mjs update source --back       show the return to the previous version, then update --apply
  node skills.mjs agents [target]            ask the agents themselves which skills they see
  node skills.mjs map [file.html] [--fast]   a page in the browser; --fast does not ask the agents
  node skills.mjs export <new folder>        the program and the single managing skill

Target: global, "." (the folder that holds the library) or a project path from skills.json. No target means all of them.
Skill: own/name, owner/repo@name or https://…@name. A minus before a name or reference excludes the skill from the project's packs.
The program changes only skill folders, skills.json and skills.lock.json. It removes only what it installed and leaves manual edits alone.`,
    `Библиотека скиллов. Нужны только Node.js 20+ и Git.

  node skills.mjs status [цель] [--check]  что стоит и что расходится с skills.json, с --check расхождение – ошибка
  node skills.mjs status [цель] --json     то же для программ
  node skills.mjs get <скилл>...           скачать чужие скиллы, чтобы прочитать до установки
  node skills.mjs add цель <пак|скилл>...  [--apply]  показать, что поставится, с --apply записать в skills.json и поставить
  node skills.mjs drop цель <пак|скилл>... [--apply]  так же убрать
  node skills.mjs sync [цель] [--apply]    показать план, с --apply выполнить его
  node skills.mjs update [источник] [--apply]  что изменилось у авторов, с --apply принять показанное
  node skills.mjs update источник --back   показать возврат к прежней версии, затем update --apply
  node skills.mjs agents [цель]            спросить самих агентов, какие скиллы они видят
  node skills.mjs map [файл.html] [--fast] страница в браузере, с --fast без опроса агентов
  node skills.mjs export <новая папка>     механизм и единственный управляющий скилл

Цель: global, "." (папка, где лежит библиотека) или путь проекта из skills.json. Без цели – все.
Скилл: own/имя, владелец/репозиторий@имя или https://…@имя. Минус перед именем или ссылкой убирает скилл из паков проекта.
Программа меняет только папки скиллов, skills.json и skills.lock.json. Убирает только то, что сама поставила. Ручные правки не трогает.`,
  );
