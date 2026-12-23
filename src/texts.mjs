// Shared messages: L(English, Russian). Both versions are edited together.
import { L } from './lang.mjs';

// The state of a skill. The code is for programs and the panel, the text is for a person.
export const states = {
  ok: () => L('ok', 'ок'),
  local: () => L('only here', 'только здесь'),
  hidden: who => L(`only here, not visible to ${who}`, `только здесь, не виден ${who}`),
  stranger: () => L('not from the library', 'не из библиотеки'),
  original: () => L('library original', 'оригинал библиотеки'),
  lost: () => L('recorded, but the files are gone', 'записан, но файлов нет'),
  unconnected: () => L('only here, folders of agents need an update', 'только здесь, обновить папки агентов'),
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
  wider: () => L('also stands for agents it is not meant for', 'стоит и у тех агентов, кому не назначен'),
  elsewhere: () => L('for agents that are not on this computer', 'для агентов, которых нет на этом компьютере'),
  'one-folder': who => L(`${who} reads one folder with the others`, `${who} читает одну папку с остальными`),
  partial: () => L('not visible to every agent', 'виден не всем агентам'),
  flawed: what => L(`some agents will skip it: ${what}`, `часть агентов его пропустит: ${what}`),
  needed: by => L(`excluded from the packs, but ${by} needs it`, `убран из паков, но нужен для ${by}`),
  unread: ref => L(`read it first: skl get ${ref}`, `сначала прочитай его: skl get ${ref}`),
  'part-absent': () => L('this repository is not on this computer', 'этого репозитория нет на компьютере'),
  'idle-minus': () => L('this minus removes nothing', 'минус ничего не убирает'),
};

