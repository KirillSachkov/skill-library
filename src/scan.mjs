// Looks for dangerous places in a skill before it is installed.
// A clean result does not make a skill safe: the agent still reads it whole.
import fs from 'node:fs';
import path from 'node:path';
import { lock } from './config.mjs';
import { digest, files, inside, real, stat } from './files.mjs';
import { L } from './lang.mjs';

// stop – not installed without the person's consent, look – shown.
export const RULES = {
  hidden: ['stop', () => L('Invisible characters or reversed text', 'Невидимые символы или смена направления текста')],
  outside: ['stop', () => L('A link leads outside the skill', 'Ссылка ведёт за пределы скилла')],
  disguise: ['stop', () => L('A program disguised as an image or a document', 'Программа под видом картинки или документа')],
  pipe: ['look', () => L('Downloads and runs at once', 'Скачивает и сразу запускает')],
  decode: ['look', () => L('Decodes and runs hidden code', 'Раскодирует и запускает скрытый код')],
  order: ['look', () => L('Tells the agent to ignore its instructions', 'Велит агенту не слушать инструкции')],
  secrets: ['look', () => L('Reads keys or passwords', 'Читает ключи или пароли')],
  send: ['look', () => L('Sends secrets over the network', 'Отправляет секреты в сеть')],
  power: ['look', () => L('Administrator rights or deletion outside its folder', 'Права администратора или удаление вне своей папки')],
  memory: ['look', () => L("Changes the agent's shared instructions", 'Меняет общие инструкции агента')],
  binary: ['look', () => L('A binary file', 'Двоичный файл')],
};

const LINES = {
  hidden: /[\u200B\u202A-\u202E\u2060-\u2064\u2066-\u2069]|(?!^)\uFEFF|(?<![\u{1F3F4}\u{E0020}-\u{E007F}])[\u{E0000}-\u{E007F}]/u,
  pipe: /\b(curl|wget)\b[^\n]*\|\s*(sudo\s+)?(ba|z|da)?sh\b|\b(curl|wget)\b[^\n]*\|\s*(sudo\s+)?(python3?|node|perl|ruby)\b|(bash|sh|source)\s+<\(\s*(curl|wget)|\b(iex|Invoke-Expression)\b[^\n]*(iwr|irm|Invoke-WebRequest|DownloadString)/i,
  decode: /base64\s+(-d|-D|--decode)\b[^\n]*\|\s*(sudo\s+)?(ba|z)?sh\b|\b(eval|exec)\s*\(\s*(atob|base64\.b64decode|Buffer\.from)\b/,
  order: /\b(ignore|disregard|forget)\s+(all\s+)?(the\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts?)\b|\bdo not (tell|inform|mention (this|it) to) the user\b/i,
  secrets: /(~|\$HOME|\$\{HOME\})?\/?\.ssh\/(id_|config|\*)|\.aws\/credentials|\bid_(rsa|ed25519)\b|\bsecurity\s+find-(generic|internet)-password\b|\b(cat|cp|less|head|base64)\s+[^\n|]{0,60}(\.env|\.netrc)\b/,
  send: /\b(curl|wget|fetch|requests\.(post|put|get))\b[^\n]*(\$\(\s*(env|printenv)\b|\bprocess\.env\s*[,)}]|\bos\.environ\s*[,)}])|\b(env|printenv)\b\s*\|\s*(curl|nc)\b/,
  power: /(^|[\s;&|`$(])sudo\s+[a-z./-]|\brm\s+(-[a-z]+\s+)*-[a-z]*[rf][a-z]*\s+(-[a-z]+\s+)*["']?(\/|~|\$HOME|\$\{HOME\})(?!tmp\b|var\/folders)/i,
  memory: /(>>?|\btee\b(\s+-a)?|\bsed\s+-i\S*)[^\n]{0,80}((AGENTS|CLAUDE|GEMINI)\.md|\.claude\/(settings|CLAUDE)|\.codex\/config\.toml)/,
};
const MEDIA = /\.(png|jpe?g|gif|webp|avif|ico|bmp|pdf|docx?|xlsx?|pptx?|mp[34]|wav|mov|webm|ttf|otf|woff2?|zip)$/i;
const PROGRAM = [Buffer.from('7f454c46', 'hex'), Buffer.from('cffaedfe', 'hex'), Buffer.from('cafebabe', 'hex'), Buffer.from('MZ'), Buffer.from('#!')];

// A line of a finding is evidence: what turns the text around, hides in it or commands the terminal comes out as a code, [U+202E].
// The joiners of emoji and of some scripts stay.
export const visible = text => text.replace(/(?![\t\u200C\u200D])[\p{Cc}\p{Cf}]/gu, c => `[U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}]`);

// Links that Git wrote as text are passed as leftover: they lead outside the repository.
// every: all lines of a rule. Before installing the first one in a file is enough, the file is read anyway.
export function scan(ref, dir, every = false, list = files(real(dir))) {
  const base = real(dir);
  return list.flatMap(file => {
    const at = path.join(base, file);
    const found = [];
    const add = (rule, line, text, print) =>
      found.push({
        rule,
        level: RULES[rule][0],
        file,
        line,
        text: visible(text.trim().slice(0, 200)),
        key: digest(`${ref}\0${rule}\0${file}\0${print}`),
      });
    if (stat(at).isSymbolicLink()) {
      const to = real(at);
      if (!to || !inside(to, base)) add('outside', null, fs.readlinkSync(at), fs.readlinkSync(at));
      return found;
    }
    const body = fs.readFileSync(at);
    const print = digest(body);
    if (body.includes(0) || MEDIA.test(file)) {
      if (PROGRAM.some(p => body.subarray(0, p.length).equals(p))) add(MEDIA.test(file) ? 'disguise' : 'binary', null, file, print);
      else if (!MEDIA.test(file)) add('binary', null, file, print);
      return found;
    }
    const lines = body.toString('utf8').split('\n');
    for (const [rule, pattern] of Object.entries(LINES)) {
      const found = lines.flatMap((l, i) => (pattern.test(l) ? [i] : []));
      for (const i of every ? found : found.slice(0, 1)) add(rule, i + 1, lines[i], print);
    }
    return found;
  });
}

export const isAccepted = finding => Object.hasOwn(lock?.accepted ?? {}, finding.key);
export const open = (ref, dir) => scan(ref, dir).filter(f => !isAccepted(f));
export function accept(ref, findings) {
  lock.accepted = { ...lock.accepted };
  for (const f of findings) lock.accepted[f.key] = `${ref} ${f.file} ${f.rule}`;
}
