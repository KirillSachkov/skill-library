// What the repository of a pack holds besides skills: skill-pack.json, written for programs, and README in two languages.
// The person writes README. The parts that follow from the pack stand between marks and are written here anew each time:
//   <!-- skl:install --> … <!-- /skl:install -->
import fs from 'node:fs';
import path from 'node:path';
import { fail } from './errors.mjs';
import { bare } from './files.mjs';
import { drawFlow, flowLabel } from './flow-picture.mjs';
import { page, slug } from './github.mjs';
import { L } from './lang.mjs';
import { visible } from './safe.mjs';
import { packDir } from './store.mjs';

// --- skill-pack.json

export const DESCRIPTION = 'skill-pack.json';
const FORMAT = 1;
const LIMITS = { file: 1 << 18, name: 200, when: 1000 };

// skills: [{ name, from, license }], from is the author's address and is absent for the skills of the pack's own author.
export const describe = ({ name, when, skills, needs }) =>
  `${JSON.stringify({ format: FORMAT, name, when, skills: skills.map(s => ({ name: s.name, ...(s.from && { from: s.from }), license: s.license })), needs }, null, 2)}\n`;

// The description in a repository, or null when it is not a pack. Somebody else wrote it, so nothing in it is taken on trust.
export function readDescription(repo) {
  const file = path.join(repo, DESCRIPTION);
  if (!fs.existsSync(file)) return null;
  const bad = why => fail(`${DESCRIPTION}: ${why}`, 'bad-pack');
  if (fs.statSync(file).size > LIMITS.file) bad(L('too big for a description', 'слишком большой для описания'));
  let pack;
  try {
    pack = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    // The parser repeats a piece of the text.
    bad(visible(e.message));
  }
  if (pack?.format > FORMAT) bad(L('written by a newer version of the program. Update it: skl upgrade --apply', 'записан более новой программой. Обнови свою: skl upgrade --apply'));
  if (pack?.format !== FORMAT) bad(L('no "format"', 'нет format'));
  const isName = n => typeof n === 'string' && n.length <= LIMITS.name && /^[a-z0-9][a-z0-9._-]*$/i.test(n);
  const names = list => Array.isArray(list) && list.every(isName);
  const { name, when = '', skills, needs = {} } = pack ?? {};
  if (!isName(name) || !/^[a-z0-9-]+$/.test(name) || typeof when !== 'string') bad(L('no name of the pack', 'нет имени пака'));
  const listed = new Set(Array.isArray(skills) ? skills.map(s => s?.name) : []);
  if (!listed.size || listed.size !== skills.length || !names([...listed])) bad(L('no list of skills', 'нет списка скиллов'));
  if (typeof needs !== 'object' || !needs || ![...Object.keys(needs), ...Object.values(needs).flat()].every(n => listed.has(n)) || !Object.values(needs).every(names)) bad(L('wrong "needs"', 'неверные needs'));
  // The purpose is shown to a person and to an agent: one line, without invisible characters.
  return { name, when: when.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, LIMITS.when), skills: skills.map(({ name: n, from, license }) => ({ name: n, from: typeof from === 'string' ? from : null, license: typeof license === 'string' ? license : null })), needs: bare(needs) };
}

// --- The pictures of the order, for both languages and both themes of GitHub

export const pictureOf = (lang, theme) => `flow/${lang}-${theme}.svg`;
export const pictures = flow => Object.values(READMES).flatMap(lang => ['light', 'dark'].map(theme => [pictureOf(lang, theme), drawFlow(flow, { lang, theme })]));

// --- README

export const READMES = { 'README.md': 'en', 'README.ru.md': 'ru' };
const both = lang => (en, ru) => (lang === 'ru' ? ru : en);
const PROGRAM = 'https://github.com/KirillSachkov/skill-library';
const PARTS = ['flow', 'skills', 'install', 'update', 'authors'];
const mark = part => `<!-- skl:${part} -->\n<!-- /skl:${part} -->`;
// Only these are the program's. Whatever stands in any other mark is the person's text: it is searched and goes out as it is.
const MARKED = new RegExp(`(<!-- skl:(${PARTS.join('|')}) -->)([\\s\\S]*?)(<!-- \\/skl:\\2 -->)`, 'g');
const ANY = /<!--\s*\/?skl:[^>]*-->/g;

