// Builds the repository of a public pack from the library in a temporary folder and says what stands in the way.
// Nothing is written outside that folder.
import fs from 'node:fs';
import path from 'node:path';
import { config, lock } from './config.mjs';
import { digest, files, stat, temporaryDir } from './files.mjs';
import { L } from './lang.mjs';
import { hidden, personal, RULES as PERSONAL, search } from './leaks.mjs';
import { isNotice, judge, licensesIn } from './licenses.mjs';
import { describe, DESCRIPTION, fill, marksOf, ownWords, READMES } from './pack-files.mjs';
import { address } from './packs.mjs';
import { isAccepted, RULES as DANGERS, scan, visible } from './scan.mjs';
import { description, flaws } from './skill-file.mjs';
import { authorFolders } from './sources.mjs';
import { authorship, has, nameOf, outgoing, outgoingPrint, OWN, packDir, PACKS, PUBLIC, sourceDir, staying } from './store.mjs';

// The skills of a pack as others will get them: name@public goes out in place of the skill, under its plain name.
export function members(pack) {
  return config.packs[pack].skills.map(listed => {
    const name = nameOf(listed);
    const mine = `${name}@${PUBLIC}`;
    return { name, listed, key: has(mine) ? mine : listed };
  });
}
const needsOf = ({ listed, key }) => [...new Set((config.needs?.[key] ?? config.needs?.[listed] ?? []).map(nameOf))].sort();
const needsIn = list => Object.fromEntries(list.map(m => [m.name, needsOf(m)]).filter(([, needs]) => needs.length));

// Fingerprints of everything the repository is built from. The library folder is enough, so a comparison is quick and needs no network.
export function prints(pack) {
  const list = members(pack).filter(m => has(m.key));
  return {
    skills: Object.fromEntries(list.map(m => [m.name, outgoingPrint(sourceDir(m.key), `${OWN}/${m.key}`)])),
    files: packDir(pack) ? outgoingPrint(packDir(pack), `${PACKS}/${pack}`) : null,
    about: digest(JSON.stringify([pack, config.packs[pack].when ?? '', list.map(m => [m.name, authorship(m.key)?.from ?? null]), needsIn(list)])),
  };
}

const OTHER = { license: () => L('The program does not know this license, only a person can read it', 'Этой лицензии программа не знает, прочесть её может только человек') };
export const ruleText = rule => (PERSONAL[rule] ?? OTHER[rule] ?? DANGERS[rule][1])();

