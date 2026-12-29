// Builds the repository of a published pack from the library in a temporary folder and says what stands in the way.
// Nothing is written outside that folder.
import fs from 'node:fs';
import path from 'node:path';
import { claimed } from './authors.mjs';
import { config, LIB, lock } from './config.mjs';
import { copyOne, digest, files, hash, inside, real, skillAt, stat, temporaryDir } from './files.mjs';
import { copiesIn } from './folders.mjs';
import { hiddenByGit } from './git-rules.mjs';
import { L } from './lang.mjs';
import { msg } from './texts.mjs';
import { FLOW, flowOf, plainFlow, problemText } from './flow.mjs';
import { slug } from './github.mjs';
import { hidden, personal, RULES as PERSONAL, search, shownBy } from './leaks.mjs';
import { isNotice, judge, licensesIn } from './licenses.mjs';
import { openedAt } from './opened.mjs';
import { describe, DESCRIPTION, fill, marksOf, ownWords, pictures, READMES, unshown } from './pack-files.mjs';
import { recordedAddress, targets } from './packs.mjs';
import { holdsPassword, named, visible, withoutUser } from './safe.mjs';
import { isAccepted, RULES as DANGERS, scan } from './scan.mjs';
import { description, flaws } from './skill-file.mjs';
import { authorFolders } from './sources.mjs';
import { authorship, byFolders, has, heldBack, isHeld, nameOf, notesOf, outgoing, outgoingPrint, OWN, packDir, PACKS, publicKey, ruleOf, sameText, sourceDir, staying, written } from './store.mjs';

// The skills of a pack as others will get them: name@public goes out in place of the skill, under its plain name.
export function members(pack) {
  return config.packs[pack].skills.map(listed => {
    const name = nameOf(listed);
    const open = publicKey(listed);
    return { name, listed, open: has(open), key: has(open) ? open : listed };
  });
}
const neededBy = ({ listed, key }) => config.needs?.[key] ?? config.needs?.[listed] ?? [];
const needsOf = m => [...new Set(neededBy(m).map(nameOf))].sort();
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

const OTHER = {
  license: () => L('The program does not know this license, only a person can read it', 'Этой лицензии программа не знает, прочесть её может только человек'),
  author: () => L('Somebody else has written this skill, or may have', 'Этот скилл написал другой автор или мог написать'),
  secluded: () => L('Git hides this text in a project, and it was never public', 'Git скрывает этот текст в проекте, и публичным он ещё не был'),
  open: () => L('The public text is gone, the common one would go', 'Публичного текста больше нет, вместо него уйдёт общий'),
};
export const ruleText = rule => (PERSONAL[rule] ?? OTHER[rule] ?? DANGERS[rule][1])();

