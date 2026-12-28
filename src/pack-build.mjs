// Builds the repository of a published pack from the library in a temporary folder and says what stands in the way.
// Nothing is written outside that folder.
import fs from 'node:fs';
import path from 'node:path';
import { config, lock } from './config.mjs';
import { digest, files, stat, temporaryDir } from './files.mjs';
import { L } from './lang.mjs';
import { hidden, personal, RULES as PERSONAL, search, shownBy } from './leaks.mjs';
import { isNotice, judge, licensesIn } from './licenses.mjs';
import { describe, DESCRIPTION, fill, marksOf, ownWords, READMES } from './pack-files.mjs';
import { recordedAddress } from './packs.mjs';
import { holdsPassword, visible } from './safe.mjs';
import { isAccepted, RULES as DANGERS, scan } from './scan.mjs';
import { description, flaws } from './skill-file.mjs';
import { authorFolders } from './sources.mjs';
import { authorship, claimed, has, nameOf, outgoing, outgoingPrint, OWN, packDir, PACKS, publicKey, sourceDir, staying } from './store.mjs';

// The skills of a pack as others will get them: name@public goes out in place of the skill, under its plain name.
export function members(pack) {
  return config.packs[pack].skills.map(listed => {
    const name = nameOf(listed);
    const open = publicKey(listed);
    return { name, listed, key: has(open) ? open : listed };
  });
}
const needsOf = ({ listed, key }) => [...new Set((config.needs?.[key] ?? config.needs?.[listed] ?? []).map(nameOf))].sort();
const needsIn = list => Object.fromEntries(list.map(m => [m.name, needsOf(m)]).filter(([, needs]) => needs.length));

// Fingerprints of everything the repository is built from. The library folder is enough, so a comparison is quick and needs no network.
// open: skills that go out from their text for everybody. When it vanishes one day, the common text must not take its place in silence.
export function prints(pack) {
  const list = members(pack).filter(m => has(m.key));
  return {
    skills: Object.fromEntries(list.map(m => [m.name, outgoingPrint(sourceDir(m.key), `${OWN}/${m.key}`)])),
    files: packDir(pack) ? outgoingPrint(packDir(pack), `${PACKS}/${pack}`) : null,
    open: list.filter(m => m.key === publicKey(m.name)).map(m => m.name),
    about: digest(JSON.stringify([pack, config.packs[pack].when ?? '', list.map(m => [m.name, authorship(m.key)?.from ?? null]), needsIn(list)])),
  };
}

const OTHER = {
  license: () => L('The program does not know this license, only a person can read it', 'Этой лицензии программа не знает, прочесть её может только человек'),
  author: () => L('Somebody else has written this skill, or may have', 'Этот скилл написал другой автор или мог написать'),
  open: () => L('The public text is gone, the common one would go', 'Публичного текста больше нет, вместо него уйдёт общий'),
};
export const ruleText = rule => (PERSONAL[rule] ?? OTHER[rule] ?? DANGERS[rule][1])();

