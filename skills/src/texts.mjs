// Всё, что программа говорит человеку: L(английский, русский). Обе версии правятся вместе.
import { L } from './lang.mjs';

// Состояние скилла. Код – для программ и карты, текст – для человека.
export const states = {
  ok: () => L('ok', 'ок'),
  local: () => L('only here', 'только здесь'),
  hidden: who => L(`only here, not visible to ${who}`, `только здесь, не виден ${who}`),
  stranger: () => L('not from the library', 'не из библиотеки'),
  original: () => L('library original', 'оригинал библиотеки'),
  twin: () => L('duplicate of a global skill', 'дубль глобального'),
  'twin-early': () => L('the global one is not installed yet', 'глобальный ещё не установлен'),
  'twin-differs': () =>
    L('duplicate of a global skill, different content', 'дубль глобального, содержание другое'),
  unlisted: () => L('from the library, but not listed', 'из библиотеки, но не в списке'),
  dropped: () => L('removed from the list', 'убран из списка'),
  'dropped-edited': () => L('removed from the list, edited by hand', 'убран из списка, изменён вручную'),
  conflict: list => L(`name conflict: ${list}`, `конфликт имён: ${list}`),
  'inside-library': () =>
    L('the whole skills folder leads into the library', 'папка скиллов целиком ведёт в библиотеку'),
  unreadable: why => L(`could not be read: ${why}`, `не прочитался: ${why}`),
  absent: () => L('not installed', 'не установлен'),
  'client-differs': who => L(`${who} has another version`, `у ${who} другая версия`),
  edited: () => L('edited by hand', 'изменён вручную'),
  foreign: () => L('the project has its own skill with this name', 'у проекта свой скилл с таким именем'),
  'broken-link': () => L('the link leads nowhere', 'ссылка никуда не ведёт'),
  old: () => L('old version', 'старая версия'),
  'other-link': () => L('connected differently', 'подключён иначе'),
  partial: () => L('not visible to every agent', 'виден не всем агентам'),
  flawed: what => L(`some agents will skip it: ${what}`, `часть агентов его пропустит: ${what}`),
  needed: by => L(`excluded from the packs, but ${by} needs it`, `убран из паков, но нужен для ${by}`),
  'idle-minus': () => L('this minus removes nothing', 'минус ничего не убирает'),
};