// Good enough to be published as it is: the person replaces the words when they have better ones.
export function stub(lang, { name, when }) {
  const say = both(lang);
  return `# ${name}

${say('English · [Русский](README.ru.md)', '[English](README.md) · Русский')}

**${say('When you need it', 'Когда пригодится')}:** ${when}

${say(
    'This is a pack of skills for AI agents: Claude Code, Codex, Cursor and others. A skill is an instruction the agent takes by itself when your task calls for it.',
    'Это пак скиллов для ИИ-агентов: Claude Code, Codex, Cursor и других. Скилл – инструкция, которую агент берёт сам, когда она подходит к задаче.',
  )}

## ${say('Start', 'С чего начать')}

${say('Install the pack (below), open a new chat with your agent and say what you want to do:', 'Поставь пак (ниже), открой новый чат с агентом и скажи, что хочешь сделать:')}

> ${say('Here is my task: … Choose the skill that fits it, tell me why, and start.', 'Вот моя задача: … Выбери подходящий скилл, скажи почему и начинай.')}

## ${say('Skills', 'Скиллы')}

${mark('flow')}

${mark('skills')}

## ${say('Install', 'Установка')}

${mark('install')}

## ${say('Update', 'Обновление')}

${mark('update')}

## ${say('Authors and license', 'Авторы и лицензия')}

${mark('authors')}
`;
}

const cell = text => text.replace(/\s+/g, ' ').replace(/(?!\u200D)[\p{Cc}\p{Cf}]/gu, '').replaceAll('|', '\\|').replaceAll('<', '&lt;').trim();
function firstSentence(text) {
  const flat = text.replace(/\s+/g, ' ').trim();
  const end = flat.match(/^.{20,}?[.!?](?=\s|$)/)?.[0] ?? flat;
  return cell(end.length > 160 ? `${end.slice(0, 159).replace(/\s+\S*$/, '')}…` : end);
}
const authorLink = from => `[${slug(from) ?? from}](${page(from)})`;

// about: { to, license: { kind, file }, skills: [{ name, description, source, license, notice }] }. Someone's skill has a source, notice is its license file.
// flow: what src/flow.mjs has read, when the pack has a description of its order.
function parts(lang, { to, license, skills, flow }) {
  const say = both(lang);
  const address = slug(to) ?? to;
  const owner = slug(to)?.split('/')[0];
  const mine = owner ? `[${owner}](https://github.com/${owner})` : say('the author of the pack', 'автор пака');
  const theirs = skills.filter(s => s.source);
  const table = (head, rows) => [head, head.map(() => '---'), ...rows].map(r => `| ${r.join(' | ')} |`).join('\n');
  return {
    flow: flow && `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="${pictureOf(lang, 'dark')}">
  <img alt="${flowLabel(flow, lang).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')}" src="${pictureOf(lang, 'light')}" width="440">
</picture>`,
    skills: table(
      [say('Skill', 'Скилл'), say('What it does', 'Что делает'), say('Author', 'Автор')],
      skills.map(s => [`[${s.name}](skills/${s.name}/SKILL.md)`, firstSentence(s.description), s.source ? authorLink(s.source) : mine]),
    ),
    install: `${say('**With your agent.** Send it this in the project that needs the skills:', '**Через агента.** Отправь ему это в проекте, которому нужны скиллы:')}

\`\`\`text
${say(`Read ${page(to)} and install its skills into this project. Show me what will change first.`, `Прочитай ${page(to)} и поставь скиллы оттуда в этот проект. Сначала покажи, что изменится.`)}
\`\`\`

${say(
      `**With [skl](${PROGRAM}).** It keeps the skills of all your agents and projects in one folder and brings their updates. Run it in the folder of a project that is in Git; without \`--apply\` a command only shows its plan:`,
      `**Через [skl](${PROGRAM}/blob/main/README.ru.md).** Команда держит скиллы всех агентов и проектов в одной папке и приносит обновления. Запускай в папке проекта, который лежит в Git; без \`--apply\` команда только показывает план:`,
    )}

