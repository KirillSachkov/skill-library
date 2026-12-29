// pack publish: everything that will become public first, then the repository.
import { config } from '../config.mjs';
import { fail } from '../errors.mjs';
import { page } from '../github.mjs';
import { L } from '../lang.mjs';
import { ruleText } from '../pack-build.mjs';
import { table } from '../print.mjs';
import * as pub from '../publish.mjs';
import { msg } from '../texts.mjs';

export function publish(name, on) {
  if (!config.packs[name]) fail(msg.noPack(name));
  if (on.off) return off(name, on);
  const { git, stale, ...job } = pub.publication(name, { to: on.to, hidden: on.private, license: on.license, consent: on.accept, apply: on.apply });
  return { code: job.blocked ? 1 : 0, data: { ...job, commit: job.sent ? git.commit : null }, say: () => say(job, on) };
}

const SIGN = { added: '+', removed: '–', changed: '~' };
const licenseOf = s => s.license ?? L('license not stated', 'лицензия не указана');
function say(job, on) {
  console.log(`${L(`Pack ${job.pack}`, `Пак ${job.pack}`)} → ${job.page}`);
  const gone = on.accept ? job.findings.filter(f => f.accepted) : [];
  if (job.sent) {
    console.log(`${job.message.split('\n')[0]}\n${L('Sent', 'Отправлено')}: ${job.changes.length}. ${pub.visibilityOf({ visibility: job.visibility })}`);
    sayReplaced(job, on);
    return sayFindings(L('Went out with your consent', 'Ушло с твоего согласия'), gone);
  }
  if (!job.blocked && !job.changes.length) sayReplaced(job, on);
  if (!job.blocked && !job.changes.length) return console.log(L('The repository already holds this, nothing to send', 'В репозитории уже лежит то же самое, отправлять нечего'));

  console.log(pub.visibilityOf(job));
  console.log(`${L('The commit is signed by', 'Коммит подписан:')} ${job.author.name} <${job.author.email}>. ${pub.signedFor(job)}`);
  if (job.created.length) console.log(L(`The library gets: ${job.created.join(', ')}. To say more in README, edit it there`, `В библиотеке появится: ${job.created.join(', ')}. Рассказать в README больше можно там же`));
  sayReplaced(job, on);
  console.log(`\n${L('Skills', 'Скиллы')}: ${job.skills.length}`);
  table(job.skills.map(s => [s.name, s.key === s.name ? '' : `skills/${s.key}`, s.source ?? (s.doubt ? L(`yours or by ${s.doubt}`, `твой или от ${s.doubt}`) : s.unknown ? L('whose is unknown', 'чей, неизвестно') : L('yours', 'твой')), licenseOf(s)]));
  // The first time every file is new. Later only what changes is worth reading.
  console.log(`\n${L('Files', 'Файлы')}: ${job.files.length}${job.empty ? '' : L(`, change: ${job.changes.length}`, `, меняется: ${job.changes.length}`)}`);
  for (const { file, change } of job.changes) console.log(`  ${SIGN[change]} ${file}`);
  for (const note of job.notes) console.log(`\n${note}`);

  const open = job.findings.filter(f => !f.accepted);
  sayFindings(L('Will go out with your consent', 'Уйдёт с твоего согласия'), gone);
  if (job.stops.length || open.length) console.log(`\n${L('Nothing is written or sent until this is settled', 'Пока это не решено, ничего не запишется и не уйдёт')}`);
  sayStops(job);
  if (open.length && on.accept && on.apply) console.log(L('The last plan did not show this, so --accept does not let it out. Read it. To let it out, repeat the same command', 'В прошлом плане этого не было, поэтому --accept его не выпускает. Прочитай. Чтобы выпустить, повтори ту же команду'));
  else if (open.length) console.log(L('Correct the text, or let it out as it is: the same command with --accept. The consent holds until the line changes, and the word whose a skill is – for good', 'Исправь текст или выпусти как есть: та же команда с --accept. Согласие действует, пока строка не изменится, а ответ, чей скилл, – насовсем'));
  if (!job.blocked) console.log(`\n${msg.thisIsPlan()}`);
}

// The license is the person's own text: that it gives way is said also when nothing goes to the repository.
function sayReplaced({ replaced, blocked }, { apply }) {
  if (!replaced.length) return;
  const files = replaced.join(', ');
  console.log(apply && !blocked ? L(`The new license stands in place of ${files}. To bring the former one back: skl undo --apply`, `Новая лицензия встала вместо ${files}. Вернуть прежнюю: skl undo --apply`) : L(`The new license will replace ${files}. The former one can be brought back: skl undo`, `Новая лицензия заменит ${files}. Прежнюю можно вернуть: skl undo`));
}

function sayStops(job) {
  for (const s of job.stops) console.log(`  ${s.text}${s.fix ? `\n    → ${s.fix}` : ''}`);
  if (job.foreign) sayForeign(job);
  sayFindings(L('Look at these places', 'Посмотри эти места'), job.findings.filter(f => !f.accepted));
}

const stateOf = far => (!far.sent ? L('not sent yet', 'ещё не отправлен') : far.behind ? `${L('behind', 'отстаёт')}: ${far.text}` : L('up to date', 'свежий'));

