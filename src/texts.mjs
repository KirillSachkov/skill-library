// Shared messages: L(English, Russian). Both versions are edited together.
import { L } from './lang.mjs';

// The state of a skill. The code is for programs and the panel, the text is for a person.
export const states = {
  ok: () => L('ok', 'ок'),
  local: () => L('only here', 'только здесь'),
  stranger: () => L('not from the library', 'не из библиотеки'),
  'stranger-differs': where => L(`not from the library, different texts: ${where}`, `не из библиотеки, разные тексты: ${where}`),
  aside: where => L(`lies outside the common folder: ${where}`, `лежит вне общей папки: ${where}`),
  doubled: where => L(`one more copy in ${where}`, `ещё одна копия в ${where}`),
  'dead-link': () => L('a link that leads nowhere', 'ссылка в никуда'),
  new: () => L('new, the library does not have it yet', 'новый, в библиотеке его ещё нет'),
  listed: () => L('from the library, goes on the list here', 'из библиотеки, запишется в список'),
  draft: () => L('changed here, waits for a commit in main', 'изменён здесь, ждёт коммита в main'),
  edited: () => L('changed here', 'изменён здесь'),
  clash: () => L('changed both here and in the library, in the same lines', 'изменён и здесь, и в библиотеке, в одних и тех же строках'),
  apart: () => L('changed here and left alone, as the project asked', 'изменён здесь и оставлен так по настройке проекта'),
  foreign: () => L('another skill with the same name', 'другой скилл с тем же именем'),
  gone: () => L('deleted from the project', 'удалён из проекта'),
  missing: () => L('named, but the library has no such skill', 'записан, но в библиотеке его нет'),
  'own-git': at => L(`its folder has a Git of its own, ${at}: the program does not delete somebody's history`, `в его папке свой Git, ${at}: чужую историю программа не удаляет`),
  'only-here': list => L(`the library does not have ${list} as it is in this copy`, `в библиотеке нет ${list} в том виде, как в этой копии`),
  'open-key': text => text,
  occupied: () => L('its place is taken by other files', 'его место занято другими файлами'),
  twin: () => L('duplicate of a global skill', 'дубль глобального'),
  'twin-early': () => L('the global one is not installed yet', 'глобальный ещё не установлен'),
  'twin-differs': () =>
    L('another version of a global skill, agents take the global one', 'другая версия глобального, агенты берут глобальный'),
  unlisted: () => L('from the library, but not listed here', 'из библиотеки, но здесь не записан'),
  dropped: () => L('removed from the list', 'убран из списка'),
  'dropped-edited': () => L('removed from the list, but changed here', 'убран из списка, но изменён здесь'),
  conflict: list => L(`two versions of one skill: ${list}`, `две версии одного скилла: ${list}`),
  'inside-library': () =>
    L('the whole skills folder leads into the library', 'папка скиллов целиком ведёт в библиотеку'),
  unreadable: why => L(`could not be read: ${why}`, `не прочитался: ${why}`),
  absent: () => L('not installed', 'не установлен'),
  'client-differs': () => L('two different texts in the folders of agents', 'в папках агентов два разных текста'),
  'broken-link': () => L('the link leads nowhere', 'ссылка никуда не ведёт'),
  old: lone => (lone ? msg.comesBack(lone) : L('old version', 'старая версия')),
  'other-link': () => L('connected differently', 'подключён иначе'),
  wider: () => L('also stands for agents it is not meant for', 'стоит и у тех агентов, кому не назначен'),
  elsewhere: () => L('for agents that are not on this computer', 'для агентов, которых нет на этом компьютере'),
  'one-folder': who => L(`${who} reads one folder with the others`, `${who} читает одну папку с остальными`),
  partial: () => L('not visible to every agent', 'виден не всем агентам'),
  flawed: what => L(`some agents will skip it: ${what}`, `часть агентов его пропустит: ${what}`),
  needed: by => L(`excluded here, but ${by} needs it`, `здесь убран, но нужен для ${by}`),
  'part-absent': () => L('this repository is not on this computer', 'этого репозитория нет на компьютере'),
  'idle-minus': () => L('this minus removes nothing', 'минус ничего не убирает'),
};