\`\`\`sh
skl add . ${address} --apply         # ${say('into this project', 'в этот проект')}
skl add global ${address} --apply    # ${say('for all projects of this computer', 'для всех проектов этого компьютера')}
\`\`\`

${say('There is no `skl` yet? It needs Git and Node.js 20 or newer:', 'Команды `skl` ещё нет? Ей нужны Git и Node.js 20 или новее:')}

\`\`\`sh
npm install -g ${PROGRAM}/releases/latest/download/skill-library.tgz
skl init --apply
\`\`\`

${say('**Without skl.** Git and Node.js are enough:', '**Без skl.** Хватит Git и Node.js:')}

\`\`\`sh
npx -y skills add ${address} --skill "*" -y       # ${say('into this project', 'в этот проект')}
npx -y skills add ${address} --skill "*" -g -y    # ${say('for all projects of this computer', 'для всех проектов этого компьютера')}
\`\`\`

${say('Then open a new chat. The agent should see there:', 'Затем открой новый чат. Агент должен видеть там:')} ${skills.map(s => `\`${s.name}\``).join(', ')}.`,
    update: `${say('With `skl`: the first command shows what is new, the others take it. Your own edits stay.', 'Через `skl`: первая команда показывает новое, остальные его берут. Твои правки останутся.')}

\`\`\`sh
skl update
skl update --apply    # ${say('with --new it also takes the skills that have appeared in the pack', 'с --new возьмёт и скиллы, которые появились в паке')}
skl sync --apply
\`\`\`

${say('Without `skl`, in the project. For the skills of all projects repeat the installation instead.', 'Без `skl`, в проекте. Для скиллов всех проектов вместо этого повтори установку.')}

\`\`\`sh
npx -y skills update -p -y --discover
\`\`\``,
    authors: [
      say(`The pack: ${mine}, [${license.kind ?? 'license'}](${license.file}).`, `Пак: ${mine}, [${license.kind ?? 'лицензия'}](${license.file}).`),
      ...(theirs.length
        ? [
            say('The skills of other authors keep their licenses:', 'Чужие скиллы остаются под лицензиями своих авторов:'),
            table([say('Skill', 'Скилл'), say('Author', 'Автор'), say('License', 'Лицензия')], theirs.map(s => [s.name, authorLink(s.source), s.notice ? `[${s.license ?? say('its text', 'текст')}](skills/${s.name}/${s.notice})` : say('not stated', 'не указана')])),
          ]
        : []),
    ].join('\n\n'),
  };
}

// A README written before the pack got its order has no place for the scheme. In words, or null when all is well.
export function unshown(pack) {
  const at = packDir(pack);
  const files = Object.keys(READMES).filter(f => at && fs.existsSync(path.join(at, f)) && !fs.readFileSync(path.join(at, f), 'utf8').includes('<!-- skl:flow -->'));
  return files.length ? L(`The scheme is not seen in ${files.join(', ')}. Put these two lines where it belongs: ${mark('flow').replace('\n', ' ')}`, `Схемы не видно в ${files.join(', ')}. Поставь эти две строки там, где ей место: ${mark('flow').replace('\n', ' ')}`) : null;
}

export function fill(text, lang, about) {
  const written = parts(lang, about);
  return text.replace(MARKED, (_, open, part, __, close) => (written[part] ? `${open}\n\n${written[part]}\n\n${close}` : `${open}\n${close}`));
}
// The person's words alone, on the same lines: what stands between the marks will be written anew.
export const ownWords = text => text.replace(MARKED, (_, open, part, body, close) => open + body.replace(/[^\n]+/g, '') + close);
// absent: marks the person has taken out (of the scheme unshown() tells), broken: those without an end, strange: marks the program does not know, by their names, or as they stand when only the spelling is wrong.
export function marksOf(text) {
  const there = [...text.matchAll(MARKED)].map(m => m[2]);
  const ours = new Set(PARTS.flatMap(p => [`<!-- skl:${p} -->`, `<!-- /skl:${p} -->`]));
  const all = [...text.matchAll(ANY)].map(m => m[0]);
  const nameOf = mark => mark.replace(/^<!--\s*\/?|\s*-->$/g, '');
  const said = mark => (PARTS.some(p => nameOf(mark) === `skl:${p}`) ? mark : nameOf(mark));
  const open = PARTS.filter(p => all.includes(`<!-- skl:${p} -->`));
  return { absent: PARTS.filter(p => !open.includes(p) && p !== 'flow'), broken: open.filter(p => !there.includes(p)), strange: [...new Set(all.filter(m => !ours.has(m)).map(said))].map(visible) };
}