export const msg = {
  // --- Entries and commands
  failed: () => L('Failed', 'Не получилось'),
  folderOutside: agent =>
    L(
      `skills.json: folder of ${agent} must stay inside the project or the home folder`,
      `skills.json: папка ${agent} должна быть внутри проекта или домашней папки`,
    ),
  noCommand: name =>
    L(`no command ${name}. List: skl help`, `нет команды ${name}. Список: skl help`),
  noOption: (name, option) => L(`${name} has no option ${option}`, `у ${name} нет параметра ${option}`),

  // --- Skills, packs, sources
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
  noOwn: name => L(`No folder skills/${name}`, `Нет папки skills/${name}`),
  readFirst: ref =>
    L(
      `${ref}: read it first: skl get ${ref}`,
      `${ref}: сначала прочитай его: skl get ${ref}`,
    ),
  noLatest: source => L(`${source}: latest version not found`, `${source}: не нашёл последнюю версию`),
  noSkill: name => L(`No skill ${name} in the repository`, `Скилла ${name} нет в репозитории`),
  severalFolders: (name, list) =>
    L(`Skill ${name} is in several folders: ${list}`, `Скилл ${name} найден в нескольких папках: ${list}`),

  // --- Targets
  noTarget: (name, list) =>
    L(`skills.json has no target ${name}. It has: ${list}`, `В skills.json нет цели ${name}. Есть: ${list}`),
  global: () => L('All projects', 'Все проекты'),
  empty: () => L('empty', 'пусто'),
  projectAbsent: () => L('the project is not on this computer', 'проекта нет на этом компьютере'),
  projectSkipped: () =>
    L('the project is not on this computer, skipping', 'проекта нет на этом компьютере, пропускаю'),

  // --- What is wrong with the skill itself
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

  // --- Advice
  fixFlaws: () =>
    L(
      'fix it in skills/; for a third-party skill keep a corrected copy in skills/ under another name',
      'исправь в skills/, а от чужого скилла держи исправленную копию в skills/ под другим именем',
    ),
  saveEdits: () =>
    L(
      'compare it with the original (skills/ or get), move what you need there, then delete the copy and run sync again',
      'сравни с оригиналом (skills/ или get), нужное перенеси туда, затем удали копию и повтори sync',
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
  lost: (id, name) =>
    L(`it may be on another branch; to forget it: skl remove ${id}:${name}`, `он может быть в другой ветке; забыть его: skl remove ${id}:${name}`),
  oneOfTwo: () =>
    L('two versions in one project: keep the right one in .agents/skills, delete the other and run sync again', 'в проекте две версии: нужную оставь в .agents/skills, другую удали и повтори sync'),
  oneFolder: (dir, main) =>
    L(`${dir} is a link to ${main}: make it an ordinary folder, or give the skill to all agents`, `${dir} – ссылка на ${main}: сделай её обычной папкой или дай скилл всем агентам`),
  sharedAgents: list => L(`${list} read one folder, so the skill is for all of them or for none`, `${list} читают одну папку, поэтому скилл виден им всем или никому`),
  bringBack: (name, by) => L(`bring ${name} back or remove ${by}`, `верни ${name} или убери ${by}`),
  deleteMinus: key => L(`delete "-${key}" from the project row`, `удали "-${key}" из строки проекта`),
  fromGlobal: () => L('global', 'глобально'),
  fromRow: () => L('project row', 'строка проекта'),
  and: () => L(' and ', ' и '),
  or: () => L(' or ', ' или '),

  // --- The project's Git
  noBranch: () => L('no branch', 'без ветки'),
  branch: name => L(`branch ${name}`, `ветка ${name}`),
  uncommitted: () => L('the skills folder has uncommitted files', 'в папке скиллов есть незакоммиченное'),

  // --- status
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
  foldersWait: () => L('The folders have not changed yet: skl sync --apply', 'Папки пока не изменились: skl sync --apply'),
  needDecision: count => L(`Need a decision: ${count}.`, `Требуют решения: ${count}.`),
  notDeleting: p =>
    L(
      `${p}: holds something the library does not have, not deleting it`,
      `${p}: здесь есть то, чего нет в библиотеке, не удаляю`,
    ),

  // --- add and drop
  nameTarget: command =>
    L(
      `Name a target and skills: skl ${command} project pack-or-skill`,
      `Назови цель и скиллы: skl ${command} проект пак-или-скилл`,
    ),
  noPackNameSkill: name =>
    L(
      `No pack ${name}. Name a skill in full: skills/${name} or owner/repo@${name}`,
      `Нет пака ${name}. Скилл называй полностью: skills/${name} или владелец/репозиторий@${name}`,
    ),
  notFromLibrary: (project, name) =>
    L(
      `${project}: ${name} does not come from the library here`,
      `${project}: ${name} здесь не из библиотеки`,
    ),
  readSourceFirst: (source, ref) =>
    L(
      `${source}: read the skill first: skl get ${ref}`,
      `${source}: сначала прочитай скилл: skl get ${ref}`,
    ),

  // --- get
  nameSkills: () =>
    L(
      'Name the skills: skl get owner/repo@name',
      'Назови скиллы: skl get владелец/репозиторий@имя',
    ),
  oneAtATime: list =>
    L(`One at a time, these share a name: ${list}`, `Один скилл за раз: одинаковое имя ${list}`),
  maybeNewer: (error, version, source) =>
    L(
      `${error} at the recorded version ${version}. It may be newer: skl update ${source}`,
      `${error} в записанной версии ${version}. Возможно, он появился позже: skl update ${source}`,
    ),
  // --- update
  noSource: (name, list) =>
    L(`No source ${name}. There are: ${list}`, `Нет источника ${name}. Есть: ${list}`),
  nameSource: () =>
    L(
      'Name the source: skl update source --back',
      'Назови источник: skl update источник --back',
    ),
  noPrevious: source => L(`${source}: no previous version recorded`, `${source}: прежняя версия не записана`),
  noNewVersions: () => L('no new versions', 'новых версий нет'),
  authorRemoved: () => L('the author removed or renamed it', 'автор убрал или переименовал'),
  removedByAuthor: (error, name) =>
    L(
      `${error}. The author removed or renamed ${name}: remove it from skills.json first. No versions accepted`,
      `${error}. Автор убрал или переименовал ${name}: сначала убери его из skills.json. Версии не приняты`,
    ),
  // --- agents
  expectedVisible: () => L('expected to be visible', 'должно быть видно'),
  agentAbsent: () => L('not on this computer', 'нет на этом компьютере'),
  agentError: why => L(`not checked: ${why}`, `не проверен: ${why}`),
  sees: count => L(`sees ${count}`, `видит ${count}`),
  byFolders: () => L(' (by folders, not asked)', ' (по папкам, без опроса)'),
  byNameOnly: count => L(`by name only ${count}`, `только по имени ${count}`),
  doesNotSee: list => L(`DOES NOT SEE: ${list}`, `НЕ ВИДИТ: ${list}`),
  seesAnyway: list => L(`sees although not meant for it: ${list}`, `видит, хотя ему не назначены: ${list}`),
  seesTwice: list => L(`sees twice: ${list}`, `видит дважды: ${list}`),
  ofItsOwn: count => L(`its own ${count}`, `своих ${count}`),
  noAgents: () =>
    L(
      'No agent could be checked. Check agents in skills.json and PATH.',
      'Не удалось проверить ни одного агента. Проверь agents в skills.json и PATH.',
    ),
  notCheckedAgents: list =>
    L(` Not checked, not on this computer: ${list}.`, ` Не проверены, нет на этом компьютере: ${list}.`),
  agentsDiffer: () => L('There are differences.', 'Есть расхождения.'),
  agentsSeeAll: () => L('The agents see everything that is installed.', 'Агенты видят всё, что стоит.'),

  // --- export
};