const quoted = folder => (/\s/.test(folder) ? `"${folder}"` : folder);
export const msg = {
  // --- Entries and commands
  failed: () => L('Failed', 'Не получилось'),
  folderOutside: agent =>
    L(
      `skills.json: folder of ${agent} must stay inside the project or the home folder`,
      `skills.json: папка ${agent} должна быть внутри проекта или домашней папки`,
    ),

  // --- Skills, packs, sources
  notASkill: ref => L(`Not a skill of the library: ${ref}. A name, or name@version`, `Непонятный скилл: ${ref}. Подходит имя или имя@версия`),
  noOwn: key => L(`No folder skills/${key}`, `Нет папки skills/${key}`),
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
  noLatest: source => L(`${source}: latest version not found`, `${source}: не нашёл последнюю версию`),
  noSkill: name => L(`No skill ${name} in the repository`, `Скилла ${name} нет в репозитории`),
  severalFolders: (name, list) =>
    L(`Skill ${name} is in several folders: ${list}`, `Скилл ${name} найден в нескольких папках: ${list}`),

  // --- Targets
  noTarget: (name, list) =>
    L(`skills.json has no target ${name}. It has: ${list}`, `В skills.json нет цели ${name}. Есть: ${list}`),
  global: () => L('Global', 'Глобально'),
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

  // --- A file that Git hides in a project
  comesBack: list => L(`without ${list}: Git does not bring such files along, the library puts it back`, `без ${list}: Git такие файлы не переносит, библиотека вернёт`),
  staysHere: list => L(`not in this copy, but the library keeps it: ${list}. Git does not bring such files along`, `в этой копии нет, но в библиотеке останется: ${list}. Git такие файлы не переносит`),

  openKeys: list => L(`Git of this project does not hide files with keys, the next commit may take them: ${list}`, `Git этого проекта не скрывает файлы с ключами, они могут уйти с ближайшим коммитом: ${list}`),
  closeKeys: list => (list.length > 1 ? L(`add to .gitignore of the project, each on a line of its own:\n      ${list.join('\n      ')}`, `добавь в .gitignore проекта, каждую с новой строки:\n      ${list.join('\n      ')}`) : L(`add to .gitignore of the project: ${list}`, `добавь в .gitignore проекта: ${list}`)),

  // --- Advice
  fixFlaws: () => L('fix the skill in the library, skills/', 'исправь скилл в библиотеке, в skills/'),
  // A global skill is one for everybody: it has no version of its own.
  choose: (id, name) => {
    const here = id === 'global' ? '' : L(', here (a version of this project only)', ', here (своя версия только здесь)');
    return L(
      `compare and choose: skl settle ${id} ${name} --keep all (this text for everybody)${here} or library (the library's text)`,
      `сравни и выбери: skl settle ${id} ${name} --keep all (этот текст для всех)${here} или library (текст библиотеки)`,
    );
  },
  unlisted: (id, name) => L(`put it on the list: skl add ${id} ${name}, or delete the folder`, `запиши его: skl add ${id} ${name} – или удали папку`),
  freePlace: () => L('move these files away and run sync again', 'убери оттуда эти файлы и повтори sync'),
  gone: id => L(`not needed here: skl drop ${id} <name>; bring it back: skl settle ${id} <name> --keep library`, `здесь не нужен: skl drop ${id} <имя>; вернуть: skl settle ${id} <имя> --keep library`),
  missing: key => L(`create skills/${key} or take ${key} off the list: skl drop, skl pack drop`, `создай skills/${key} или убери ${key} из списка: skl drop, skl pack drop`),
  notGlobal: key =>
    L(
      `${key} is global, and agents take the global one. For a version of a project give the common skill only to the projects that need it: skl drop global ${key} --to <projects>`,
      `${key} стоит глобально, и агенты берут глобальный. Чтобы у проекта была своя версия, оставь общий скилл только нужным проектам: skl drop global ${key} --to <проекты>`,
    ),
  keepOne: list => L(`one version may stand here, name it: skl add <target> ${list}`, `здесь может стоять одна версия, назови её: skl add <цель> ${list}`),
  clash: (key, files, at) =>
    L(
      `${key}: the same lines were changed in both texts (${files}). Both stand with marks in ${at}. Finish the text there, then: skl resolve ${key} --apply`,
      `${key}: в обоих текстах изменены одни и те же строки (${files}). Оба, с метками, лежат в ${at}. Доведи текст там, затем: skl resolve ${key} --apply`,
    ),
  chooseText: (command, id, name, folders) => {
    const say = folder => `skl ${command} ${id} ${name}${command === 'settle' ? ' --keep all' : ''} --from ${quoted(folder)}`;
    return L(`compare and name the right one, the others go to the trash: ${folders.map(say).join(msg.or())}`, `сравни и назови нужный, остальные уйдут в корзину: ${folders.map(say).join(msg.or())}`);
  },
  aside: (id, name) => L(`into the library and to the common folder: skl adopt ${id} ${name}`, `в библиотеку и в общую папку: skl adopt ${id} ${name}`),
  doubled: (id, name, others) => {
    const away = `skl settle ${id} ${name} --keep library`;
    if (!others.length) return L(`the agent sees the skill twice, take the copy away: ${away}`, `агент видит скилл дважды, убрать копию: ${away}`);
    const take = others.map(f => `skl settle ${id} ${name} --keep all --from ${quoted(f)}`).join(msg.or());
    return L(`its text differs. For everybody: ${take}. Not needed: ${away}`, `текст в ней другой. Для всех: ${take}. Не нужен: ${away}`);
  },
  deadLink: (id, name) => L(`take it away: skl drop ${id} ${name}`, `убрать: skl drop ${id} ${name}`),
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
  freeGit: p => L(`not needed: delete ${p}; needed: move it to another folder. Then run sync again`, `не нужен – удали ${p}, нужен – перенеси в другую папку. Потом повтори sync`),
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
  // --- agents
  expectedVisible: () => L('expected to be visible', 'должно быть видно'),
  agentAbsent: () => L('not on this computer', 'нет на этом компьютере'),
  agentError: why => L(`not checked: ${why}`, `не проверен: ${why}`),
  sees: count => L(`sees ${count}`, `видит ${count}`),
  byFolders: () => L(' (by folders, not asked)', ' (по папкам, без опроса)'),
  byNameOnly: count => L(`started only by you ${count}`, `запускаешь только ты ${count}`),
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