export const msg = {
  // --- Записи и команды
  failed: () => L('Failed', 'Не получилось'),
  unknownAgent: id =>
    L(
      `skills.json: unknown agent ${id}. Add its skill folder to folders, see README.md`,
      `skills.json: незнакомый агент ${id}. Добавь его папку скиллов в folders, см. README.ru.md`,
    ),
  folderOutside: agent =>
    L(
      `skills.json: folder of ${agent} must stay inside the project or the home folder`,
      `skills.json: папка ${agent} должна быть внутри проекта или домашней папки`,
    ),
  noCommand: name =>
    L(`no command ${name}. List: node skills.mjs help`, `нет команды ${name}. Список: node skills.mjs help`),
  noOption: (name, option) => L(`${name} has no option ${option}`, `у ${name} нет параметра ${option}`),

  // --- Скиллы, паки, источники
  notASkill: ref => L(`Not a skill reference: ${ref}`, `Непонятный скилл: ${ref}`),
  notASource: ref =>
    L(
      `Not a source: ${ref}. Use owner/repo@name, https://…@name or ssh://git@host/owner/repo@name`,
      `Непонятный источник: ${ref}. Подходят владелец/репозиторий@имя, https://…@имя и ssh://git@сервер/владелец/репозиторий@имя`,
    ),
  retiredSource: source =>
    L(
      `${source}: this source is retired, name the author's repository`,
      `${source}: источник выведен из использования, укажи репозиторий автора`,
    ),
  noPack: name => L(`No pack ${name}`, `Нет пака ${name}`),
  noOwn: name => L(`No folder own/${name}`, `Нет папки own/${name}`),
  readFirst: ref =>
    L(
      `${ref}: read it first: node skills.mjs get ${ref}`,
      `${ref}: сначала прочитай его: node skills.mjs get ${ref}`,
    ),
  noLatest: source => L(`${source}: latest version not found`, `${source}: не нашёл последнюю версию`),
  noSkill: name => L(`No skill ${name} in the repository`, `Скилла ${name} нет в репозитории`),
  severalFolders: (name, list) =>
    L(`Skill ${name} is in several folders: ${list}`, `Скилл ${name} найден в нескольких папках: ${list}`),

  // --- Цели
  severalProjects: (name, list) =>
    L(
      `Several projects are named ${name}. Give the path: ${list}`,
      `Несколько проектов с именем ${name}. Укажи путь: ${list}`,
    ),
  noTarget: (name, list) =>
    L(`skills.json has no target ${name}. It has: ${list}`, `В skills.json нет цели ${name}. Есть: ${list}`),
  global: () => L('Global', 'Глобально'),
  empty: () => L('empty', 'пусто'),
  projectAbsent: () => L('the project is not on this computer', 'проекта нет на этом компьютере'),
  projectSkipped: () =>
    L('the project is not on this computer, skipping', 'проекта нет на этом компьютере, пропускаю'),

  // --- Что не так с самим скиллом
  noName: () => L('no name', 'нет name'),
  otherName: (name, folder) =>
    L(`name is ${name}, the folder is ${folder}`, `name – ${name}, папка – ${folder}`),
  badName: () =>
    L(
      'the name allows a–z, 0–9 and single hyphens, up to 64 characters',
      'в имени допустимы a–z, 0–9 и одиночные дефисы, до 64 знаков',
    ),
  noDescription: () => L('no description', 'нет description'),
  longDescription: length =>
    L(
      `description is ${length} characters, the limit is 1024`,
      `description – ${length} знаков, предел 1024`,
    ),

  // --- Советы
  fixFlaws: () =>
    L(
      'fix it in own/; for a third-party skill keep a corrected copy in own/ under another name',
      'исправь в own/, а от чужого скилла держи исправленную копию в own/ под другим именем',
    ),
  saveEdits: () =>
    L(
      'compare it with the original (own/ or get), move what you need there, then delete the copy and run sync again',
      'сравни с оригиналом (own/ или get), нужное перенеси туда, затем удали копию и повтори sync',
    ),
  keepOrTake: () =>
    L(
      'to keep it, add "-<name>" to the project row; to take the shared one, compare them, save what you need, delete the project folder and run sync again',
      'оставить свой: добавь в строку проекта "-<имя>"; взять общий: сравни, нужное сохрани, убери папку проекта и повтори sync',
    ),
  keepOne: minuses =>
    L(
      `keep one, add the other to the project row with a minus: ${minuses}`,
      `оставь один, добавь в строку проекта лишний с минусом: ${minuses}`,
    ),
  bringBack: (name, by) => L(`bring ${name} back or remove ${by}`, `верни ${name} или убери ${by}`),
  deleteMinus: key => L(`delete "-${key}" from the project row`, `удали "-${key}" из строки проекта`),
  fromGlobal: () => L('global', 'глобально'),
  fromRow: () => L('project row', 'строка проекта'),
  and: () => L(' and ', ' и '),
  or: () => L(' or ', ' или '),

  // --- Git проекта
  noBranch: () => L('no branch', 'без ветки'),
  branch: name => L(`branch ${name}`, `ветка ${name}`),
  uncommitted: () => L('the skills folder has uncommitted files', 'в папке скиллов есть незакоммиченное'),

  // --- status
  allMatches: () => L('Everything matches skills.json.', 'Всё совпадает со skills.json.'),
  differences: () =>
    L('There are differences. Plan: node skills.mjs sync', 'Есть расхождения. План: node skills.mjs sync'),
  notCheckedProjects: list =>
    L(` Not checked, not on this computer: ${list}.`, ` Не проверено, нет на этом компьютере: ${list}.`),

  // --- sync
  install: () => L('install', 'поставить'),
  remove: () => L('remove', 'убрать'),
  leaveAlone: () => L('leave alone', 'не трогаю'),
  attention: () => L('attention', 'внимание'),
  gitBefore: () => L('Git before installing', 'Git до установки'),
  nothingToChange: () => L('Nothing to change.', 'Менять нечего.'),
  done: count => L(`Done: ${count}. Check in a new chat.`, `Готово: ${count}. Проверь в новом чате.`),
  thisIsPlan: () =>
    L(
      'This is the plan. To carry it out, repeat the command with --apply',
      'Это план. Выполнить: та же команда с --apply',
    ),
  needDecision: count => L(`Need a decision: ${count}.`, `Требуют решения: ${count}.`),
  notDeleting: p =>
    L(
      `${p}: holds something the library does not have, not deleting it`,
      `${p}: здесь есть то, чего нет в библиотеке, не удаляю`,
    ),

  // --- add и drop
  nameTarget: command =>
    L(
      `Name a target and skills: node skills.mjs ${command} project pack-or-skill`,
      `Назови цель и скиллы: node skills.mjs ${command} проект пак-или-скилл`,
    ),
  newProjectByPath: name =>
    L(
      `skills.json has no target ${name}. Name a new project by the path to its Git repository`,
      `В skills.json нет цели ${name}. Новый проект назови путём к его репозиторию Git`,
    ),
  differentDrives: () =>
    L(
      'The library and the project are on different drives. Keep them on one drive so that paths stay portable.',
      'Библиотека и проект на разных дисках. Для переносимых путей размести их на одном диске.',
    ),
  untouchedProject: name =>
    L(`${name}: this project is listed in untouched`, `${name}: набор этого проекта не меняем`),
  noPackNameSkill: name =>
    L(
      `No pack ${name}. Name a skill in full: own/${name} or owner/repo@${name}`,
      `Нет пака ${name}. Скилл называй полностью: own/${name} или владелец/репозиторий@${name}`,
    ),
  notFromLibrary: (project, name) =>
    L(
      `${project}: ${name} does not come from the library here`,
      `${project}: ${name} здесь не из библиотеки`,
    ),
  readSourceFirst: (source, ref) =>
    L(
      `${source}: read the skill first: node skills.mjs get ${ref}`,
      `${source}: сначала прочитай скилл: node skills.mjs get ${ref}`,
    ),

  // --- get
  nameSkills: () =>
    L(
      'Name the skills: node skills.mjs get owner/repo@name',
      'Назови скиллы: node skills.mjs get владелец/репозиторий@имя',
    ),
  oneAtATime: list =>
    L(`One at a time, these share a name: ${list}`, `Один скилл за раз: одинаковое имя ${list}`),
  maybeNewer: (error, version, source) =>
    L(
      `${error} at the recorded version ${version}. It may be newer: node skills.mjs update ${source}`,
      `${error} в записанной версии ${version}. Возможно, он появился позже: node skills.mjs update ${source}`,
    ),
  readBefore: () => L('Read before installing', 'Прочитай до установки'),

  // --- update
  noSource: (name, list) =>
    L(`No source ${name}. There are: ${list}`, `Нет источника ${name}. Есть: ${list}`),
  nameSource: () =>
    L(
      'Name the source: node skills.mjs update source --back',
      'Назови источник: node skills.mjs update источник --back',
    ),
  noPrevious: source => L(`${source}: no previous version recorded`, `${source}: прежняя версия не записана`),
  noNewVersions: () => L('no new versions', 'новых версий нет'),
  authorRemoved: () => L('the author removed or renamed it', 'автор убрал или переименовал'),
  toAccept: () => L('To accept these versions', 'Принять эти версии'),
  lookFirst: () =>
    L(
      'Look at the changes first: node skills.mjs update',
      'Сначала посмотри изменения: node skills.mjs update',
    ),
  removedByAuthor: (error, name) =>
    L(
      `${error}. The author removed or renamed ${name}: remove it from skills.json first. No versions accepted`,
      `${error}. Автор убрал или переименовал ${name}: сначала убери его из skills.json. Версии не приняты`,
    ),
  accepted: list =>
    L(
      `Versions accepted: ${list}. To place them in projects: node skills.mjs sync`,
      `Версии приняты: ${list}. Разложить по проектам: node skills.mjs sync`,
    ),

  // --- agents
  expectedVisible: () => L('expected to be visible', 'должно быть видно'),
  agentAbsent: () => L('not on this computer', 'нет на этом компьютере'),
  agentError: why => L(`not checked: ${why}`, `не проверен: ${why}`),
  sees: count => L(`sees ${count}`, `видит ${count}`),
  byFolders: () => L(' (by folders, not asked)', ' (по папкам, без опроса)'),
  byNameOnly: count => L(`by name only ${count}`, `только по имени ${count}`),
  doesNotSee: list => L(`DOES NOT SEE: ${list}`, `НЕ ВИДИТ: ${list}`),
  seesTwice: list => L(`sees twice: ${list}`, `видит дважды: ${list}`),
  noAgents: () =>
    L(
      'No agent could be checked. Check agents in skills.json and PATH.',
      'Не удалось проверить ни одного агента. Проверь agents в skills.json и PATH.',
    ),
  notCheckedAgents: list =>
    L(` Not checked, not on this computer: ${list}.`, ` Не проверены, нет на этом компьютере: ${list}.`),
  agentsDiffer: () => L('There are differences.', 'Есть расхождения.'),
  agentsSeeAll: () => L('The agents see everything that is installed.', 'Агенты видят всё, что стоит.'),

  // --- map
  map: () => L('Map', 'Карта'),
  noCaption: () => L('No short caption in captions.json', 'Без короткой подписи в captions.json'),
  openYourself: () => L('Open this file in a browser.', 'Открой этот файл в браузере.'),

  // --- export
  nameNewFolder: () =>
    L('Name a new folder: node skills.mjs export folder', 'Назови новую папку: node skills.mjs export папка'),
  folderNotEmpty: p =>
    L(`${p}: the folder is not empty, name a new one`, `${p}: папка не пустая, назови новую`),
  exportOutside: () => L('Export outside the library folder', 'Раздачу собирай вне папки библиотеки'),
  privateFound: () =>
    L('private data got into the export, nothing written', 'в раздачу попало личное, ничего не записано'),
  exported: () => L('Export', 'Раздача'),
  startForAgent: () => L('Start for an agent', 'Начало для агента'),
};
