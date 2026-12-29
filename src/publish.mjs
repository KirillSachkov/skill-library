// A pack in a repository of its own, open to others. The library is the only source: the repository is built from it whole.
//   lag     – what has changed since the last sending, from the library folder alone
//   prepare – builds the next commit in a temporary folder, says what it holds and what stops it; sends nothing
//   send    – pushes what was prepared
//   publication – the whole step for one pack: the mark, its first files, the plan and, when it is agreed to, the sending
// packs.<pack>.publish in skills.json is the person's decision. published.<address> in the lock is a fact, undo does not touch it:
//   { pack, commit, number, skills, files, about, next }
// number – how many commits the repository had with this one: its history is one line, so of two records the greater is the newer.
// next – the record that was on its way when the answer has not come.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ownWork } from './authors.mjs';
import { CACHE_DIR, config, LIB, lock, saveLock, short } from './config.mjs';
import { fail } from './errors.mjs';
import { bare, digest, stat, temporaryDir } from './files.mjs';
import { create, credentials, look, page, same, slug } from './github.mjs';
import { decide, exclusive } from './journal.mjs';
import { L } from './lang.mjs';
import { newer, state } from './library-git.mjs';
import { judge, licensesIn, mit } from './licenses.mjs';
import { goingOpen, haveGone } from './opened.mjs';
import { build, members, prints } from './pack-build.mjs';
import { DESCRIPTION, readDescription, READMES, stub } from './pack-files.mjs';
import { holdsPassword, withoutUser } from './safe.mjs';
import { accept } from './scan.mjs';
import { seen as shownLast, setSeen } from './seen.mjs';
import { git, outrun, readAddress, reason, url } from './sources.mjs';
import { draft, OWN, packDir, packFolders, PACKS, publicKey, stagePack } from './store.mjs';

const recordOf = to => {
  const key = Object.keys(lock.published ?? {}).find(k => same(k, to));
  return key && lock.published[key];
};
const setRecord = (to, value) => {
  lock.published = Object.fromEntries(Object.entries(lock.published ?? {}).filter(([k]) => !same(k, to)));
  lock.published[to] = value;
};

// --- How far the public copy is behind

// The difference in words, the same in every window. Another list of skills is another description too, and that is said already.
const words = d =>
  [
    ...[['+', d.added], ['~', d.changed], ['–', d.removed]].flatMap(([sign, names]) => names.map(n => `${sign} ${n}`)),
    ...(d.files ? [L('its own files', 'свои файлы')] : []),
    ...(d.about && !d.added.length && !d.removed.length ? [L('its description', 'описание')] : []),
  ].join(', ');

// null – the pack is not published. sent: false until the first commit has arrived. text: what is not there yet.
export function lag(pack) {
  const to = config.packs[pack]?.publish;
  if (!to) return null;
  const now = prints(pack);
  const was = recordOf(to);
  const before = was?.commit ? was : { skills: {}, files: null, about: null };
  const names = [...new Set([...Object.keys(before.skills), ...Object.keys(now.skills)])].sort();
  const pick = fits => names.filter(n => fits(before.skills[n], now.skills[n]));
  const skills = { added: pick((b, n) => !b && n), changed: pick((b, n) => b && n && b !== n), removed: pick((b, n) => b && !n) };
  const changed = { ...skills, files: before.files !== now.files, about: before.about !== now.about };
  // After a sending that broke off nobody knows what the repository holds, until somebody looks.
  const broken = Boolean(was?.next);
  const text = words(changed) || (broken ? L('the last sending broke off', 'прошлая отправка оборвалась') : '');
  return { to, page: page(to), sent: Boolean(was?.commit), broken, text, behind: broken || Object.values(changed).some(v => (Array.isArray(v) ? v.length : v)), ...changed };
}
export const published = () => Object.keys(config.packs).filter(p => config.packs[p].publish);

// Every published pack with the command that sends what it lacks: "save" works only in a Git of the library's own.
// own: whether it is, when that is known already.
export function standing(own) {
  return published().map(pack => {
    const far = lag(pack);
    if (far.behind) own ??= Boolean(state()?.own);
    return { pack, ...far, fix: !far.behind || holdsPassword(far.to) ? null : own ? 'skl save --apply' : `skl pack publish ${pack} --apply` };
  });
}