// { dir, places: file of the repository → its place in the library, skills, stops, findings, notes }
// A stop is lifted by a change in the library, a finding also by the person's consent.
// Every way out is printed as commands that lead out when they are run as they stand, one after another: tests/ways.test.mjs walks them.
export function build(pack, { to, author, isPublic = () => false }) {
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

  const drop = m => `skl pack drop ${pack} ${m.listed} --apply`;
  // The copy leaves the pack first: a pack holds one skill under one name.
  const take = (m, address) => [drop(m), `skl get ${address}`, `skl pack add ${pack} ${address} --apply`].join('; ');
  const list = members(pack);
  if (!list.length) stop('empty', L('The pack has no skills', 'В паке нет скиллов'), L(`skl pack add ${pack} <skill> --apply`, `skl pack add ${pack} <скилл> --apply`));
  const names = new Set(list.map(m => m.name));
  const texts = new Map();
  for (const m of list) {
    const other = skills.find(s => s.name === m.name);
    if (other) {
      if (other.key !== m.key) stop('versions', L(`Two versions of one skill in the pack: ${other.key} and ${m.key}`, `В паке две версии одного скилла: ${other.key} и ${m.key}`), drop(m));
      continue;
    }
    if (!has(m.key)) {
      stop('no-skill', L(`The library has no ${m.key}`, `В библиотеке нет ${m.key}`), drop(m));
      continue;
    }
    // Nothing of it is read: neither its name nor its description may come to the public files.
    if (isHeld(m.key)) {
      stop('held', heldBack(m.key), L(`take the rule out of ${ruleOf(m.key)}, or leave the skill at home: ${drop(m)}`, `убери правило из ${ruleOf(m.key)} или оставь скилл дома: ${drop(m)}`));
      continue;
    }
    for (const key of neededBy(m)) if (!names.has(nameOf(key))) stop('needs', L(`${m.name} does not work without ${nameOf(key)}, and the pack does not have it`, `${m.name} не работает без ${nameOf(key)}, а в паке его нет`), `skl pack add ${pack} ${key} --apply`);
    const about = place(m, { to, drop, dir, places, stop, find, notes, take, isPublic });
    texts.set(m.name, about.published);
    skills.push(about.skill);
    const lost = m.open ? null : openedAt(to, m);
    if (lost)
      find('open', `${OWN}/${m.name}/SKILL.md`, {
        text: L(`${lost} went out there from ${OWN}/${publicKey(lost)}, now ${OWN}/${m.key} would go. To give it a text for everybody again: skl variant ${m.key} public --apply, then leave in ${OWN}/${publicKey(m.name)} only what is for everybody`, `${lost} уходил туда из ${OWN}/${publicKey(lost)}, теперь уйдёт ${OWN}/${m.key}. Снова сделать отдельный текст для всех: skl variant ${m.key} public --apply, затем оставь в ${OWN}/${publicKey(m.name)} только то, что можно всем`),
        what: m.key,
        print: outgoingPrint(sourceDir(m.key), `${OWN}/${m.key}`),
      });
  }

  const mine = packDir(pack);
  const own = mine ? outgoing(mine, `${PACKS}/${pack}`) : [];
  // A description that stays on this computer takes its pictures with it.
  const flow = flowOf(pack, own.includes(FLOW) ? undefined : null);
  for (const p of flow.problems) stop('flow', `${PACKS}/${pack}/${problemText(p)}`, p.skill && has(p.skill) ? `skl pack add ${pack} ${p.skill} --apply` : undefined);
  const drawn = new Map(flow.order && !flow.problems.length ? pictures(flow) : []);
  // A disk that does not tell letters by their case would put them in one place.
  const taken = name => (file => drawn.has(file) || (drawn.size && /^flow\//.test(file) && !name.startsWith('flow/')) || [...drawn.keys()].some(f => f.startsWith(`${file}/`)))(name.toLowerCase());
  for (const file of own) {
    if (file === DESCRIPTION || file.startsWith(`${OWN}/`) || taken(file)) {
      stop('taken', L(`${PACKS}/${pack}/${file}: the program writes this file itself`, `${PACKS}/${pack}/${file}: этот файл программа собирает сама`), L('move it to another place', 'перенеси его в другое место'));
      continue;
    }
    copy(path.join(mine, file), path.join(dir, file));
    places.set(file, `${PACKS}/${pack}/${file}`);
  }
  for (const [file, svg] of drawn) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), svg);
    places.set(file, `${FLOW}, ${pack}`);
  }
  const [licenseFile] = mine ? licensesIn(mine).map(f => path.basename(f)) : [];
  const license = { kind: licenseFile ? judge(licensesIn(mine)).kind : null, file: licenseFile ?? 'LICENSE' };
  if (!licenseFile) stop('license', L(`The pack itself has no license: ${PACKS}/${pack}/LICENSE`, `У самого пака нет лицензии: ${PACKS}/${pack}/LICENSE`), `skl pack publish ${pack} --license MIT --apply`);
  for (const s of skills) if (!s.source) s.license ??= license.kind ?? 'custom';
  fs.writeFileSync(path.join(dir, DESCRIPTION), describe({ name: pack, when: config.packs[pack].when ?? '', skills, needs: needsIn(list.filter(m => texts.has(m.name))) }));
  places.set(DESCRIPTION, `skills.json, ${pack}`);
  for (const [file, lang] of Object.entries(READMES)) {
    const at = path.join(dir, file);
    if (!fs.existsSync(at)) continue;
    const text = fs.readFileSync(at, 'utf8');
    const { absent, broken, strange } = marksOf(text);
    if (broken.length) stop('marks', L(`${places.get(file)}: no end mark <!-- /skl:${broken[0]} -->`, `${places.get(file)}: нет закрывающей метки <!-- /skl:${broken[0]} -->`));
    if (absent.length) notes.push(L(`${file} has no marks for: ${absent.join(', ')}. The program adds nothing there`, `В ${file} нет меток: ${absent.join(', ')}. Программа туда ничего не добавит`));
    if (strange.length) notes.push(L(`${file} has marks the program does not know: ${strange.join(', ')}. What stands there is your text and goes out as it is`, `В ${file} есть незнакомые программе метки: ${strange.join(', ')}. Всё, что в них стоит, – твой текст, он уйдёт как есть`));
    fs.writeFileSync(at, fill(text, lang, { to, license, skills, flow: drawn.size ? flow : null }));
  }

  const unseen = drawn.size ? unshown(pack) : null;
  if (unseen) notes.push(unseen);

  const folders = [...(mine ? [[mine, `${PACKS}/${pack}`]] : []), ...skills.map(s => [sourceDir(s.key), `${OWN}/${s.key}`])];
  const left = folders.flatMap(([from, place]) => staying(from, place).map(f => [f, notesOf(place)(f.slice(place.length + 1))]));
  const [listed, ignored] = [true, false].map(is => left.filter(([, byList]) => byList === is).map(([f]) => f));
  if (ignored.length) notes.push(L(`These files stay on this computer, because Git ignores them or because they hold keys, like .env: ${named(ignored)}`, `Эти файлы останутся на этом компьютере: их не берёт Git, или в них лежат ключи, как в .env: ${named(ignored)}`));
  if (listed.length) notes.push(L(`These files are not published, because Git hides them where the skill comes from: ${named(listed)}. They are listed in "hidden" of skills.lock.json. If such a file is for everybody, write "!" before its name there`, `Эти файлы не публикуются: Git скрывает их там, откуда пришёл скилл: ${named(listed)}. Они перечислены в "hidden" файла skills.lock.json. Если такой файл можно всем, поставь там перед его именем "!"`));
  const who = personal({ to, author, names: [pack, ...names], sources: skills.map(s => s.source).filter(s => s && !holdsPassword(s)) });
  const blind = lookAll({ dir, places, drawn, published: new Map([...texts].map(([name, text]) => [name, shownBy(text, who)])), mine, pack, skills, find }, who);
  if (blind.length) notes.push(L(`The program does not look inside PDF, Office files, archives, pictures and other binary files. Look at them yourself: ${named(blind, 12)}`, `Внутрь PDF, файлов Office, архивов, картинок и других двоичных файлов программа не смотрит. Посмотри их сам: ${named(blind, 12)}`));
  const { projects, user } = who.skipped;
  if (projects.length) notes.push(L(`Names of projects too common to look for as words: ${projects.join(', ')}. Only their folders and repositories were looked for. If a word must not become public, add it to "private" in skills.json: "private": ["${projects[0]}"]`, `Имена проектов, слишком обычные, чтобы искать их как слова: ${projects.join(', ')}. Искались только их папки и репозитории. Если слово не должно стать публичным, добавь его в "private" файла skills.json: "private": ["${projects[0]}"]`));
  if (user) notes.push(L(`The user name of this computer, ${user}, is too common to look for. If you go by another name that must not become public, add it to "private" in skills.json: "private": ["name"]`, `Имя пользователя этого компьютера, ${user}, слишком обычное, чтобы его искать. Если есть другое имя, которое не должно стать публичным, добавь его в "private" файла skills.json: "private": ["имя"]`));
  return { dir, places, skills, stops, findings, notes, unseen };
}

