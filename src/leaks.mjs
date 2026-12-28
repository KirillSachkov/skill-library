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

// Only kinds whose form is known exactly: a guess would name half of a document.
const TOKENS = {
  GitHub: /\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_\w{22,}/g,
  GitLab: /\bgl(?:pat|ptt|dt|rt|cbt|ft|soat|agent|oas)-[\w-]{20,}/g,
  npm: /\bnpm_[A-Za-z0-9]{36}/g,
  PyPI: /\bpypi-AgE[\w-]{50,}/g,
  RubyGems: /\brubygems_[a-f0-9]{48}\b/g,
  Docker: /\bdckr_[po]at_[\w-]{27,}/g,
  Anthropic: /(?<![\w-])sk-ant-[\w-]{20,}/g,
  OpenAI: /(?<![\w-])sk-(?!ant-)[\w-]{20,}/g,
  'Hugging Face': /\bhf_[A-Za-z0-9]{34,}/g,
  Groq: /\bgsk_[A-Za-z0-9]{52}\b/g,
  xAI: /\bxai-[A-Za-z0-9]{70,}/g,
  Perplexity: /\bpplx-[A-Za-z0-9]{40,}/g,
  Replicate: /\br8_[A-Za-z0-9]{37}\b/g,
  AWS: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  Google: /\bAIza[\w-]{35}|\bGOCSPX-[\w-]{20,}|\bya29\.[\w-]{30,}/g,
  Azure: /\bAccountKey=[A-Za-z0-9+/]{86}==/g,
  DigitalOcean: /\bdo[opr]_v1_[a-f0-9]{64}\b/g,
  Databricks: /\bdapi[a-f0-9]{32}\b/g,
  Supabase: /\bsbp_[a-f0-9]{40}\b|\bsb_secret_[\w-]{20,}/g,
  Vault: /\bhv[sb]\.[\w-]{24,}/g,
  Doppler: /\bdp\.(?:pt|st|ct|sa|scim|audit)\.[\w.-]{40,}/g,
  Grafana: /\bglsa_[A-Za-z0-9]{32}_[a-fA-F0-9]{8}\b|\bglc_[A-Za-z0-9+/]{32,}={0,2}/g,
  Sentry: /\bsntry[su]_[\w+/=-]{40,}/g,
  'New Relic': /\bNRAK-[A-Z0-9]{27}\b/g,
  Slack: /\bx(?:ox[abeprs]|app)-[A-Za-z0-9-]{10,}|hooks\.slack\.com\/services\/T\w+\/B\w+\/\w+/g,
  Discord: /\bdiscord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]{60,}|(?<![\w.-])[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,40}(?![\w-])/g,
  Telegram: /(?<![\w:])\d{8,10}:[\w-]{35}(?![\w-])/g,
  Notion: /\bntn_[A-Za-z0-9]{40,}|\bsecret_[A-Za-z0-9]{43}\b/g,
  Linear: /\blin_(?:api|oauth)_[A-Za-z0-9]{40,}/g,
  Atlassian: /\bATATT3[\w=-]{100,}/g,
  Figma: /\bfigd_[\w-]{40,}/g,
  Airtable: /\bpat[A-Za-z0-9]{14}\.[a-f0-9]{64}\b/g,
  Postman: /\bPMAK-[a-f0-9]{24}-[a-f0-9]{34}\b/g,
  Stripe: /\b(?:[sr]k_(?:live|test)|whsec)_[A-Za-z0-9]{16,}/g,
  Square: /\bsq0(?:atp|csp)-[\w-]{22,}/g,
  Shopify: /\bshp(?:at|ca|pa|ss)_[a-fA-F0-9]{32}\b/g,
  SendGrid: /\bSG\.[\w-]{22}\.[\w-]{43}(?![\w-])/g,
  Mailgun: /\bkey-[a-f0-9]{32}\b/g,
  Mailchimp: /\b[a-f0-9]{32}-us\d{1,2}\b/g,
  Twilio: /\bSK[a-f0-9]{32}\b/g,
  age: /\bAGE-SECRET-KEY-1[0-9A-Z]{58}\b/g,
  JWT: /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g,
};
// password = "…", "api_key": "…", TOKEN=…, and a password inside an address.
const ASSIGNED = /[\w-]*(?:password|passwd|passphrase|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|парол[ья])["'`]?\s*(?:=>|:=|[:=])\s*(?:(["'`])([^"'`\n]{6,})\1|([^\s"'`,;()[\]{}<>]{8,}))/giu;
const IN_ADDRESS = /\b[a-z][a-z0-9+.-]*:\/\/([^\s/:@"'`]+):([^\s/:@"'`]{3,})@([\w.-]+)/gi;
const BLOCK = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/;
const BLOCK_END = /-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/;

// Documents are full of made-up keys.
const MADE_UP = /(.)\1{5,}|x{4,}|\*{3}|\.{3}|example|your|placeholder|change.?me|dummy|sample|1234567890/i;
const token = value => (/\d/.test(value) || (/[a-z]/.test(value.slice(5)) && /[A-Z]/.test(value.slice(5)))) && !MADE_UP.test(value);
// A name in the code or of a model, like small-model-4 or gpt-4o-mini: words that can be read aloud and short numbers. A random value has no words.
function plainName(value) {
  if (value !== value.toLowerCase() && value !== value.toUpperCase()) return false;
  const parts = value.toLowerCase().split(/[-_.]/);
  const word = part => /^[a-z]{4,}\d{0,2}$/.test(part) && /[aeiouy]/.test(part) && !/[^aeiouy\d]{5}/.test(part);
  return parts.length > 1 && /^[a-z]/.test(parts[0]) && parts.some(p => word(p) || p === 'gpt') && parts.every(p => word(p) || /^([a-z]{2,3}|v?\d{1,2}[a-z]?|20\d{2}|20\d{6})$/.test(p));
}
function password(value, quoted) {
  if (MADE_UP.test(value) || !/\d/.test(value) || !/\p{L}/u.test(value)) return false;
  // A reference, a path or a name is not a value.
  if (/^([$<{%~/.]|https?:|(process|os|env|import|config)\.)/i.test(value) || plainName(value)) return false;
  return quoted ? !/\s/.test(value) : value.replace(/\D/g, '').length > 1;
}

// [start, end, kind] of every key in a line. The kind is the same in every language: a consent is remembered by it.
function keysIn(line) {
  const found = [];
  for (const [name, pattern] of Object.entries(TOKENS))
    for (const m of line.matchAll(pattern)) if (token(m[0])) found.push([m.index, m.index + m[0].length, name]);
  for (const m of line.matchAll(ASSIGNED)) {
    const value = m[2] ?? m[3];
    const at = m.index + m[0].lastIndexOf(value);
    if (password(value, Boolean(m[2])) && !found.some(([from, to]) => at < to && from < at + value.length)) found.push([at, at + value.length, 'password']);
  }
  for (const m of line.matchAll(IN_ADDRESS)) {
    const at = m.index + m[0].lastIndexOf(`:${m[2]}@`) + 1;
    const usual = MADE_UP.test(m[2]) || /^([$<{%]|pass(word)?$|pwd$|secret$|token$)/i.test(m[2]) || m[1] === m[2] || /^(localhost|127\.|example\.)/.test(m[3]);
    if (!usual && !found.some(([from, to]) => at < to && from < at + m[2].length)) found.push([at, at + m[2].length, 'password']);
  }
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
// /Users/x, /home/x, and a drive of Windows as other shells write it: C:\Users\x, /c/Users/x, /mnt/c/Users/x, /cygdrive/c/Users/x.
const HOME = /(?<![\w.~%-])(?:(?:\/mnt|\/cygdrive)?\/[A-Za-z](?=\/Users\/))?\/(?:Users|home)\/([\p{L}\p{N}_][^\s/\\"'`<>()[\]{}:;,|*?$]*)|(?<![\p{L}\p{N}])[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}([\p{L}\p{N}_][^\s/\\"'`<>()[\]{}:;,|*?$]*)/gu;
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

  add('home', false, HOME, m => (NOBODY.test((m[1] ?? m[2]).replace(/\.+$/, '')) ? null : m[0]));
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
  for (const word of listed) add('word', true, new RegExp(literal(word), 'giu'), () => word);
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
export const hidden = text => hideKeys(text.split('\n')).shown;