// Written addresses that hold a password, with the way to take it out: [{ pack, field, address, what, fix, text }]. Everything else works meanwhile.
// fix: a command, or what to write in the file. text: both, and what to do with the password itself.
const leaked = () => L('Git keeps the password itself, and this one has to be replaced: it stands in the history of the library', 'Пароль хранит сам Git, а этот нужно сменить: он остался в истории библиотеки');
const cure = ({ what, fix, also, ...about }) => ({ ...about, what, fix, advice: leaked(), text: `${what}. ${fix}. ${also ? `${also}. ` : ''}${leaked()}` });
const cureMark = (pack, to) =>
  cure({
    pack, field: 'publish', address: to,
    what: L(`The address of the pack ${pack} holds a password or a token, nothing goes there: ${to}`, `В адресе пака ${pack} стоит пароль или токен, туда ничего не уйдёт: ${to}`),
    fix: `skl pack publish ${pack} --to ${withoutUser(to)}`,
    also: L(`Or stop publishing: skl pack publish ${pack} --off --apply`, `Или перестань публиковать: skl pack publish ${pack} --off --apply`),
  });
const CLEAR = 'skl doctor --apply';
const cureFrom = (pack, from) =>
  cure({
    pack, field: 'from', address: from,
    what: L(`The address the pack ${pack} came from holds a password or a token: ${from}`, `В адресе, откуда пришёл пак ${pack}, стоит пароль или токен: ${from}`),
    fix: CLEAR,
  });
const cureLock = address =>
  cure({
    pack: null, field: 'lock', address,
    what: L(`An address in skills.lock.json holds a password or a token: ${address}`, `В skills.lock.json записан адрес с паролем или токеном: ${address}`),
    fix: CLEAR,
  });
const cureProject = (id, address) =>
  cure({
    pack: null, field: 'project', address,
    what: L(`The address of the project ${id} holds a password or a token: ${address}`, `В адресе проекта ${id} стоит пароль или токен: ${address}`),
    fix: CLEAR,
  });
const lockAddresses = () => {
  const { sources, before, published: sent, opened, origins, authors, doubts, accepted } = lock;
  const named = [...Object.keys(opened ?? {}), ...Object.values(origins).map(o => o.from), ...Object.values(authors ?? {}), ...Object.values(doubts ?? {})].map(from => from.slice(0, from.lastIndexOf('@')));
  // An address alone, or one of a skill in it: address@name.
  const agreed = Object.values(accepted ?? {}).map(text => String(text).split(' ')[0].replace(/@[^/@]+$/, ''));
  return [...new Set([...[sources, before, sent].flatMap(group => Object.keys(group ?? {})), ...named, ...agreed])].filter(holdsPassword);
};
export const cures = () => [
  ...Object.entries(config.packs).flatMap(([pack, { publish, from }]) => [...(publish && holdsPassword(publish) ? [cureMark(pack, publish)] : []), ...(from && holdsPassword(from) ? [cureFrom(pack, from)] : [])]),
  ...Object.entries(config.projects).filter(([, p]) => p.remote && holdsPassword(p.remote)).map(([id, p]) => cureProject(id, p.remote)),
  ...lockAddresses().map(cureLock),
];
// Writes every such address without the password: the repositories stay the same, and Git asks for the password itself.
export function clearPasswords() {
  const closed = [...new Set(cures().map(c => c.address))];
  const open = text => {
    const address = closed.find(a => text === a || text.startsWith(`${a}@`) || text.startsWith(`${a} `));
    return address ? withoutUser(address) + text.slice(address.length) : text;
  };
  const walk = value => {
    if (typeof value === 'string') return open(value);
    if (Array.isArray(value)) return value.map(walk);
    if (!value || typeof value !== 'object') return value;
    // Two records of one repository may meet: the one under the open address stays, of what was sent the later one.
    const pairs = Object.entries(value).sort(([a], [b]) => (open(a) === a) - (open(b) === b));
    return bare(Object.fromEntries(pairs.map(([k, v]) => [open(k), walk(v)])));
  };
  const sent = { ...lock.published };
  for (const group of ['packs', 'projects']) config[group] = walk(config[group]);
  for (const group of ['sources', 'before', 'skipped', 'published', 'opened', 'origins', 'authors', 'doubts', 'accepted']) if (lock[group]) lock[group] = walk(lock[group]);
  for (const [to, record] of Object.entries(sent)) if (open(to) !== to && sent[open(to)]) lock.published[open(to)] = newer(lock.published[open(to)], record);
}