// { dir, places: file of the repository → its place in the library, skills, stops, findings, notes }
// A stop is lifted by a change in the library, a finding also by the person's consent.
// sent: the skills of the last sending, opened: those of them that went out from their public text.
export function build(pack, { to, author, opened = [], sent = [] }) {
  const dir = path.join(temporaryDir('skl-pack-'), 'repository');
  fs.mkdirSync(dir);
  const places = new Map();
  const [stops, findings, notes, skills] = [[], [], [], []];
  const stop = (code, text, fix) => stops.push({ code, text, ...(fix && { fix }) });
  // The consent is for one thing in one whole line of one file in one repository: other lines may change, this one may not.
  const find = (rule, file, { line = null, text, raw = text, what = null, thing = what, print }, accepted = false) => {
    const key = digest(['publish', to, rule, file, thing ?? '', print ?? raw].join('\0'));
    const [plainFile, at, shown, said] = [hidden(file)[0], hidden(places.get(file) ?? file)[0], text, what ?? ''].map(visible);
    findings.push({ rule, file: plainFile, at, line, text: shown, what: said || null, key, accepted: accepted || Object.hasOwn(lock.accepted ?? {}, key) });
  };

  const list = members(pack);
  if (!list.length) stop('empty', L('The pack has no skills', 'В паке нет скиллов'), `skl pack add ${pack} <skill>`);
  const names = new Set(list.map(m => m.name));
  // The whole skill was renamed or deleted by hand: a newcomer may be the same skill, now with the text that was not for everybody.
  const orphans = opened.filter(n => !names.has(n) && !has(n));
  const texts = new Map();
  for (const m of list) {
    const other = skills.find(s => s.name === m.name);
    if (other) {
      if (other.key !== m.key) stop('versions', L(`Two versions of one skill in the pack: ${other.key} and ${m.key}`, `В паке две версии одного скилла: ${other.key} и ${m.key}`), `skl pack drop ${pack} ${m.listed}`);
      continue;
    }
    if (!has(m.key)) {
      stop('no-skill', L(`The library has no ${m.key}`, `В библиотеке нет ${m.key}`), `skl pack drop ${pack} ${m.listed}`);
      continue;
    }
    for (const need of needsOf(m)) if (!names.has(need)) stop('needs', L(`${m.name} does not work without ${need}, and the pack does not have it`, `${m.name} не работает без ${need}, а в паке его нет`), `skl pack add ${pack} ${need}`);
    const about = place(m, { pack, dir, places, stop, find, notes });
    texts.set(m.name, about.published);
    skills.push(about.skill);
    const lost = m.key === publicKey(m.name) ? [] : opened.includes(m.name) ? [m.name] : sent.includes(m.name) ? [] : orphans;
    if (lost.length)
      find('open', `${OWN}/${m.name}/SKILL.md`, {
        text: L(`The last time ${lost.join(', ')} went out from ${OWN}/${publicKey(lost[0])}, now ${OWN}/${m.key} would go. Its own text for everybody: skl variant ${m.key} public`, `В прошлый раз ${lost.join(', ')} уходил из ${OWN}/${publicKey(lost[0])}, теперь уйдёт ${OWN}/${m.key}. Сделать отдельный текст для всех: skl variant ${m.key} public`),
        what: m.key,
        print: outgoingPrint(sourceDir(m.key), `${OWN}/${m.key}`),
      });
  }

  const mine = packDir(pack);
  for (const file of mine ? outgoing(mine, `${PACKS}/${pack}`) : []) {
    if (file === DESCRIPTION || file.startsWith(`${OWN}/`)) {
      stop('taken', L(`${PACKS}/${pack}/${file}: the program writes this file itself`, `${PACKS}/${pack}/${file}: этот файл программа собирает сама`), L('move it to another place', 'перенеси его в другое место'));
      continue;
    }
    copy(path.join(mine, file), path.join(dir, file));
    places.set(file, `${PACKS}/${pack}/${file}`);
  }
  const [licenseFile] = mine ? licensesIn(mine).map(f => path.basename(f)) : [];
  const license = { kind: licenseFile ? judge(licensesIn(mine)).kind : null, file: licenseFile ?? 'LICENSE' };
  if (!licenseFile) stop('license', L(`The pack itself has no license: ${PACKS}/${pack}/LICENSE`, `У самого пака нет лицензии: ${PACKS}/${pack}/LICENSE`), `skl pack publish ${pack} --license MIT`);
  for (const s of skills) if (!s.source) s.license ??= license.kind ?? 'custom';
  fs.writeFileSync(path.join(dir, DESCRIPTION), describe({ name: pack, when: config.packs[pack].when ?? '', skills, needs: needsIn(list) }));
  places.set(DESCRIPTION, `skills.json, ${pack}`);
  for (const [file, lang] of Object.entries(READMES)) {
    const at = path.join(dir, file);
    if (!fs.existsSync(at)) continue;
    const text = fs.readFileSync(at, 'utf8');
    const { absent, broken, strange } = marksOf(text);
    if (broken.length) stop('marks', L(`${places.get(file)}: no end mark <!-- /skl:${broken[0]} -->`, `${places.get(file)}: нет закрывающей метки <!-- /skl:${broken[0]} -->`));
    if (absent.length) notes.push(L(`${file} has no marks for: ${absent.join(', ')}. The program adds nothing there`, `В ${file} нет меток: ${absent.join(', ')}. Программа туда ничего не добавит`));
    if (strange.length) notes.push(L(`${file} has marks the program does not know: ${strange.join(', ')}. What stands there is your text and goes out as it is`, `В ${file} есть незнакомые программе метки: ${strange.join(', ')}. Всё, что в них стоит, – твой текст, он уйдёт как есть`));
    fs.writeFileSync(at, fill(text, lang, { to, license, skills }));
  }

  const some = (files, n = 8) => `${files.slice(0, n).map(visible).join(', ')}${files.length > n ? L(` and ${files.length - n} more`, ` и ещё ${files.length - n}`) : ''}`;
  const left = [...(mine ? staying(mine, `${PACKS}/${pack}`) : []), ...skills.flatMap(s => staying(sourceDir(s.key), `${OWN}/${s.key}`))];
  if (left.length) notes.push(L(`These files stay on this computer, because Git ignores them or because they hold keys, like .env: ${some(left)}`, `Эти файлы останутся на этом компьютере: их не берёт Git, или в них лежат ключи, как в .env: ${some(left)}`));
  const who = personal({ to, author, names: [pack, ...names], sources: skills.map(s => s.source).filter(s => s && !isClosed(s)) });
  const blind = lookAll({ dir, places, published: new Map([...texts].map(([name, text]) => [name, shownBy(text, who)])), mine, pack, skills, find }, who);
  if (blind.length) notes.push(L(`The program does not look inside PDF, Office files, archives, pictures and other binary files. Look at them yourself: ${some(blind, 12)}`, `Внутрь PDF, файлов Office, архивов, картинок и других двоичных файлов программа не смотрит. Посмотри их сам: ${some(blind, 12)}`));
  const { projects, user } = who.skipped;
  if (projects.length) notes.push(L(`Names of projects too common to look for as words: ${projects.join(', ')}. Only their folders and repositories were looked for. If a word must not become public, add it to "private" in skills.json: "private": ["${projects[0]}"]`, `Имена проектов, слишком обычные, чтобы искать их как слова: ${projects.join(', ')}. Искались только их папки и репозитории. Если слово не должно стать публичным, добавь его в "private" файла skills.json: "private": ["${projects[0]}"]`));
  if (user) notes.push(L(`The user name of this computer, ${user}, is too common to look for. If you go by another name that must not become public, add it to "private" in skills.json: "private": ["name"]`, `Имя пользователя этого компьютера, ${user}, слишком обычное, чтобы его искать. Если есть другое имя, которое не должно стать публичным, добавь его в "private" файла skills.json: "private": ["имя"]`));
  return { dir, places, skills, stops, findings, notes };
}