// A folder of this computer must not come to README and to the description of the pack, and neither must a password.
const isLocal = source => /^file:/i.test(source);

// What to call it by instead: without the password, and owner/repo when it is on GitHub.
const openAddress = source => slug(withoutUser(source)) ?? withoutUser(source);

// One skill with the license of its author.
function place(m, { to, drop, dir, places, stop, find, notes, take, isPublic }) {
  const { name, key } = m;
  const from = sourceDir(key);
  const at = `${OWN}/${name}`;
  for (const file of outgoing(from, `${OWN}/${key}`)) {
    copy(path.join(from, file), path.join(dir, at, file));
    places.set(`${at}/${file}`, `${OWN}/${key}/${file}`);
  }
  // What the repository holds already is public.
  const fresh = outgoing(from, `${OWN}/${key}`).filter(f => !isPublic(`${at}/${f}`, path.join(dir, at, f)));
  for (const [file, project] of secluded(key, fresh)) find('secluded', `${at}/${file}`, { text: secludedText(key, file, project), what: file, print: hash(from, files(from).filter(f => f === file || (file.endsWith('/') && f.startsWith(file)))) });
  const flaw = flaws(from, name);
  if (flaw) notes.push(L(`Some agents will skip ${key}: ${flaw}`, `Часть агентов пропустит ${key}: ${flaw}`));
  const skill = { name, key, from: null, source: null, license: null, notice: null, description: description(from) ?? '' };
  const origin = authorship(key);
  const local = origin && isLocal(recordedAddress(origin.from).source);
  if (!origin || local) {
    // By the person's word a skill from a folder is his own, and then the folder is named nowhere.
    const by = local ? { from: origin.from, sure: false } : claimed(key, to);
    if (by) {
      const { source, name: theirName } = by.from ? recordedAddress(by.from) : {};
      const open = !source || isLocal(source) ? null : openAddress(source);
      const commands = take(m, open ? `${open}@${theirName}` : L('owner/repo@name', 'владелец/репозиторий@имя'));
      find('author', `${at}/SKILL.md`, { text: open ? copiedText(key, by, commands) : by.from ? localText(key, by.from, commands, local) : handText(key, commands), what: by.from ?? key, print: by.from ?? outgoingPrint(from, `${OWN}/${key}`) });
      if (open && by.sure) Object.assign(skill, { from: `${open}@${theirName}`, source: open });
      skill.doubt = by.sure ? null : open;
      skill.unknown = !by.from;
    }
    // A license inside a skill of the person's own may mean that somebody else wrote it.
    const own = licensesIn(from);
    if (own.length) judgeLicense(own.map(f => [f, `${at}/${path.basename(f)}`]), skill, null, find);
    return { skill, published: '' };
  }
  const { source, name: theirName } = recordedAddress(origin.from);
  Object.assign(skill, { from: origin.from, source });
  if (holdsPassword(source)) {
    const commands = take(m, `${openAddress(source)}@${theirName}`);
    stop(
      'closed-author',
      L(`${name} came from an address with a password or a token in it: ${source}. It would be written into README and ${DESCRIPTION}`, `${name} пришёл с адреса, в котором стоит пароль или токен: ${source}. Он попал бы в README и ${DESCRIPTION}`),
      L(`take it by the address without the password: ${commands}`, `возьми его по адресу без пароля: ${commands}`),
    );
    // Nothing is asked there: the password may be an old one, and the person needs the way out, not the error.
    return { skill: { ...skill, license: 'custom' }, published: '' };
  }
  const commit = origin.commit ?? lock.sources[source];
  const { repo, skill: theirs } = authorFolders(source, commit, theirName);
  // The license inside the skill is stronger than the one of the whole repository.
  const licenses = licensesIn(theirs).length ? licensesIn(theirs) : licensesIn(repo);
  for (const folder of [repo, theirs])
    for (const file of fs.readdirSync(folder).filter(f => isNotice(f) && stat(path.join(folder, f)).isFile())) {
      copy(path.join(folder, file), path.join(dir, at, file));
      if (!places.has(`${at}/${file}`)) places.set(`${at}/${file}`, `${source}: ${file}`);
    }
  const none = () => stop('no-license', L(`${name} by ${source}: no license that lets others pass it on`, `${name}, автор ${source}: нет лицензии, по которой его можно передавать другим`), L(`ask the author for one, or: ${drop(m)}`, `попроси её у автора или убери скилл: ${drop(m)}`));
  judgeLicense(licenses.map(f => [f, `${at}/${path.basename(f)}`]), skill, none, find);
  const published = [...new Set([...files(theirs).map(f => path.join(theirs, f)), ...licensesIn(repo)])].filter(f => stat(f).isFile()).map(f => fs.readFileSync(f)).filter(body => !body.includes(0)).map(String).join('\n');
  return { skill, published };
}