// After a step back: the marks that went, and the packs whose public copy now differs from the library.
export function remains({ changes }) {
  const text = value => (value ? JSON.parse(value) : null);
  const gone = changes.filter(c => c.key.startsWith('config/packs/')).map(c => ({ was: text(c.after)?.publish, now: text(c.before)?.publish }));
  const kept = gone.map(g => g.was).filter(to => to && !published().some(p => same(config.packs[p].publish, to)) && recordOf(to));
  const lines = [...new Set(kept)].map(to => L(`What was sent to ${page(to)} stays there for everybody who can open it. Delete the repository yourself if you do not need it`, `Отправленное в ${page(to)} остаётся там: его видит каждый, кому открыт репозиторий. Не нужен – удали его сам`));
  const touched = new Set(changes.map(c => c.key));
  for (const pack of published()) {
    const now = lag(pack);
    const mine = [`pack/${pack}`, `config/packs/${pack}`, ...config.packs[pack].skills.flatMap(k => [`skill/${k}`, `skill/${publicKey(k)}`])];
    if (now.sent && now.behind && mine.some(k => touched.has(k))) lines.push(L(`The pack ${pack} is published: what was sent stays in the history of ${now.page}. To send the text you have now: skl pack publish ${pack}`, `Пак ${pack} опубликован: отправленное остаётся в истории ${now.page}. Отправить нынешний текст: skl pack publish ${pack}`));
  }
  return lines;
}

// --- The mark

// Where the pack goes: the address the person names, or the one it already has.
export function destination(pack, named) {
  const had = config.packs[pack].publish;
  if (!named && !had) fail(L(`Say where to publish the pack: skl pack publish ${pack} --to owner/repo`, `Скажи, куда публиковать пак: skl pack publish ${pack} --to владелец/репозиторий`));
  if (!named && holdsPassword(had)) fail(cureMark(pack, had).text, 'password');
  const { source, folder } = named ? readAddress(named) : { source: had };
  if (folder) fail(L('A pack goes to a repository, not to a folder: --to owner/repo', 'Пак уходит в репозиторий, а не в папку: --to владелец/репозиторий'));
  const to = [had, ...Object.keys(lock.published ?? {})].find(k => k && !holdsPassword(k) && same(k, source)) ?? source;
  const other = published().find(p => p !== pack && same(config.packs[p].publish, to));
  if (other) fail(L(`${to} already belongs to the pack ${other}. Every pack has a repository of its own`, `${to} уже занят паком ${other}. У каждого пака свой репозиторий`));
  // The mark was taken off, and the repository still holds that pack.
  const left = !had && recordOf(to)?.pack;
  if (left && left !== pack && config.packs[left]) fail(L(`${to} holds the pack ${left}. Every pack has a repository of its own: name another address`, `В ${to} лежит пак ${left}. У каждого пака свой репозиторий: назови другой адрес`));
  return to;
}

// Whose name and address the commit carries: the one Git uses in the folder of the library. A guess of Git is not enough, it would become public.
export function identity() {
  let line = '';
  try {
    line = git(['-c', 'user.useConfigOnly=true', 'var', 'GIT_AUTHOR_IDENT'], LIB);
  } catch {
    /* said below */
  }
  const [, name, email] = line.match(/^(.+?) <(.+)> \d+ [+-]\d+$/) ?? [];
  if (!name) fail(L(`Git does not know who makes the commit. Whoever reads the repository sees the name and the address. In ${LIB}:\n  git config user.name "Your Name"\n  git config user.email you@example.com`, `Git не знает, от чьего имени коммит. Имя и адрес увидит каждый, кто читает репозиторий. В ${LIB}:\n  git config user.name "Твоё Имя"\n  git config user.email you@example.com`), 'identity');
  return { name, email };
}

