// pack publish: everything that will become public first, then the repository.
import { config } from '../config.mjs';
import { fail } from '../errors.mjs';
import { page } from '../github.mjs';
import { decide, exclusive } from '../journal.mjs';
import { L } from '../lang.mjs';
import { ruleText } from '../pack-build.mjs';
import { table } from '../print.mjs';
import * as pub from '../publish.mjs';
import { msg } from '../texts.mjs';

export function publish(name, on) {
  if (!config.packs[name]) fail(msg.noPack(name));
  if (on.off) return off(name, on);
  const work = () => {
    const to = pub.destination(name, on.to);
    const author = pub.identity();
    const created = pub.firstFiles(name, to, { license: on.license, author });
    // The library is written before anything is sent, and only when nothing stands in the way.
    const { result: job } = decide({ what: L(`Pack ${name}`, `Пак ${name}`), detail: `→ ${to}`, write: job => Boolean(on.apply) && !job.blocked }, () => {
      const job = pub.prepare(name, to, { hidden: on.private, consent: on.accept, author });
      config.packs[name].publish = to;
      return job;
    });
    const sent = Boolean(on.apply) && !job.blocked && pub.send(job);
    return { ...job, created, sent };
  };
  const { git, ...job } = on.apply ? exclusive(work) : work();
  return { code: job.blocked ? 1 : 0, data: { ...job, commit: job.sent ? git.commit : null }, say: () => say(job, on) };
}

const WORDS = {
  public: () => L('public, everybody can read it', 'публичный, его прочтёт кто угодно'),
  private: () => L('private, only you and those you invite can read it', 'закрытый, его видишь ты и те, кого позовёшь'),
  internal: () => L('internal, your organization can read it', 'внутренний, его видит твоя организация'),
};
const visibility = ({ visibility: v }) =>
  v ? `${L('The repository is', 'Репозиторий')} ${WORDS[v]?.() ?? v}` : L('Who can read the repository is unknown, look at its page', 'Кто видит репозиторий, программа не знает, посмотри на его странице');

function say(job, on) {
  console.log(`${L(`Pack ${job.pack}`, `Пак ${job.pack}`)} → ${job.page}`);
  if (job.sent) return console.log(`${job.message.split('\n')[0]}\n${L('Sent', 'Отправлено')}: ${job.changes.length}. ${visibility(job)}`);
  if (!job.blocked && !job.changes.length) return console.log(L('The repository already holds this, nothing to send', 'В репозитории уже лежит то же самое, отправлять нечего'));

  console.log(job.create ? L(`There is no such repository yet. It will be created: ${WORDS[job.visibility]()}`, `Такого репозитория ещё нет. Он будет создан: ${WORDS[job.visibility]()}`) : visibility(job));
  console.log(L(`The commit is signed by ${job.author.name} <${job.author.email}>: this name and address become public too`, `Коммит подписан: ${job.author.name} <${job.author.email}>. Это имя и адрес тоже станут публичными`));
  if (job.created.length) console.log(L(`The library gets: ${job.created.join(', ')}. To say more in README, edit it there`, `В библиотеке появится: ${job.created.join(', ')}. Рассказать в README больше можно там же`));
  console.log(`\n${L('Skills', 'Скиллы')}: ${job.skills.length}`);
  table(job.skills.map(s => [s.name, s.key === s.name ? '' : `skills/${s.key}`, s.source ?? L('yours', 'твой'), s.license]));
  // The first time every file is new. Later only what changes is worth reading.
  console.log(`\n${L('Files', 'Файлы')}: ${job.files.length}${job.empty ? '' : L(`, change: ${job.changes.length}`, `, меняется: ${job.changes.length}`)}`);
  for (const { file, change } of job.changes) console.log(`  ${{ added: '+', removed: '–', changed: '~' }[change]} ${file}`);
  for (const note of job.notes) console.log(`\n${note}`);

  const open = job.findings.filter(f => !f.accepted);
  sayFindings(L('Will go out with your consent', 'Уйдёт с твоего согласия'), on.accept ? job.findings.filter(f => f.accepted) : []);
  if (job.stops.length || open.length) console.log(`\n${L('Nothing is written or sent until this is settled', 'Пока это не решено, ничего не запишется и не уйдёт')}`);
  sayStops(job);
  if (open.length) console.log(L('Correct the text, or let it out as it is: the same command with --accept. The consent holds until the line changes', 'Исправь текст или выпусти как есть: та же команда с --accept. Согласие действует, пока строка не изменится'));
  if (!job.blocked) console.log(`\n${msg.thisIsPlan()}`);
}