// { dir, places: file of the repository → its place in the library, skills, stops, findings, notes }
// A stop is lifted by a change in the library, a finding also by the person's consent.
export function build(pack, { to, author }) {
  const dir = path.join(temporaryDir('skl-pack-'), 'repository');
  fs.mkdirSync(dir);
  const places = new Map();
  const [stops, findings, notes, skills] = [[], [], [], []];
  const stop = (code, text, fix) => stops.push({ code, text, ...(fix && { fix }) });
  // The consent is for one line of one file in one repository: other lines may change, this one may not.
  const find = (rule, file, { line = null, text, raw = text, what = null, print }, accepted = false) => {
    const key = digest(['publish', to, rule, file, print ?? raw].join('\0'));
    const [plainFile, at, shown, said] = [hidden(file)[0], hidden(places.get(file) ?? file)[0], text, what ?? ''].map(visible);
    findings.push({ rule, file: plainFile, at, line, text: shown, what: said || null, key, accepted: accepted || Object.hasOwn(lock.accepted ?? {}, key) });
  };

  const list = members(pack);
  if (!list.length) stop('empty', L('The pack has no skills', 'В паке нет скиллов'), `skl pack add ${pack} <skill>`);
  const names = new Set(list.map(m => m.name));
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
    const { absent, broken } = marksOf(text);
    if (broken.length) stop('marks', L(`${places.get(file)}: no end mark <!-- /skl:${broken[0]} -->`, `${places.get(file)}: нет закрывающей метки <!-- /skl:${broken[0]} -->`));
    if (absent.length) notes.push(L(`${file} has no marks for: ${absent.join(', ')}. The program adds nothing there`, `В ${file} нет меток: ${absent.join(', ')}. Программа туда ничего не добавит`));
    fs.writeFileSync(at, fill(text, lang, { to, license, skills }));
  }

  const left = [...(mine ? staying(mine, `${PACKS}/${pack}`) : []), ...skills.flatMap(s => staying(sourceDir(s.key), `${OWN}/${s.key}`))];
  if (left.length) notes.push(L(`Git of the library ignores these files, so they stay on this computer: ${left.slice(0, 8).join(', ')}${left.length > 8 ? ` and ${left.length - 8} more` : ''}`, `Эти файлы Git библиотеки не берёт, поэтому они останутся на этом компьютере: ${left.slice(0, 8).join(', ')}${left.length > 8 ? ` и ещё ${left.length - 8}` : ''}`));
  const who = personal({ to, author, names: [pack, ...names], sources: skills.map(s => s.source).filter(Boolean) });
  lookAll({ dir, places, texts, mine, pack, skills, find }, who);
  const { projects, user } = who.skipped;
  if (projects.length) notes.push(L(`Names of projects too common to look for as words: ${projects.join(', ')}. Only their folders and repositories were looked for. If a word must not become public, add it to "private" in skills.json: "private": ["${projects[0]}"]`, `Имена проектов, слишком обычные, чтобы искать их как слова: ${projects.join(', ')}. Искались только их папки и репозитории. Если слово не должно стать публичным, добавь его в "private" файла skills.json: "private": ["${projects[0]}"]`));
  if (user) notes.push(L(`The user name of this computer, ${user}, is too common to look for. If you go by another name that must not become public, add it to "private" in skills.json: "private": ["name"]`, `Имя пользователя этого компьютера, ${user}, слишком обычное, чтобы его искать. Если есть другое имя, которое не должно стать публичным, добавь его в "private" файла skills.json: "private": ["имя"]`));
  return { dir, places, skills, stops, findings, notes };
}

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
    // A license inside a skill of the person's own may mean that somebody else wrote it.
    const own = licensesIn(from);
    if (own.length) judgeLicense(own.map(f => [f, `${at}/${path.basename(f)}`]), skill, () => {}, find);
    return { skill, published: '' };
  }
  const { source, name: theirName } = address(origin.from);
  Object.assign(skill, { from: origin.from, source });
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
function judgeLicense(list, skill, none, find) {
  const { state, kind } = judge(list.map(([at]) => at));
  skill.notice = list[0] && path.posix.basename(list[0][1]);
  skill.license = kind ?? 'custom';
  if (state === 'refused') none();
  if (state === 'unknown' || (state === 'refused' && !skill.source)) {
    const body = fs.readFileSync(list[0][0], 'utf8');
    find('license', list[0][1], { text: body.trim().split('\n').find(l => l.trim())?.trim().slice(0, 160) ?? '', print: digest(body) });
  }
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

function lookAll({ dir, places, texts, mine, pack, skills, find }, who) {
  const folders = [...skills.map(s => [s.key, sourceDir(s.key), `${OWN}/${s.key}`, `${OWN}/${s.name}/`]), ...(mine ? [[`${PACKS}/${pack}`, mine, `${PACKS}/${pack}`, '']] : [])];
  for (const [ref, from, place, prefix] of folders)
    for (const f of scan(ref, from, true, outgoing(from, place))) {
      const file = prefix + f.file;
      const line = f.line && fs.readFileSync(path.join(from, f.file), 'utf8').split('\n');
      find(f.rule, file, { line: f.line, text: line ? hidden(line.join('\n'))[f.line - 1].trim().slice(0, 200) : hidden(f.text)[0], ...(line ? { raw: f.text } : { print: f.key }) }, isAccepted(f));
    }
  for (const file of files(dir)) {
    const at = path.join(dir, file);
    const [, name, inside] = file.match(/^skills\/([^/]+)\/(.+)$/) ?? [null, null, file];
    const published = texts.get(name) ?? '';
    // The names of the skills themselves are looked at once, in the description of the pack.
    for (const f of search(inside, who, published)) find(f.rule, file, { ...f, line: null });
    const body = stat(at).isSymbolicLink() ? Buffer.from(fs.readlinkSync(at)) : fs.readFileSync(at);
    if (body.includes(0)) continue;
    // What the program has written between the marks repeats other files, and those are read on their own.
    const text = READMES[file] ? ownWords(fs.readFileSync(path.join(mine, file), 'utf8')) : body.toString('utf8');
    for (const f of search(text, who, published, file === DESCRIPTION)) find(f.rule, file, f);
  }
}