// A README that is gone from the library must not disappear from the repository, nor be replaced there with a new one.
function readmeStays(pack, to) {
  const now = packDir(pack);
  if (now && fs.existsSync(path.join(now, 'README.md'))) return;
  const lost = packFolders().filter(p => !config.packs[p]);
  fail(
    L(`The pack was published with a README, and now ${PACKS}/${pack}/README.md is missing. A new one will not be written over yours`, `Пак публиковался с README, а теперь файла ${PACKS}/${pack}/README.md нет. Писать новый поверх твоего программа не будет`) +
      (lost.length ? L(`. A folder without a pack: ${lost.map(p => `${PACKS}/${p}`).join(', ')}. If it is this one, rename it to ${PACKS}/${pack}`, `. Папка без пака: ${lost.map(p => `${PACKS}/${p}`).join(', ')}. Если это она, переименуй её в ${PACKS}/${pack}`) : L(`. Bring it back from the Git of the library or copy it from ${page(to)}`, `. Верни его из Git библиотеки или скопируй из ${page(to)}`)),
    'no-readme',
  );
}

// The first publication puts a README in two languages and a license into packs/<pack>, where the person will edit them.
// Returns the new files. They are staged apart from the decision: undo takes the mark back and leaves the texts.
export function firstFiles(pack, to, { license, author }) {
  const now = packDir(pack);
  const has = file => now && fs.existsSync(path.join(now, file));
  const add = new Map();
  const had = config.packs[pack].publish;
  // Nothing has gone to an address with a password: it was written by hand.
  if ((had && !holdsPassword(had)) || recordOf(to)) readmeStays(pack, to);
  else for (const [file, lang] of Object.entries(READMES)) if (!has(file)) add.set(file, stub(lang, { name: pack, when: config.packs[pack].when ?? '' }));
  if (!now || !licensesIn(now).length) add.set('LICENSE', licenseText(license, author));
  return put(pack, now, add);
}
function licenseText(license, author) {
  if (!license || license.toUpperCase() === 'MIT') return mit(new Date().getFullYear(), author.name);
  const file = path.resolve(license);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) fail(L(`--license takes MIT or a file with the text of a license, there is no file ${license}`, `--license принимает MIT или файл с текстом лицензии, файла ${license} нет`));
  return fs.readFileSync(file, 'utf8');
}
function put(pack, now, add, drop = []) {
  if (!add.size) return [];
  const next = now ? draft(pack, now) : path.join(temporaryDir('skl-'), pack);
  fs.mkdirSync(next, { recursive: true });
  for (const file of drop) fs.rmSync(path.join(next, file));
  for (const [file, text] of add) fs.writeFileSync(path.join(next, file), text);
  stagePack(pack, next);
  return [...add.keys()].map(f => `${PACKS}/${pack}/${f}`).sort();
}
// --license in place of the license the pack has. That one may be the person's own text, so this is a part of the decision and undo brings it back.
// Returns the files that give way.
function replaceLicense(pack, { license, author }) {
  const now = packDir(pack);
  const old = licensesIn(now);
  const text = license && licenseText(license, author);
  const same = license?.toUpperCase() === 'MIT' ? judge(old).kind === 'MIT' : old.length === 1 && fs.readFileSync(old[0], 'utf8') === text;
  if (!license || same) return [];
  const names = old.map(f => path.basename(f));
  put(pack, now, new Map([['LICENSE', text]]), names);
  return names.map(f => `${PACKS}/${pack}/${f}`);
}

// --- The repository as it is

const noAccess = /not found|could not read Username|does not (appear to be a git repository|exist)|Authentication failed|Permission denied|error: 40[134]|access denied/i;