function sayStops(job) {
  for (const s of job.stops) console.log(`  ${s.text}${s.fix ? `\n    → ${s.fix}` : ''}`);
  if (job.foreign) sayForeign(job);
  sayFindings(L('Look at these places', 'Посмотри эти места'), job.findings.filter(f => !f.accepted));
}

// How far the public copy is behind, from the records alone: ~ wiki, + notes
const changed = far =>
  [
    ...[['+', far.added], ['~', far.changed], ['–', far.removed]].flatMap(([sign, names]) => names.map(n => `${sign} ${n}`)),
    ...(far.files ? [L('its own files', 'свои файлы')] : []),
    // Another list of skills is another description too, and that is said already.
    ...(far.about && !far.added.length && !far.removed.length ? [L('its description', 'описание')] : []),
  ].join(', ') || L('the last sending broke off', 'прошлая отправка оборвалась');

const stateOf = far => (!far.sent ? L('not sent yet', 'ещё не отправлен') : far.behind ? `${L('behind', 'отстаёт')}: ${changed(far)}` : L('up to date', 'свежий'));

// Every published pack in one line: its address, how far it is behind and what sends the rest.
export const standingLine = far => `${far.pack} → ${far.page} – ${stateOf(far)}`;
export function sayStanding(packs) {
  if (!packs.length) return;
  console.log(`\n${L('Published packs', 'Публичные паки')}`);
  table(packs.map(far => [far.pack, far.page, stateOf(far)]));
  sayFixes(packs);
}
export const sayFixes = packs => [...new Set(packs.map(p => p.fix).filter(Boolean))].forEach(fix => console.log(`  → ${fix}`));

// The packs of "skl save": what goes or has gone, what stands and why.
export function sayPacks(packs, title) {
  if (!packs.length) return;
  console.log(`\n${title}:`);
  const waits = p => ['stopped', 'failed'].includes(p.result);
  for (const { pack, page, lag, result, job, error } of [...packs.filter(p => !waits(p)), ...packs.filter(waits)]) {
    console.log(`${waits({ result }) ? '\n' : ''}  ${pack} → ${page}  ${result === 'sent' ? job.message.split('\n')[0] : changed(lag)}`);
    if (result === 'same') console.log(`  ${L('The repository already holds this, nothing to send', 'В репозитории уже лежит то же самое, отправлять нечего')}`);
    if (result === 'failed') console.log(`  ${L('Not sent', 'Не отправлен')}: ${error}`);
    if (result !== 'stopped') continue;
    console.log(`  ${L('Stopped, nothing of it is sent', 'Остановлен, ничего из него не уйдёт')}:`);
    sayStops(job);
    if (job.findings.some(f => !f.accepted)) console.log(L(`  Correct the text in the library, or let it out as it is: skl pack publish ${pack} --accept`, `  Исправь текст в библиотеке или выпусти как есть: skl pack publish ${pack} --accept`));
    else console.log(L(`  To look at everything: skl pack publish ${pack}`, `  Посмотреть всё: skl pack publish ${pack}`));
  }
  if (packs.some(waits)) console.log(L('\nThe library is saved in any case, and the next skl save --apply tries these packs again', '\nБиблиотека сохраняется в любом случае, а эти паки попробует отправить следующий skl save --apply'));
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
  table(foreign.files.map(f => [`  ${f.file}`, `→ ${f.at ?? L('the program writes this file itself', 'этот файл программа собирает сама')}`]));
  console.log(L(
    `  Needed – take the text into the library, to the place named on the right, and repeat. Not needed – revert the commit in the repository.\n  If you sent it yourself from another computer, bring the library here first: skl pull. Then: skl pack publish ${pack}`,
    `  Правка нужна – возьми текст в библиотеку, в место справа, и повтори. Не нужна – отмени коммит в самом репозитории.\n  Если это отправил ты с другого компьютера, сначала забери библиотеку: skl pull. Затем: skl pack publish ${pack}`,
  ));
}

function off(name, on) {
  const to = config.packs[name].publish ?? fail(L(`The pack ${name} is not published`, `Пак ${name} не опубликован`));
  const mark = () => delete config.packs[name].publish;
  if (on.apply) exclusive(() => decide({ what: L(`Pack ${name}`, `Пак ${name}`), detail: L('no longer published', 'больше не публикуется') }, mark));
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