// An address nobody else could open, or one that would give a password away: it must not come to README and to the description of the pack.
const isClosed = source => /^file:/i.test(source) || holdsPassword(source);

// One skill with the license of its author.
function place({ name, key }, { pack, dir, places, stop, find, notes }) {
  const from = sourceDir(key);
  const at = `${OWN}/${name}`;
  for (const file of outgoing(from, `${OWN}/${key}`)) {
    copy(path.join(from, file), path.join(dir, at, file));
    places.set(`${at}/${file}`, `${OWN}/${key}/${file}`);
  }
  const flaw = flaws(from, name);
  if (flaw) notes.push(L(`Some agents will skip ${key}: ${flaw}`, `Часть агентов пропустит ${key}: ${flaw}`));
  const skill = { name, key, from: null, source: null, license: null, notice: null, description: description(from) ?? '' };
  const origin = authorship(key);
  if (!origin) {
    const by = claimed(key);
    if (by)
      find('author', `${at}/SKILL.md`, {
        text: by.sure
          ? L(`${key} was copied from ${by.from}. Take it from the author: skl get ${by.from}. Or let it out if you may pass it on`, `${key} скопирован у ${by.from}. Возьми его у автора: skl get ${by.from}. Или выпусти, если его можно передавать другим`)
          : L(`Nobody knows where ${key} came from, and the library has a skill with this name by ${by.from}. If it is the same one, take it from the author: skl get ${by.from}. If it is yours, or you may pass it on, let it out`, `Откуда взялся ${key}, неизвестно, а в библиотеке есть скилл с этим именем от ${by.from}. Если это он, возьми его у автора: skl get ${by.from}. Если он твой или его можно передавать другим, выпусти`),
        what: by.from,
        print: by.from,
      });
    if (by?.sure) Object.assign(skill, { from: by.from, source: recordedAddress(by.from).source });
    skill.doubt = by && !by.sure ? recordedAddress(by.from).source : null;
    // A license inside a skill of the person's own may mean that somebody else wrote it.
    const own = licensesIn(from);
    if (own.length) judgeLicense(own.map(f => [f, `${at}/${path.basename(f)}`]), skill, null, find);
    return { skill, published: '' };
  }
  const { source, name: theirName } = recordedAddress(origin.from);
  Object.assign(skill, { from: origin.from, source });
  if (isClosed(source))
    stop(
      'closed-author',
      L(`${name} came from an address that others cannot open or must not see: ${source}. It would be written into README and ${DESCRIPTION}`, `${name} пришёл с адреса, который другие не откроют или не должны видеть: ${source}. Он попал бы в README и ${DESCRIPTION}`),
      L(`take the skill from the public repository of its author: skl get owner/repo@${theirName}, or: skl pack drop ${pack} ${name}`, `возьми скилл из публичного репозитория автора: skl get владелец/репозиторий@${theirName}, или убери: skl pack drop ${pack} ${name}`),
    );
  const commit = origin.commit ?? lock.sources[source];
  const { repo, skill: theirs } = authorFolders(source, commit, theirName);
  // The license inside the skill is stronger than the one of the whole repository.
  const licenses = licensesIn(theirs).length ? licensesIn(theirs) : licensesIn(repo);
  for (const folder of [repo, theirs])
    for (const file of fs.readdirSync(folder).filter(f => isNotice(f) && stat(path.join(folder, f)).isFile())) {
      copy(path.join(folder, file), path.join(dir, at, file));
      if (!places.has(`${at}/${file}`)) places.set(`${at}/${file}`, `${source}: ${file}`);
    }
  const none = () => stop('no-license', L(`${name} by ${source}: no license that lets others pass it on`, `${name}, автор ${source}: нет лицензии, по которой его можно передавать другим`), L(`ask the author for one, or: skl pack drop ${pack} ${name}`, `попроси её у автора или убери скилл: skl pack drop ${pack} ${name}`));
  judgeLicense(licenses.map(f => [f, `${at}/${path.basename(f)}`]), skill, none, find);
  const published = [...new Set([...files(theirs).map(f => path.join(theirs, f)), ...licensesIn(repo)])].filter(f => stat(f).isFile()).map(f => fs.readFileSync(f)).filter(body => !body.includes(0)).map(String).join('\n');
  return { skill, published };
}