// Its commits come to a temporary folder. head: null when it is empty or is not there yet.
function fetchRepository(to, { gh, exists }) {
  const dir = path.join(temporaryDir('skl-publish-'), 'repository');
  const run = (args, options = {}) => git(['-c', 'core.hooksPath=/dev/null', ...credentials(to, gh), ...args], options.cwd ?? dir, options.timeout, options.env);
  if (exists === false) {
    fs.mkdirSync(dir);
    run(['-c', 'init.defaultBranch=main', 'init', '-q']);
    run(['remote', 'add', 'origin', url(to)]);
  } else {
    try {
      run(['-c', 'init.defaultBranch=main', 'clone', '-q', '--no-checkout', '--no-tags', url(to), dir], { cwd: path.dirname(dir), timeout: 600000 });
    } catch (e) {
      if (!noAccess.test(String(e.stderr))) fail(L(`${to} did not answer: ${reason(e, 3)}`, `${to} не ответил: ${reason(e, 3)}`), 'network');
      const [owner, name] = (slug(to) ?? '/').split('/');
      const how = slug(to)
        ? L(`Create an empty repository: https://github.com/new?owner=${owner}&name=${name} – without a README and a license – and repeat. Or let the program do it: install GitHub CLI (https://cli.github.com) and run gh auth login`, `Создай пустой репозиторий: https://github.com/new?owner=${owner}&name=${name} – без README и лицензии – и повтори. Или поручи это программе: поставь GitHub CLI (https://cli.github.com) и выполни gh auth login`)
        : L('Create an empty repository at this address and repeat', 'Создай по этому адресу пустой репозиторий и повтори');
      fail(L(`There is no repository ${to}, or you have no access to it. ${how}`, `Репозитория ${to} нет, или у тебя нет к нему доступа. ${how}`), 'no-repository');
    }
  }
  // Files go in and out byte for byte, whatever .gitattributes of the pack or of this computer say.
  fs.mkdirSync(path.join(dir, '.git', 'info'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'info', 'attributes'), '* -text -filter -ident -working-tree-encoding\n');
  const ask = args => {
    try {
      return run(args);
    } catch {
      return null;
    }
  };
  // Commits may lie in other branches while the main one has none.
  const branches = run(['for-each-ref', '--format=%(refname:lstrip=3)', 'refs/remotes/origin']).split('\n').filter(b => b && b !== 'HEAD');
  return { dir, run, ask, branches, head: ask(['rev-parse', '-q', '--verify', 'HEAD']), branch: ask(['symbolic-ref', '-q', '--short', 'HEAD']) || 'main' };
}

// What Git calls a file with this content.
const blob = body => createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
const tree = (repo, commit) =>
  new Map((commit ? repo.run(['ls-tree', '-r', '-z', '--full-tree', commit]).split('\0') : []).filter(Boolean).map(line => {
    const [about, file] = line.split(/\t(.*)/s);
    return [file, about];
  }));

