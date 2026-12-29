// Looks for what should not become public: keys, home folders, e-mail addresses, the user name of this computer,
// the projects of this library and the words of the person's private list.
// A person who has to accept twenty lines stops reading them, so a rule prefers to miss a doubtful place than to name a usual one.
// A key itself never leaves this module: a line comes out with a name in its place.
import os from 'node:os';
import path from 'node:path';
import { config, rootOf, short, USER } from './config.mjs';
import { real } from './files.mjs';
import { isMadeUp, isTerm, looksRandom, tokensIn } from './keys.mjs';
import { L } from './lang.mjs';
import { page, slug } from './github.mjs';
import { isSecretName } from './safe.mjs';

export const RULES = {
  secret: () => L('A key or a password', 'Ключ или пароль'),
  home: () => L('A home folder', 'Домашняя папка'),
  mail: () => L('An e-mail address', 'Адрес почты'),
  user: () => L('The user name of this computer', 'Имя пользователя этого компьютера'),
  project: () => L('A project of this library', 'Проект этой библиотеки'),
  word: () => L('A word from your private list', 'Слово из личного списка'),
};

// --- Keys

// password = "…", "api_key": "…", TOKEN=…, and a password inside an address.
const ASSIGNED = /[\w-]*(?:(?<human>password|passwd|passphrase|pwd|парол[ья])|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)["'`]?\s*(?:=>|:=|[:=])\s*(?:(["'`])([^"'`\n]{6,})\2|([^\s"'`,;()[\]{}<>]{6,}))/giu;
const IN_ADDRESS = /\b[a-z][a-z0-9+.-]*:\/\/([^\s/:@"'`]+):([^\s/:@"'`]{3,})@([\w.-]+)/gi;
const BLOCK = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/;
const BLOCK_END = /-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/;

// A reference, a path, a colour, a date or a name is not a value. quoted: the document says itself where the value ends.
const isValue = (value, quoted) =>
  /\d/.test(value) && !/^([$<{%~/.#]|\d{4}-\d\d-\d\d|https?:|(process|os|env|import|config|req(uest)?|body|form|data|user|params|args|options|settings|secrets|this|self)\d?\.)/i.test(value) && !isMadeUp(value) && !(quoted && /\s/.test(value));
// People make passwords of words and years: Marina1990 is one. So a password need not look random, as a token has to.
// Not one: password1 of every example, the name of a variable, DB_PASSWORD_2, and sha256.
const isHuman = value => /\p{L}/u.test(value) && !/^(my|new|old|some|test)?[-_]?(pass(word|wd)?|pwd|secret|test|user)[-_]?\d*$/i.test(value) && !/^[A-Z][A-Z\d]*(_[A-Z\d]+)+$/.test(value) && !isTerm(value);
const isPassword = (value, quoted, human) => isValue(value, quoted) && (human ? isHuman(value) : (quoted || value.length >= 8) && looksRandom(value));

// [start, end, kind] of every key in a line. The kind is the same in every language: a consent is remembered by it.
function keysIn(line) {
  const found = tokensIn(line);
  const add = (at, value) => found.some(([from, to]) => at < to && from < at + value.length) || found.push([at, at + value.length, 'password']);
  for (const m of line.matchAll(ASSIGNED)) {
    const [, human, , inQuotes, bare] = m;
    const value = inQuotes ?? bare;
    const end = m.index + m[0].length;
    // A call or an element of a list is code: token = base64url(…)
    if (!(bare && /[([]/.test(line[end] ?? '')) && isPassword(value, Boolean(inQuotes), Boolean(human))) add(m.index + m[0].lastIndexOf(value), value);
  }
  for (const m of line.matchAll(IN_ADDRESS)) {
    const usual = isMadeUp(m[2]) || /^([$<{%]|pass(word)?$|pwd$|secret$|token$)/i.test(m[2]) || m[1] === m[2] || /^(localhost|127\.|example\.)/.test(m[3]);
    if (!usual) add(m.index + m[0].lastIndexOf(`:${m[2]}@`) + 1, m[2]);
  }
  // A token in place of the name.
  for (const m of line.matchAll(/:\/\/([^\s/:@"'`]{16,})@/g)) if (isSecretName(m[1]) && !isMadeUp(m[1])) add(m.index + 3, m[1]);
  return found.sort(([a], [b]) => a - b);
}

// Every line with its keys hidden, and the keys found: [{ line, kind, value, whole }]. whole: all lines of a key that takes several,
// a consent to it is a consent to every one of them.
const KINDS = { password: () => L('password', 'пароль'), 'private key': () => L('private key', 'закрытый ключ') };
const named = kind => (Object.hasOwn(KINDS, kind) ? KINDS[kind]() : kind);
function hideKeys(lines) {
  const found = [];
  let inside = null;
  const shown = lines.map((line, i) => {
    const begins = line.search(BLOCK);
    if (inside || begins >= 0) {
      const before = inside ? '' : line.slice(0, begins);
      // The words alone stand in programs that look for keys; a key has a body.
      const real = inside || /[A-Za-z0-9+/=]{40,}/.test([line.slice(begins).replace(BLOCK, ''), ...lines.slice(i + 1, i + 5)].join('\n'));
      if (!real) return line;
      if (!inside) found.push((inside = { line: i, kind: 'private key', whole: [] }));
      inside.whole.push(line);
      if (BLOCK_END.test(line)) inside = null;
      return `${before}[${named('private key')}]`;
    }
    let out = '';
    let from = 0;
    for (const [start, end, kind] of keysIn(line)) {
      if (start < from) continue;
      found.push({ line: i, kind, value: line.slice(start, end) });
      out += `${line.slice(from, start)}[${named(kind)}]`;
      from = end;
    }
    return out + line.slice(from);
  });
  for (const f of found) if (f.whole) f.value = f.whole = f.whole.map(l => l.trim()).join('\n').trim();
  return { shown, found };
}

// --- The person

// Folders of nobody in particular: words of documents, of systems and of ready-made images.
const NOBODY = /^(you|your[-_]?(user)?[-_]?name|user|username|name|me|someone|somebody|x+|shared|public|default|runner|node|ubuntu|vscode)$/i;
// Where a home folder may stand: /Users/x and /home/x; the same behind the name of a disk, /System/Volumes/Data/Users/x, /Volumes/Mac/Users/x;
// a drive of Windows as other shells write it, C:\Users\x, /c/Users/x, /mnt/c/Users/x, /cygdrive/c/Users/x; Linux inside Windows, \\wsl$\Ubuntu\home\x.
const PERSON = /([\p{L}\p{N}_][^\s/\\"'`<>()[\]{}:;,|*?$]*)/u;
const HOME = new RegExp(
  [
    /(?<![\w.~%-])(?:\/System\/Volumes\/Data|\/Volumes\/[^/\n"'`]{1,60}|(?:\/mnt|\/cygdrive)?\/[A-Za-z](?=\/Users\/))?\/(?:Users|home)\//u,
    /(?<![\p{L}\p{N}])[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}/u,
    /[\\/]{2,4}wsl(?:\$|\.localhost)[\\/]{1,2}[^\s\\/]+[\\/]{1,2}home[\\/]{1,2}/u,
  ].map(way => way.source + PERSON.source).join('|'),
  'gu',
);
// The name in https://team@dev.azure.com/… is an account there, not a mailbox.
const MAIL = /(?<!:\/\/)(?<![\w.+-])([\w.+-]+)@((?:[a-z0-9-]+\.)+[a-z]{2,})(?![\w-])/gi;
const nobodysMail = (name, host) =>
  /(^|\.)(example(\.(com|org|net))?|test|invalid|localhost)$/i.test(host) ||
  /(^|\.)noreply\./i.test(host) ||
  /^(git|you|user|username|name|someone|email|(do[-_.]?not|no)[-_.]?reply)$/i.test(name) ||
  // icon@2x.png, worker@.service
  /\.(png|jpe?g|gif|svg|webp|m?js|ts|css|json|md|service)$/i.test(host);
// Names of accounts that say nothing about a person.
const COMMON_USER = /^(user|username|admin|administrator|root|dev|developer|test|tester|guest|home|work|office|owner|me|mac|macbook|pc|laptop|desktop|runner|runneradmin|node|ubuntu|vscode|docker|build|agent|default|public)$/i;
// A project with a plain word for its name: the word itself tells nothing, its folder and repository do.
const COMMON_PROJECT = /^(admin|agents?|api|apps?|assets|auth|backend|blog|bot|build|client|cloud|code|common|config|core|dashboard|data|database|demo|design|dev|docs|examples?|frontend|games?|home|hub|images|infra|infrastructure|landing|library|main|mobile|notes|packages|plugins?|private|production|projects?|public|scripts|server|services?|shared|shop|site|skills?|source|src|store|templates?|tests?|tools|ui|video|web|website|wiki|work|workspace)$/i;

// One letter may be written in two ways, as one character or as two, and macOS likes the second in names of files. Both sides are brought to one.
const nfc = text => text.normalize('NFC');
const literal = text => nfc(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const whole = text => new RegExp(`(?<![\\p{L}\\p{N}])${literal(text)}(?![\\p{L}\\p{N}])`, 'giu');
// A name as it stands alone, not as a part of a longer one: wiki is not named in acme-wiki.
const alone = text => new RegExp(`(?<![\\p{L}\\p{N}_-])${literal(text)}(?![\\p{L}\\p{N}_-])`, 'giu');
// A public address where it is written. Pages inside a site are as public as the address; a folder further on in a local path is not.
const written = address => new RegExp(`(?<![\\p{L}\\p{N}_.-])${literal(address)}(?:\\.git)?(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}]${/^file:|^[\\/]/i.test(address) ? '|[\\\\/][^\\s"\'`<>)\\]]' : ''})`, 'giu');

// What to look for in the files of one pack. names: the pack and its skills, sources: authors of the skills in it.
// skipped: names too common to be looked for as words.
export function personal({ to, author, names, sources }) {
  const open = [to, ...sources].flatMap(s => [s, page(s), slug(s)].filter(Boolean));
  const words = new Set([...(slug(to) ?? '').split('/'), ...names].map(n => nfc(n).toLowerCase()));
  const find = [];
  const add = (rule, mine, pattern, what) => find.push({ rule, mine, pattern, what });

  add('home', false, HOME, m => (NOBODY.test(m.slice(1).find(Boolean).replace(/\.+$/, '')) ? null : m[0]));
  for (const home of new Set([USER, real(USER) ?? USER])) {
    if (NOBODY.test(path.basename(home))) continue;
    add('home', true, whole(home), m => m[0]);
    // Some agents name their folders by the way to a project: -home-anna-work-shop.
    add('home', true, whole(home.replace(/[\\/.:]/g, '-')), m => m[0]);
  }
  add('mail', false, MAIL, m => (nobodysMail(m[1], m[2]) || m[0].toLowerCase() === author.email.toLowerCase() ? null : m[0]));

  const user = nfc(process.env.USER || process.env.USERNAME || os.userInfo().username);
  // The name on the commit is public anyway.
  const signed = nfc(`${author.name} ${author.email}`).toLowerCase().split(/[^\p{L}\p{N}_-]+/u);
  // What is passed over is said aloud: silence would read as "nothing found".
  const skipped = { user: null, projects: [] };
  const listed = (config.private ?? []).map(w => nfc(w).trim()).filter(Boolean);
  if (!words.has(user.toLowerCase()) && !signed.includes(user.toLowerCase())) {
    if (user.length > 2 && !COMMON_USER.test(user)) add('user', false, whole(user), m => m[0]);
    else if (!listed.length) skipped.user = user;
  }

  for (const [name, project] of Object.entries(config.projects)) {
    const said = () => name;
    if (!words.has(nfc(name).toLowerCase())) {
      if (name.length > 2 && !COMMON_PROJECT.test(name)) add('project', true, whole(name), said);
      else if (!listed.some(w => nfc(name).toLowerCase().includes(w.toLowerCase()))) skipped.projects.push(name);
    }
    const remote = project.remote && (slug(project.remote.replace(/^git@([^:]+):/, 'https://$1/')) ?? project.remote);
    if (remote && !open.some(o => o.toLowerCase() === remote.toLowerCase())) add('project', true, whole(remote), said);
    const root = rootOf(name);
    for (const folder of root ? new Set([root, short(root), root.replaceAll('\\', '/')]) : []) if (/[\\/].*[\\/]/.test(folder)) add('project', true, whole(folder), said);
  }
  // Between words any space will do: a no-break one looks the same.
  for (const word of listed) add('word', true, new RegExp(literal(word).replace(/\s+/g, '\\s+'), 'giu'), () => word);
  return { find, open: open.map(written), names: names.map(alone), skipped };
}

const spans = (line, patterns) => patterns.flatMap(p => [...line.matchAll(p)].map(m => [m.index, m.index + m[0].length]));
const within = (list, m) => list.some(([from, to]) => m.index >= from && m.index + m[0].length <= to);

// What the author of a skill has already shown to everybody: the things the rules find in his own text, whole. Half of a longer word is another thing.
export function shownBy(text, { find }) {
  const lines = nfc(text).split('\n');
  const { found } = hideKeys(lines);
  const all = new Set(found.map(f => `secret\0${f.value}`));
  for (const line of lines)
    for (const { rule, mine, pattern, what } of find) if (!mine) for (const m of line.matchAll(pattern)) if (what(m)) all.add(`${rule}\0${m[0]}`);
  return all;
}

// Places in a text: [{ rule, line, text, what, raw, thing }], one for a thing in a line. raw and thing are for a fingerprint, raw is not shown.
// The line is searched as it is, and a match is dropped only when it lies whole inside something public: an address, or the name of a skill in the pack.
// published: from shownBy(). Only the person's own things are looked for beside it.
// strict: also look for projects inside the names of the pack's skills. Once is enough, a skill repeats its name in every file.
export function search(text, { find, open, names }, published = new Set(), strict = false) {
  const lines = nfc(text).split('\n');
  const { shown, found } = hideKeys(lines);
  const places = found.filter(f => !published.has(`secret\0${f.value}`)).map(f => ({ rule: 'secret', i: f.line, what: named(f.kind), thing: f.kind, whole: f.whole }));
  lines.forEach((line, i) => {
    const addresses = spans(line, open);
    const known = strict ? [] : spans(line, names);
    for (const { rule, mine, pattern, what } of find)
      for (const m of line.matchAll(pattern)) {
        const said = what(m);
        if (!said || within(addresses, m) || (['project', 'user'].includes(rule) && within(known, m))) continue;
        if (!mine && published.has(`${rule}\0${m[0]}`)) continue;
        // A password in an address looks like the name of a mailbox.
        if (rule === 'mail' && !shown[i].includes(m[0])) continue;
        places.push({ rule, i, what: said, match: m[0] });
      }
  });
  const seen = new Set();
  return places
    .filter(p => !seen.has(`${p.rule}\0${p.i}\0${p.what}`) && seen.add(`${p.rule}\0${p.i}\0${p.what}`))
    .sort((a, b) => a.i - b.i)
    .map(({ rule, i, what, thing = what, match, whole: block }) => ({ rule, line: i + 1, text: clip(shown[i], match ?? `[${what}]`), what, raw: block ?? lines[i].trim(), thing }));
}

// A part of the line around the place: some files hold everything in one line.
function clip(line, match) {
  const from = Math.max(0, line.indexOf(match) - 60);
  return `${from ? '…' : ''}${line.slice(from, from + 180).trim()}${line.length > from + 180 ? '…' : ''}`;
}
export const hasKey = text => hideKeys(text.split('\n')).found.length > 0;
export const hidden = text => hideKeys(text.split('\n')).shown;
