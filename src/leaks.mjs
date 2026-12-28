// Looks for what should not become public: keys, home folders, e-mail addresses, the user name of this computer,
// the projects of this library and the words of the person's private list.
// A person who has to accept twenty lines stops reading them, so a rule prefers to miss a doubtful place than to name a usual one.
// A key itself never leaves this module: a line comes out with a name in its place.
import os from 'node:os';
import path from 'node:path';
import { config, rootOf, short, USER } from './config.mjs';
import { real } from './files.mjs';
import { L } from './lang.mjs';
import { page, slug } from './github.mjs';

export const RULES = {
  secret: () => L('A key or a password', 'Ключ или пароль'),
  home: () => L('A home folder', 'Домашняя папка'),
  mail: () => L('An e-mail address', 'Адрес почты'),
  user: () => L('The user name of this computer', 'Имя пользователя этого компьютера'),
  project: () => L('A project of this library', 'Проект этой библиотеки'),
  word: () => L('A word from your private list', 'Слово из личного списка'),
};

// --- Keys

const TOKENS = {
  GitHub: /\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_\w{22,}/g,
  GitLab: /\bglpat-[\w-]{20,}/g,
  npm: /\bnpm_[A-Za-z0-9]{36}/g,
  Anthropic: /(?<![\w-])sk-ant-[\w-]{20,}/g,
  OpenAI: /(?<![\w-])sk-(?!ant-)[\w-]{20,}/g,
  AWS: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  Google: /\bAIza[\w-]{35}|\bGOCSPX-[\w-]{20,}/g,
  Slack: /\bx(?:ox[abeprs]|app)-[A-Za-z0-9-]{10,}|hooks\.slack\.com\/services\/T\w+\/B\w+\/\w+/g,
  Telegram: /(?<![\w:])\d{8,10}:[\w-]{35}(?![\w-])/g,
  Stripe: /\b(?:[sr]k_(?:live|test)|whsec)_[A-Za-z0-9]{16,}/g,
  JWT: /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g,
};
// password = "…", "api_key": "…", TOKEN=…, and a password inside an address.
const ASSIGNED = /[\w-]*(?:password|passwd|passphrase|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|парол[ья])["'`]?\s*(?:=>|:=|[:=])\s*(?:(["'`])([^"'`\n]{6,})\1|([^\s"'`,;()[\]{}<>]{8,}))/giu;
const IN_ADDRESS = /\b[a-z][a-z0-9+.-]*:\/\/([^\s/:@"'`]+):([^\s/:@"'`]{3,})@([\w.-]+)/gi;
const BLOCK = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/;
const BLOCK_END = /-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/;

// Documents are full of made-up keys.
const MADE_UP = /(.)\1{5,}|x{4,}|\*{3}|\.{3}|example|your|placeholder|change.?me|dummy|sample|1234567890/i;
const token = value => /\d/.test(value) && !MADE_UP.test(value);
function password(value, quoted) {
  if (MADE_UP.test(value) || !/\d/.test(value) || !/\p{L}/u.test(value)) return false;
  // A reference, a path, a name in the code or a model like small-model-4 is not a value.
  if (/^([$<{%~/.]|https?:|(process|os|env|import|config)\.)/i.test(value) || /^[a-z]+([-_.][a-z0-9]+)+$/i.test(value)) return false;
  return quoted ? !/\s/.test(value) : value.replace(/\D/g, '').length > 1;
}

// [start, end, name] of every key in a line.
function keysIn(line) {
  const found = [];
  for (const [name, pattern] of Object.entries(TOKENS))
    for (const m of line.matchAll(pattern)) if (token(m[0])) found.push([m.index, m.index + m[0].length, name]);
  for (const m of line.matchAll(ASSIGNED)) {
    const value = m[2] ?? m[3];
    const at = m.index + m[0].lastIndexOf(value);
    if (password(value, Boolean(m[2])) && !found.some(([from, to]) => at < to && from < at + value.length)) found.push([at, at + value.length, L('password', 'пароль')]);
  }
  for (const m of line.matchAll(IN_ADDRESS)) {
    const at = m.index + m[0].lastIndexOf(`:${m[2]}@`) + 1;
    const known = MADE_UP.test(m[2]) || /^([$<{%]|pass(word)?$|pwd$|secret$|token$)/i.test(m[2]) || m[1] === m[2] || /^(localhost|127\.|example\.)/.test(m[3]);
    if (!known && !found.some(([from, to]) => at < to && from < at + m[2].length)) found.push([at, at + m[2].length, L('password', 'пароль')]);
  }
  return found.sort(([a], [b]) => a - b);
}

// Every line with its keys hidden, and the keys found: [{ line, name, value }].
function hideKeys(lines) {
  const found = [];
  let inside = false;
  const shown = lines.map((line, i) => {
    const begins = line.search(BLOCK);
    if (inside || begins >= 0) {
      const before = inside ? '' : line.slice(0, begins);
      // The words alone stand in programs that look for keys; a key has a body.
      const real = inside || /[A-Za-z0-9+/=]{40,}/.test([line.slice(begins).replace(BLOCK, ''), ...lines.slice(i + 1, i + 5)].join('\n'));
      if (!real) return line;
      if (!inside) found.push({ line: i, name: L('private key', 'закрытый ключ'), value: lines.slice(i, i + 5).join('\n') });
      inside = !BLOCK_END.test(line);
      return `${before}[${L('private key', 'закрытый ключ')}]`;
    }
    let out = '';
    let from = 0;
    for (const [start, end, name] of keysIn(line)) {
      if (start < from) continue;
      found.push({ line: i, name, value: line.slice(start, end) });
      out += `${line.slice(from, start)}[${name}]`;
      from = end;
    }
    return out + line.slice(from);
  });
  return { shown, found };
}

// --- The person

// Folders of nobody in particular: words of documents, of systems and of ready-made images.
const NOBODY = /^(you|your[-_]?(user)?[-_]?name|user|username|name|me|someone|somebody|x+|shared|public|default|runner|node|ubuntu|vscode)$/i;
const HOME = /(?<![\w.~%-])\/(?:Users|home)\/([\p{L}\p{N}_][^\s/\\"'`<>()[\]{}:;,|*?$]*)|(?<![\p{L}\p{N}])[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}([\p{L}\p{N}_][^\s/\\"'`<>()[\]{}:;,|*?$]*)/gu;
const MAIL = /(?<![\w.+-])([\w.+-]+)@((?:[a-z0-9-]+\.)+[a-z]{2,})(?![\w-])/gi;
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

const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const whole = text => new RegExp(`(?<![\\p{L}\\p{N}])${literal(text)}(?![\\p{L}\\p{N}])`, 'giu');

// What to look for in the files of one pack. names: the pack and its skills, sources: authors of the skills in it.
// skipped: names too common to be looked for as words.
export function personal({ to, author, names, sources }) {
  const open = [to, ...sources].flatMap(s => [s, page(s), slug(s)].filter(Boolean)).sort((a, b) => b.length - a.length);
  const words = new Set([...(slug(to) ?? '').split('/'), ...names].map(n => n.toLowerCase()));
  const find = [];
  const add = (rule, mine, pattern, what) => find.push({ rule, mine, pattern, what });

  add('home', false, HOME, m => (NOBODY.test((m[1] ?? m[2]).replace(/\.+$/, '')) ? null : m[0]));
  for (const home of new Set([USER, real(USER) ?? USER])) {
    if (NOBODY.test(path.basename(home))) continue;
    add('home', true, whole(home), m => m[0]);
    // Some agents name their folders by the way to a project: -home-anna-work-shop.
    add('home', true, whole(home.replace(/[\\/.:]/g, '-')), m => m[0]);
  }
  add('mail', false, MAIL, m => (nobodysMail(m[1], m[2]) || m[0].toLowerCase() === author.email.toLowerCase() ? null : m[0]));

  const user = process.env.USER || process.env.USERNAME || os.userInfo().username;
  // The name on the commit is public anyway.
  const known = `${author.name} ${author.email}`.toLowerCase().split(/[^\p{L}\p{N}_-]+/u);
  // What is passed over is said aloud: silence would read as "nothing found".
  const skipped = { user: null, projects: [] };
  const mine = (config.private ?? []).map(w => w.trim().toLowerCase()).filter(Boolean);
  if (!words.has(user.toLowerCase()) && !known.includes(user.toLowerCase())) {
    if (user.length > 2 && !COMMON_USER.test(user)) add('user', false, whole(user), m => m[0]);
    else if (!mine.length) skipped.user = user;
  }

  for (const [name, project] of Object.entries(config.projects)) {
    const said = () => name;
    if (!words.has(name.toLowerCase())) {
      if (name.length > 2 && !COMMON_PROJECT.test(name)) add('project', true, whole(name), said);
      else if (!mine.some(w => name.toLowerCase().includes(w))) skipped.projects.push(name);
    }
    const remote = project.remote && (slug(project.remote.replace(/^git@([^:]+):/, 'https://$1/')) ?? project.remote);
    if (remote && !open.some(o => o.toLowerCase() === remote.toLowerCase())) add('project', true, whole(remote), said);
    const root = rootOf(name);
    for (const folder of root ? new Set([root, short(root), root.replaceAll('\\', '/')]) : []) if (/[\\/].*[\\/]/.test(folder)) add('project', true, whole(folder), said);
  }
  for (const word of config.private ?? []) if (word.trim()) add('word', true, new RegExp(literal(word.trim()), 'giu'), () => word.trim());
  return { find, open: open.map(o => new RegExp(literal(o), 'giu')), names: names.map(whole), skipped };
}

// Places in a text: [{ rule, line, text, raw, what }], one for a thing in a line. raw is for a fingerprint, it is not shown.
// published: what the author of the skill has already shown to everybody. Only the person's own things are looked for in it.
// strict: also look for projects inside the names of the pack's skills. Once is enough, a skill repeats its name in every file.
export function search(text, { find, open, names }, published = '', strict = false) {
  const lines = text.split('\n');
  const { shown, found } = hideKeys(lines);
  const places = found.filter(f => !published.includes(f.value)).map(f => ({ rule: 'secret', i: f.line, what: f.name }));
  lines.forEach((line, i) => {
    // The address of the pack and those of its authors stay where they are, they are public.
    const without = (l, list) => list.reduce((rest, o) => rest.replace(o, m => ' '.repeat(m.length)), l);
    const rest = without(line, open);
    const nameless = strict ? rest : without(rest, names);
    for (const { rule, mine, pattern, what } of find)
      for (const m of (['project', 'user'].includes(rule) ? nameless : rest).matchAll(pattern)) {
        const said = what(m);
        if (!said || (!mine && published.includes(m[0]))) continue;
        // A password in an address looks like the name of a mailbox.
        if (rule === 'mail' && !shown[i].includes(m[0])) continue;
        places.push({ rule, i, what: said, match: m[0] });
      }
  });
  const seen = new Set();
  return places
    .filter(p => !seen.has(`${p.rule}\0${p.i}\0${p.what}`) && seen.add(`${p.rule}\0${p.i}\0${p.what}`))
    .sort((a, b) => a.i - b.i)
    .map(({ rule, i, what, match }) => ({ rule, line: i + 1, text: clip(shown[i], match ?? `[${what}]`), raw: lines[i].trim(), what }));
}

// A part of the line around the place: some files hold everything in one line.
function clip(line, match) {
  const from = Math.max(0, line.indexOf(match) - 60);
  return `${from ? '…' : ''}${line.slice(from, from + 180).trim()}${line.length > from + 180 ? '…' : ''}`;
}
export const hidden = text => hideKeys(text.split('\n')).shown;