// refuse: what to do when the author keeps every right. Without it a person is asked, as about a license nobody knows.
function judgeLicense(list, skill, refuse, find) {
  const { state, kind, doubt } = judge(list.map(([at]) => at));
  skill.notice = list[0] && path.posix.basename(list[0][1]);
  skill.license = kind ?? 'custom';
  if (state === 'known') return;
  if (state === 'refused' && refuse) return refuse();
  const [, file] = list.find(([at]) => at === doubt);
  const text = fs.readFileSync(doubt, 'utf8').trim().split('\n').find(l => l.trim())?.trim().slice(0, 160) ?? '';
  find('license', file, { text, print: list.map(([at]) => digest(fs.readFileSync(at, 'utf8'))).join() });
}

// The text keeps its bytes, only the line endings of Git on Windows go: the repository must not depend on the computer.
function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.rmSync(to, { force: true });
  fs.cpSync(from, to, { verbatimSymlinks: true });
  if (stat(to).isSymbolicLink()) return;
  const body = fs.readFileSync(to);
  if (!body.includes(0) && body.includes('\r\n')) fs.writeFileSync(to, Buffer.from(body.toString('latin1').replaceAll('\r\n', '\n'), 'latin1'));
}

// Files whose inside the search cannot read, by the name or by a zero byte. Returns those it has met.
const CLOSED = /\.(pdf|docx?|xlsx?|pptx?|od[tsp]|rtf|epub|zip|gz|tgz|bz2|xz|7z|rar|tar|jar)$/i;
function lookAll({ dir, places, published, mine, pack, skills, find }, who) {
  const folders = [...skills.map(s => [s.key, sourceDir(s.key), `${OWN}/${s.key}`, `${OWN}/${s.name}/`]), ...(mine ? [[`${PACKS}/${pack}`, mine, `${PACKS}/${pack}`, '']] : [])];
  for (const [ref, from, place, prefix] of folders)
    for (const f of scan(ref, from, true, outgoing(from, place))) {
      const file = prefix + f.file;
      // The check shows the beginning of a line, and the consent needs all of it.
      const lines = f.line && fs.readFileSync(path.join(from, f.file), 'utf8').split('\n');
      find(f.rule, file, { line: f.line, ...(lines ? { text: hidden(lines.join('\n'))[f.line - 1].trim().slice(0, 200), raw: lines[f.line - 1].trim() } : { text: hidden(f.text)[0], print: f.key }) }, isAccepted(f));
    }
  const blind = [];
  for (const file of files(dir)) {
    const at = path.join(dir, file);
    const [, name, inside] = file.match(/^skills\/([^/]+)\/(.+)$/) ?? [null, null, file];
    const theirs = published.get(name);
    // The names of the skills themselves are looked at once, in the description of the pack.
    for (const f of search(inside, who, theirs)) find(f.rule, file, { ...f, line: null });
    const body = stat(at).isSymbolicLink() ? Buffer.from(fs.readlinkSync(at)) : fs.readFileSync(at);
    if (body.includes(0) || CLOSED.test(file)) blind.push(places.get(file) ?? file);
    if (body.includes(0)) continue;
    // What the program has written between the marks repeats other files, and those are read on their own.
    const text = READMES[file] ? ownWords(fs.readFileSync(path.join(mine, file), 'utf8')) : body.toString('utf8');
    for (const f of search(text, who, theirs, file === DESCRIPTION)) find(f.rule, file, f);
  }
  return blind;
}