const copiedText = (key, { from, sure }, commands) =>
  sure
    ? L(`${key} was copied from ${from}. Take it from the author: ${commands}. Or let it out if you may pass it on`, `${key} скопирован у ${from}. Возьми его у автора: ${commands}. Или выпусти, если его можно передавать другим`)
    : L(`Nobody knows who wrote ${key}: it is much like ${from} or was taken from a clone of that repository. If it is the same skill, take it from the author: ${commands}. If it is yours, or you may pass it on, let it out`, `Кто написал ${key}, неизвестно: он очень похож на ${from} или взят из копии этого репозитория. Если это тот же скилл, возьми его у автора: ${commands}. Если он твой или его можно передавать другим, выпусти`);
const handText = (key, commands) =>
  L(`Nobody knows who wrote ${key}: its folder was put into the library by hand. If it is yours, or you may pass it on, let it out, and this is not asked again. If somebody else wrote it, take it from the author's repository: ${commands}`, `Кто написал ${key}, неизвестно: его папку положили в библиотеку вручную. Если он твой или его можно передавать другим, выпусти, больше об этом спроса не будет. Если его написал другой, возьми скилл из репозитория автора: ${commands}`);
const localText = (key, from, commands, itself) =>
  (itself ? L(`${key} came from a folder of this computer: ${from}`, `${key} пришёл из папки на этом компьютере: ${from}`) : L(`Nobody knows where ${key} came from, and its text is much like a skill from a folder of this computer: ${from}`, `Откуда взялся ${key}, неизвестно, а его текст очень похож на скилл из папки на этом компьютере: ${from}`)) +
  L(`. If it is yours, let it out: it goes as your own, and the folder is named nowhere. If somebody else wrote it, take it from the author's repository: ${commands}`, `. Если он твой, выпусти: он уйдёт как твой собственный, а папка не названа нигде. Если его написал другой, возьми скилл из репозитория автора: ${commands}`);