// Files of a commit, to look at: they wait in the cache, each time in place of the previous ones.
function unpack(repo, commit, to) {
  const out = path.join(CACHE_DIR, 'published', `${to.replace(/[^\w.-]+/g, '-').slice(-60)}-${digest(to, 6)}`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const env = { GIT_INDEX_FILE: path.join(path.dirname(repo.dir), 'index') };
  repo.run(['read-tree', commit], { env });
  repo.run(['-c', 'core.symlinks=false', 'checkout-index', '-a', '-f', `--prefix=${out.replaceAll(path.sep, '/')}/`], { env });
  return out;
}

// --- Prepare

// The next commit of a pack that has been published already, for whoever sends without asking about the address.
export function due(pack) {
  const to = destination(pack);
  readmeStays(pack, to);
  const job = prepare(pack, to);
  // Whether a new one is open or closed is for the person to say.
  if (job.create) fail(L(`There is no repository ${to}. To create it: skl pack publish ${pack}`, `Репозитория ${to} нет. Создать: skl pack publish ${pack}`), 'no-repository');
  return job;
}

// The next commit of the pack. consent: the keys of the findings the person has read and lets out.
// Only a finding that is found again now can be let out.
// The answer is plain data; git is what send() needs.
export function prepare(pack, to, { hidden = false, consent = [], author = identity() } = {}) {
  const there = look(to);
  if (there.visibility && there.visibility !== 'private' && hidden)
    fail(L(`${to} exists and is ${there.visibility}. --private is for a repository the program creates. Make it private on its page, or repeat without --private`, `${to} уже есть, он ${{ public: 'публичный', internal: 'внутренний' }[there.visibility] ?? there.visibility}. --private – для репозитория, который создаёт программа. Сделай его закрытым на его странице или повтори без --private`), 'not-private');
  const repo = fetchRepository(to, there);
  // The person asked for a closed one, and the program cannot promise it.
  if (hidden && there.exists !== false && !there.visibility)
    fail(L(`${to} exists, and the program cannot find out who can read it. Look at its page: if it is closed, repeat without --private. With GitHub CLI (https://cli.github.com, then gh auth login) the program sees it itself`, `${to} уже есть, но кто его видит, программа узнать не может. Посмотри на его странице: если он закрытый, повтори без --private. С GitHub CLI (https://cli.github.com, затем gh auth login) программа увидит это сама`), 'unknown-private');
  const was = recordOf(to);
  // The program writes to an empty repository, or where it has written before.
  if (repo.head && !was) notEmpty(to, repo);
  if (!repo.head && repo.branches.length) otherBranches(to, repo);

  const now = tree(repo, repo.head);
  const isPublic = (file, at) => stat(at)?.isFile() && now.get(file)?.split(' ')[2] === blob(fs.readFileSync(at));
  const { dir, places, skills, stops, findings, notes, unseen } = build(pack, { to, author, isPublic });
  const agreed = findings.filter(f => !f.accepted && consent.includes(f.key));
  if (agreed.length) {
    accept(to, agreed);
    for (const f of agreed) f.accepted = true;
    for (const s of skills) if (agreed.some(f => f.rule === 'author' && f.file === `${OWN}/${s.name}/SKILL.md`)) ownWork(s.key);
  }

  // The index begins with the present files, so that Windows keeps their right to be run.
  if (repo.head) repo.run(['read-tree', repo.head]);
  repo.run([`--work-tree=${dir}`, 'add', '-A', '-f', '.']);
  const next = repo.run(['write-tree']);
  const [theirs, ours] = [now, tree(repo, next)];
  const files = [...ours.keys()].sort();
  const changes = [...new Set([...theirs.keys(), ...ours.keys()])].filter(f => theirs.get(f) !== ours.get(f)).sort().map(file => ({ file, change: !theirs.has(file) ? 'added' : !ours.has(file) ? 'removed' : 'changed' }));

  // Our last commit in this history: the one that was on its way, or the one before it.
  const mine = [was?.next, was].filter(r => r?.commit).sort((a, b) => b.number - a.number).map(r => r.commit);
  const base = mine.find(c => repo.head && repo.ask(['merge-base', '--is-ancestor', c, repo.head]) !== null) ?? null;
  const sent = tree(repo, base);
  const strange = [...new Set([...theirs.keys(), ...sent.keys()])].filter(f => theirs.get(f) !== sent.get(f) && theirs.get(f) !== ours.get(f)).sort();
  let foreign = null;
  if (strange.length) {
    const folder = unpack(repo, repo.head, to);
    foreign = { folder, files: strange.map(file => ({ file, change: !theirs.has(file) ? 'removed' : !sent.has(file) ? 'added' : 'changed', at: placeOf(file, pack, places, skills) })) };
    stops.push({ code: 'foreign', text: L(`Somebody has changed the repository: ${strange.join(', ')}`, `Репозиторий изменил кто-то другой: ${strange.join(', ')}`) });
  }

  const message = changes.length ? messageOf(pack, changes, !repo.head) : null;
  const who = { GIT_AUTHOR_NAME: author.name, GIT_AUTHOR_EMAIL: author.email, GIT_COMMITTER_NAME: author.name, GIT_COMMITTER_EMAIL: author.email };
  const commit = message ? repo.run(['commit-tree', next, ...(repo.head ? ['-p', repo.head] : []), '-m', message], { env: who }) : repo.head;
  const open = findings.filter(f => !f.accepted);
  const visibility = there.exists === false ? (hidden ? 'private' : 'public') : there.visibility;
  return {
    pack,
    to,
    page: page(to),
    create: there.exists === false,
    visibility,
    empty: !repo.head,
    branch: repo.branch,
    author,
    skills: skills.map(({ name, key, from, source, license, doubt = null, unknown = false }) => ({ name, key, from, source, license, doubt, unknown })),
    files,
    changes,
    message,
    findings,
    foreign,
    stops,
    notes,
    unseen,
    blocked: Boolean(stops.length || open.length),
    // Everything a plan promises: the files, where they go, who reads them there and whose name stands on them.
    print: digest(JSON.stringify([to, next, repo.head, there.exists, visibility, author])),
    git: { repo, commit, gh: there.gh, sent: members(pack), record: { pack, commit, number: Number(repo.run(['rev-list', '--count', commit])), ...prints(pack) } },
  };
}

// What a plan has shown is remembered, so that --accept lets out nothing the person has not seen.
const place = to => `publish ${to}`;
export const remember = ({ to, findings }) => setSeen(place(to), findings.length ? findings.map(f => f.key) : undefined);

// One pack from the address to the sending. to, hidden, license: as in the command. seen: the print of the plan the person agreed to,
// another plan is not carried out. consent: true – everything the last plan has shown, or the keys of findings.
// The library is written before anything is sent, and only when nothing stands in the way.
export function publication(pack, { to: named, hidden, license, consent, seen, apply, by }) {
  const work = () => {
    const to = destination(pack, named);
    const author = identity();
    const agreed = consent === true ? (shownLast(place(to)) ?? []) : consent || [];
    const created = firstFiles(pack, to, { license, author });
    const goes = job => Boolean(apply) && !job.blocked && !(seen && seen !== job.print);
    const { result: job } = decide({ by, what: L(`Pack ${pack}`, `Пак ${pack}`), detail: `→ ${to}`, write: goes }, () => {
      const replaced = created.includes(`${PACKS}/${pack}/LICENSE`) ? [] : replaceLicense(pack, { license, author });
      const job = prepare(pack, to, { hidden, consent: agreed, author });
      config.packs[pack].publish = to;
      return { ...job, replaced };
    });
    remember(job);
    return { ...job, created, sent: goes(job) && send(job), stale: Boolean(seen && seen !== job.print) };
  };
  return apply ? exclusive(work) : work();
}
// The pack is no longer sent. Its repository stays as it is.
export function unmark(pack, { by } = {}) {
  exclusive(() => decide({ by, what: L(`Pack ${pack}`, `Пак ${pack}`), detail: L('no longer published', 'больше не публикуется') }, () => delete config.packs[pack].publish));
}

const WORDS = {
  public: () => L('public, everybody can read it', 'публичный, его прочтёт кто угодно'),
  private: () => L('private, only you and those you invite can read it', 'закрытый, его видишь ты и те, кого позовёшь'),
  internal: () => L('internal, your organization can read it', 'внутренний, его видит твоя организация'),
};
// Who will read it, in words.
export function visibilityOf({ create, visibility: v }) {
  if (create) return L(`There is no such repository yet. It will be created: ${WORDS[v]()}`, `Такого репозитория ещё нет. Он будет создан: ${WORDS[v]()}`);
  return v ? `${L('The repository is', 'Репозиторий')} ${WORDS[v]?.() ?? v}` : L('Who can read the repository is unknown, look at its page', 'Кто видит репозиторий, программа не знает, посмотри на его странице');
}

// Who will see the name and the address on the commit.
export const signedFor = ({ visibility: v }) =>
  v === 'public' ? L('This name and address become public too', 'Это имя и адрес тоже станут публичными')
    : L('Whoever can open the repository sees this name and address, and everybody does once it is made public', 'Это имя и адрес увидит каждый, кому открыт репозиторий, а если сделать его публичным – все');

function notEmpty(to, repo) {
  const other = packIn(repo);
  const there = repo.run(['ls-tree', '--name-only', repo.head]).split('\n');
  fail(
    L(
      `${to} is not empty${other ? `, it holds the pack ${other}` : ''}: ${there.slice(0, 8).join(', ')}${there.length > 8 ? '…' : ''}. The repository of a pack is built whole from the library, so it starts empty: name another one`,
      `${to} не пустой${other ? `, в нём лежит пак ${other}` : ''}: ${there.slice(0, 8).join(', ')}${there.length > 8 ? '…' : ''}. Репозиторий пака целиком собирается из библиотеки, поэтому начинается пустым: назови другой`,
    ),
    'not-empty',
  );
}
function otherBranches(to, repo) {
  const list = repo.branches.join(', ');
  fail(
    L(`${to} is not empty: its main branch ${repo.branch} has no commits, and other branches have: ${list}. If the pack lies in one of them, make it the default branch of the repository. Otherwise name another repository`, `${to} не пустой: в главной ветке ${repo.branch} коммитов нет, а в других есть: ${list}. Если пак лежит в одной из них, сделай её главной веткой репозитория. Иначе назови другой репозиторий`),
    'not-empty',
  );
}
function packIn(repo) {
  const text = repo.ask(['show', `${repo.head}:${DESCRIPTION}`]);
  if (text === null) return null;
  const dir = temporaryDir('skl-');
  fs.writeFileSync(path.join(dir, DESCRIPTION), text);
  try {
    return readDescription(dir)?.name ?? null;
  } catch {
    return null;
  }
}

// The file of the library where the text of a file lives, or null: the program writes this file itself.
function placeOf(...about) {
  const at = belongs(...about);
  return at && short(path.join(LIB, at));
}
function belongs(file, pack, places, skills) {
  if (file === DESCRIPTION) return null;
  const known = places.get(file);
  if (known) return /^(skills|packs)\//.test(known) ? known : null;
  const [, name, rest] = file.match(/^skills\/([^/]+)\/(.+)$/) ?? [];
  if (!name) return `${PACKS}/${pack}/${file}`;
  const skill = skills.find(s => s.name === name);
  return skill ? `${OWN}/${skill.key}/${rest}` : null;
}

// The history of the repository is its own: which skills have changed, not how the library got there.
function messageOf(pack, changes, first) {
  const skillOf = file => file.match(/^skills\/([^/]+)\//)?.[1];
  const names = [...new Set(changes.map(c => skillOf(c.file)).filter(Boolean))];
  if (first) return `Publish ${pack}\n\n${names.map(n => `- ${n}`).join('\n')}`;
  const about = { added: [], changed: [], removed: [] };
  for (const name of names) {
    const own = changes.filter(c => c.file === `skills/${name}/SKILL.md`)[0]?.change;
    about[own === 'added' || own === 'removed' ? own : 'changed'].push(name);
  }
  const rest = changes.map(c => c.file).filter(f => !skillOf(f));
  const title = names.length ? `Update ${names.join(', ')}` : `Update ${rest.join(', ')}`;
  const lines = [...Object.entries(about).filter(([, list]) => list.length).map(([k, list]) => `${k[0].toUpperCase()}${k.slice(1)}: ${list.join(', ')}`), ...(names.length && rest.length ? [`Also: ${rest.join(', ')}`] : [])];
  return `${title.length > 72 ? `Update ${pack}` : title}\n\n${lines.join('\n') || rest.join('\n')}`;
}

// --- Send

// The commit is written down before it goes, so that a repeat knows it for its own whether or not the answer has come.
// Returns false when the repository already holds exactly this.
export function send({ to, pack, create: absent, visibility, branch, message, git: { repo, commit, gh, record, sent } }) {
  const { next, ...was } = recordOf(to) ?? {};
  const facts = JSON.stringify([lock.published, lock.opened]);
  goingOpen(to, sent);
  if (!message) {
    haveGone(to, sent);
    if (next || JSON.stringify(was) !== JSON.stringify(record)) setRecord(to, record);
    if (JSON.stringify([lock.published, lock.opened]) !== facts) saveLock();
    return false;
  }
  setRecord(to, { ...was, next: record });
  saveLock();
  try {
    if (absent) create(to, visibility);
    // The person's own checks before a push stay in force.
    git([...credentials(to, gh), 'push', '-q', 'origin', `${commit}:refs/heads/${branch}`], repo.dir, 600000);
  } catch (e) {
    const race = outrun(e);
    const again = `skl pack publish ${pack}${absent && visibility === 'private' ? ' --private' : ''} --apply`;
    fail(
      race
        ? L(`Somebody has written to ${to} at the same time. Nothing there is replaced. Look again: skl pack publish ${pack}`, `В ${to} одновременно записал кто-то другой. Там ничего не заменено. Посмотри снова: skl pack publish ${pack}`)
        : L(`The library is saved, but the pack did not reach ${to}: ${reason(e, 3)}\nRepeat, it is safe: ${again}`, `Библиотека сохранена, но пак не дошёл до ${to}: ${reason(e, 3)}\nПовтори, это безопасно: ${again}`),
      race ? 'race' : 'network',
    );
  }
  haveGone(to, sent);
  setRecord(to, record);
  saveLock();
  return true;
}