// Every published pack in one line: its address, how far it is behind and what sends the rest.
export const standingLine = far => `${far.pack} → ${far.page} – ${stateOf(far)}`;
export function sayStanding(packs) {
  if (!packs.length) return;
  console.log(`\n${L('Published packs', 'Опубликованные паки')}`);
  table(packs.map(far => [far.pack, far.page, stateOf(far)]));
  sayFixes(packs);
}
// An address with a password in it: what to do, in every list of packs.
export const sayCures = list => list.forEach(c => console.log(`\n${c.text}`));
export const sayFixes = packs => [...new Set(packs.map(p => p.fix).filter(Boolean))].forEach(fix => console.log(`  → ${fix}`));

// The packs of "skl save": what goes or has gone, what stands and why.
export function sayPacks(packs, title) {
  if (!packs.length) return;
  console.log(`\n${title}:`);
  for (const { pack, page, lag, held, result, job, error } of [...packs.filter(p => !p.held), ...packs.filter(p => p.held)]) {
    console.log(`${held ? '\n' : ''}  ${pack} → ${page}  ${result === 'sent' ? job.message.split('\n')[0] : lag.text}`);
    if (result === 'same') console.log(`  ${L('The repository already holds this, nothing to send', 'В репозитории уже лежит то же самое, отправлять нечего')}`);
    if (result === 'failed') console.log(`  ${L('Not sent', 'Не отправлен')}: ${error}`);
    // The whole plan with its notes is not shown here, and this one is about what readers will miss.
    if (!held && job.unseen) console.log(`  ${job.unseen}`);
    if (result !== 'stopped') continue;
    console.log(`  ${L('Stopped, nothing of it is sent', 'Остановлен, ничего из него не уйдёт')}:`);
    sayStops(job);
    if (job.findings.some(f => !f.accepted)) console.log(L(`  Correct the text in the library, or let it out as it is: skl pack publish ${pack} --accept`, `  Исправь текст в библиотеке или выпусти как есть: skl pack publish ${pack} --accept`));
    else console.log(L(`  To look at everything: skl pack publish ${pack}`, `  Посмотреть всё: skl pack publish ${pack}`));
  }
  if (packs.some(p => p.held)) console.log(L('\nThe library is saved in any case, and the next skl save --apply tries these packs again', '\nБиблиотека сохраняется в любом случае, а эти паки попробует отправить следующий skl save --apply'));
}

// One thing in many places is one question.
function sayFindings(title, findings) {
  if (!findings.length) return;
  console.log(`\n${title}:`);
  const groups = new Map();
  for (const f of findings) {
    const key = `${f.rule}\0${f.what ?? f.text}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  for (const [first, ...rest] of groups.values()) {
    console.log(`  ${ruleText(first.rule)}${first.what && !first.text.includes(first.what) ? ` (${first.what})` : ''}: ${where(first)}\n      ${first.text}`);
    if (rest.length) console.log(`      ${L('also', 'ещё')}: ${rest.slice(0, 5).map(where).join(', ')}${rest.length > 5 ? L(` and ${rest.length - 5} more`, ` и ещё ${rest.length - 5}`) : ''}`);
  }
}
const where = f => `${f.at}${f.line ? `:${f.line}` : ''}`;

function sayForeign({ foreign, pack }) {
  console.log(L(`  Its files are in ${foreign.folder}`, `  Его файлы лежат в ${foreign.folder}`));
  table(foreign.files.map(f => [`  ${SIGN[f.change]} ${f.file}`, `→ ${f.at ?? L('the program writes this file itself', 'этот файл программа собирает сама')}`]));
  console.log(L(
    `  Needed – take the text into the library, to the place named on the right, and repeat. Not needed – revert the commit in the repository.\n  If you sent it yourself from another computer, bring the library here first: skl pull. Then: skl pack publish ${pack}`,
    `  Правка нужна – возьми текст в библиотеку, в место справа, и повтори. Не нужна – отмени коммит в самом репозитории.\n  Если это отправил ты с другого компьютера, сначала забери библиотеку: skl pull. Затем: skl pack publish ${pack}`,
  ));
}

function off(name, on) {
  const to = config.packs[name].publish ?? fail(L(`The pack ${name} is not published`, `Пак ${name} не опубликован`));
  if (on.apply) pub.unmark(name);
  return {
    data: { pack: name, to, off: Boolean(on.apply) },
    say: () => console.log(`${on.apply ? L(`The pack ${name} no longer goes to ${page(to)}`, `Пак ${name} больше не уходит в ${page(to)}`) : L(`The pack ${name} will no longer go to ${page(to)}`, `Пак ${name} перестанет уходить в ${page(to)}`)}. ${L('The repository stays as it is, delete it yourself if you do not need it', 'Репозиторий останется как есть; не нужен – удали его сам')}${on.apply ? '' : `\n${msg.thisIsPlan()}`}`),
  };
}

// A pack that has a repository is renamed or deleted: what happens to the repository is said beside the plan.
export function stays(name, next, run) {
  const to = config.packs[name]?.publish;
  const answer = run();
  if (!to) return answer;
  const note = next
    ? L(`Its repository ${page(to)} keeps the address and learns the new name with the next sending: skl pack publish ${next}`, `Репозиторий ${page(to)} останется по тому же адресу и узнает новое имя со следующей отправкой: skl pack publish ${next}`)
    : L(`Its repository ${page(to)} stays as it is, delete it yourself if you do not need it`, `Репозиторий ${page(to)} останется как есть; не нужен – удали его сам`);
  return { ...answer, data: { ...answer.data, repository: to }, say: () => (answer.say(), console.log(note)) };
}