// refuse: what to do when the author keeps every right. Without it a person is asked, as about a license nobody knows.
function judgeLicense(list, skill, refuse, find) {
  const { state, kind, doubt } = judge(list.map(([at]) => at));
  skill.notice = list[0] && path.posix.basename(list[0][1]);
  skill.license = kind ?? (list.length ? 'custom' : null);
  if (state === 'known') return;
  if (state === 'refused' && refuse) return refuse();
  const [, file] = list.find(([at]) => at === doubt);
  const text = fs.readFileSync(doubt, 'utf8').trim().split('\n').find(l => l.trim())?.trim().slice(0, 160) ?? '';
  find('license', file, { text, print: list.map(([at]) => digest(fs.readFileSync(at, 'utf8'))).join() });
}

// Files with a text that nobody has seen yet, while Git of a project hides it: the library has written down that it came so,
// or a project of this computer still keeps it hidden and the library took it before it began to write that down. [file or folder/, the project or null]
function secluded(key, fresh) {
  const from = sourceDir(key);
  const { opened, doubted } = notesOf(`${OWN}/${key}`);
  const name = nameOf(key);
  const found = new Map(fresh.filter(doubted).map(f => [f, null]));
  for (const target of fresh.length ? targets() : []) {
    if (!target.root || !stat(target.root)) continue;
    const { looked, aside } = copiesIn(target, name);
    for (const at of new Set([...looked, ...aside.map(a => a.at)].filter(skillAt).map(real).filter(p => !inside(p, LIB)))) {
      const same = fresh.filter(f => !opened(f) && !found.has(f) && sameText(path.join(at, f), path.join(from, f)));
      for (const f of same.length ? hiddenByGit(at, same) : []) found.set(f, target.id === 'global' ? msg.global() : target.id);
    }
  }
  return byFolders([...found.keys()], files(from)).map(f => [f, [...found].find(([file]) => file === f || (f.endsWith('/') && file.startsWith(f)))[1]]);
}
const secludedText = (key, file, project) =>
  (project ? L(`Git hides this file in ${project}`, `В проекте ${project} Git скрывает этот файл`) : L('Git hid this text where it comes from', 'Там, откуда пришёл этот текст, Git его скрывал')) +
  L(`. If it is not for others, write it down in skills.lock.json: "hidden": { "${OWN}/${key}": [${JSON.stringify(written(file))}] }. If it is, let it out, or write ${JSON.stringify(`!${file}`)} there, and nobody asks again`, `. Если он не для других, запиши его в skills.lock.json: "hidden": { "${OWN}/${key}": [${JSON.stringify(written(file))}] }. Если для всех, выпусти или запиши туда ${JSON.stringify(`!${file}`)}, тогда спроса больше не будет`);

// The text keeps its bytes, only the line endings of Git on Windows go: the repository must not depend on the computer.
function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.rmSync(to, { force: true });
  copyOne(from, to);
  if (stat(to).isSymbolicLink()) return;
  const body = fs.readFileSync(to);
  if (!body.includes(0) && body.includes('\r\n')) fs.writeFileSync(to, Buffer.from(body.toString('latin1').replaceAll('\r\n', '\n'), 'latin1'));
}

// Files whose inside the search cannot read, by the name or by a zero byte. Returns those it has met.
const CLOSED = /\.(pdf|docx?|xlsx?|pptx?|od[tsp]|rtf|epub|zip|gz|tgz|bz2|xz|7z|rar|tar|jar)$/i;
function lookAll({ dir, places, drawn, published, mine, pack, skills, find }, who) {
  const folders = [...skills.map(s => [s.key, sourceDir(s.key), `${OWN}/${s.key}`, `${OWN}/${s.name}/`]), ...(mine ? [[`${PACKS}/${pack}`, mine, `${PACKS}/${pack}`, '']] : [])];
  for (const [ref, from, place, prefix] of folders)
    for (const f of scan(ref, from, true, outgoing(from, place))) {
      const file = prefix + f.file;
      // The check shows the beginning of a line, and the consent needs all of it.
      const lines = f.line && fs.readFileSync(path.join(from, f.file), 'utf8').split('\n');
      find(f.rule, file, { line: f.line, ...(lines ? { text: hidden(lines.join('\n'))[f.line - 1].trim().slice(0, 200), raw: lines[f.line - 1].trim() } : { text: hidden(f.text)[0], print: f.key }) }, isAccepted(f));
    }
  const blind = [];
  // A picture of the order repeats flow.json, and that is read on its own, with its letters as they are drawn.
  for (const file of files(dir).filter(f => !drawn.has(f))) {
    const at = path.join(dir, file);
    const [, name, inside] = file.match(/^skills\/([^/]+)\/(.+)$/) ?? [null, null, file];
    const theirs = published.get(name);
    // The names of the skills themselves are looked at once, in the description of the pack.
    for (const f of search(inside, who, theirs)) find(f.rule, file, { ...f, line: null });
    const body = stat(at).isSymbolicLink() ? Buffer.from(fs.readlinkSync(at)) : fs.readFileSync(at);
    if (body.includes(0) || CLOSED.test(file)) blind.push(places.get(file) ?? file);
    if (body.includes(0)) continue;
    // What the program has written between the marks repeats other files, and those are read on their own.
    const text = READMES[file] ? ownWords(fs.readFileSync(path.join(mine, file), 'utf8')) : file === FLOW ? plainFlow(body.toString('utf8')) : body.toString('utf8');
    for (const f of search(text, who, theirs, file === DESCRIPTION)) find(f.rule, file, f);
  }
  return blind;
}
