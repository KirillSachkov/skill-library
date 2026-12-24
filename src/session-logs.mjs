// Which skills Claude Code and Codex loaded, from the session logs they keep on this computer.
// The logs are only read. The cache keeps the log, the skill's folder, the time, who called it and in which folder the session
// worked, no word of a conversation.
// The way the logs are read follows internal/usage of runkids/skillshare (MIT), see THIRD_PARTY.md.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { CACHE_DIR, config, rootOf, USER } from './config.mjs';
import { onPath, real, skillAt, writeJson } from './files.mjs';
import { plainUrl } from './sources.mjs';

export const DAYS = 30;
// Raised when the logs are read differently: what is remembered is then read anew.
const VERSION = 2;
const FILE = path.join(CACHE_DIR, 'usage.json');
// The agent's own folder, also the one its variable names.
const homes = (usual, variable) => [...new Set([path.join(USER, usual), ...(process.env[variable] && !process.env.SKL_HOME ? [path.resolve(process.env[variable])] : [])])];
const AGENTS = {
  'claude-code': { folders: homes('.claude', 'CLAUDE_CONFIG_DIR').map(dir => path.join(dir, 'projects')), parse: claude },
  // Codex moves the sessions a person archives.
  codex: { folders: homes('.codex', 'CODEX_HOME').flatMap(dir => [path.join(dir, 'sessions'), path.join(dir, 'archived_sessions')]), parse: codex, skip: codexSkips },
};
export const keepsLogs = agent => Object.hasOwn(AGENTS, agent);
const windowStart = () => Date.now() - DAYS * 86400000;

function recentLogs(dir, since, closed) {
  let list;
  try {
    list = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    if (e.code !== 'ENOENT') closed();
    return [];
  }
  return list.flatMap(e => {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) return recentLogs(at, since, closed);
    if (!e.isFile() || !/\.jsonl(\.zst)?$/.test(e.name)) return [];
    const s = fs.statSync(at, { throwIfNoEntry: false });
    // Nothing in a log is newer than the log itself.
    return s?.size && s.mtimeMs >= since ? [{ at, size: s.size, time: s.mtimeMs }] : [];
  });
}

function cache() {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return saved.version === VERSION ? saved : null;
  } catch {
    return null;
  }
}
// A cache that cannot be written only costs time at the next start. partial: the reading is not finished.
function save(logs, closed, partial) {
  try {
    writeJson(FILE, { version: VERSION, ...(partial && { partial }), logs, closed });
    return true;
  } catch {
    return false;
  }
}

// What was found last time, without reading the logs again; null when they were never read to the end.
export function remembered() {
  const saved = cache();
  return saved && !saved.partial ? answer(saved) : null;
}

// Reads the logs that changed since the last time. started(bytes) is told how much there is to read.
export async function scan(started = () => {}) {
  const since = windowStart();
  const old = cache()?.logs ?? {};
  const logs = {};
  // Folders that did not open.
  const closed = {};
  const fresh = [];
  for (const [agent, { folders }] of Object.entries(AGENTS))
    for (const log of folders.flatMap(dir => recentLogs(dir, since, () => (closed[agent] = (closed[agent] ?? 0) + 1)))) {
      const known = old[log.at];
      if (known?.size === log.size && known.time === log.time && !known.unread) logs[log.at] = known;
      else fresh.push({ agent, ...log });
    }
  if (fresh.length) started(fresh.reduce((sum, l) => sum + l.size, 0));
  let saved = Date.now();
  for (const { agent, at, size, time } of fresh) {
    logs[at] = { agent, size, time, ...(await readLog(at, AGENTS[agent])) };
    // The first reading may be long: what is done stays when it is interrupted.
    if (Date.now() - saved > 5000) {
      save({ ...old, ...logs }, closed, true);
      saved = Date.now();
    }
  }
  return { ...answer({ logs, closed }), saved: save(logs, closed) };
}

// { sessions, unread } by agent and the loads of the last DAYS days: { agent, dir, time, by, work }.
function answer({ logs, closed }) {
  const since = windowStart();
  const agents = Object.fromEntries(Object.keys(AGENTS).map(id => [id, { sessions: 0, unread: closed?.[id] ?? 0 }]));
  const loads = new Map();
  for (const { agent, time, unread, loads: list } of Object.values(logs)) {
    if (time < since) continue;
    agents[agent][unread ? 'unread' : 'sessions']++;
    // A continued session may repeat the lines of the one before it.
    for (const [dir, at, by, work] of list) if (at >= since) loads.set(`${agent}\0${dir}\0${at}\0${by}`, { agent, dir, time: at, by, work: work ?? null });
  }
  return { agents, loads: [...loads.values()] };
}

// --- Reading one log

// Codex packs older logs. Node unpacks them since 22.15, before it the zstd command does.
function open(at) {
  if (!at.endsWith('.zst')) return fs.createReadStream(at, { highWaterMark: 1 << 20 });
  if (zlib.createZstdDecompress) {
    const packed = fs.createReadStream(at);
    const plain = zlib.createZstdDecompress();
    packed.on('error', e => plain.destroy(e));
    return packed.pipe(plain);
  }
  const zstd = onPath('zstd');
  if (!zstd) return null;
  return unpack(zstd, at);
}
async function* unpack(zstd, at) {
  const child = spawn(zstd, ['-dcq', at], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  const code = new Promise(done => child.on('error', () => done(-1)).on('close', done));
  yield* child.stdout;
  if (await code) throw new Error('zstd');
}

// Lines as buffers: most of them are thrown away without decoding. skip() sees how a line starts, before the rest
// of it is kept in memory: some are hundreds of megabytes long.
async function* lines(stream, skip = () => false) {
  let parts = [];
  let skipping = false;
  for await (const chunk of stream) {
    let from = 0;
    while (from < chunk.length) {
      const end = chunk.indexOf(10, from);
      const piece = chunk.subarray(from, end < 0 ? chunk.length : end);
      if (!parts.length && !skipping) skipping = skip(piece);
      if (!skipping) parts.push(piece);
      if (end < 0) break;
      if (!skipping) yield parts.length === 1 ? parts[0] : Buffer.concat(parts);
      parts = [];
      skipping = false;
      from = end + 1;
    }
  }
  if (parts.length) yield Buffer.concat(parts);
}

// { loads: [folder, time, by, folder of work][], unread }: a log that breaks off gives what was before it and is still not read.
async function readLog(at, { parse, skip }) {
  const loads = new Map();
  let any = false;
  let whole = false;
  try {
    const stream = open(at);
    if (stream) {
      const read = parse(loads);
      for await (const line of lines(stream, skip)) {
        any = true;
        try {
          read(line);
        } catch {
          /* a line of another shape */
        }
      }
      whole = any;
    }
  } catch {
    /* damaged or closed */
  }
  return { loads: [...loads.values()].map(l => [l.dir, l.time, l.by, ...(l.work ? [l.work] : [])]), ...(!whole && { unread: true }) };
}

const decode = line => {
  try {
    return JSON.parse(line.toString('utf8'));
  } catch {
    return null;
  }
};

// A worktree goes away with its branch, so its skills are recorded as those of the main checkout.
const roots = new Map();
function mainCheckout(dir) {
  const parent = path.dirname(dir);
  if (parent === dir) return dir;
  if (!roots.has(parent)) {
    let to = null;
    try {
      const main = fs.readFileSync(path.join(parent, '.git'), 'utf8').match(/^gitdir: (.+?)[\\/]\.git[\\/]worktrees[\\/]/)?.[1];
      to = main ? path.resolve(parent, main) : parent;
    } catch (e) {
      to = e.code === 'EISDIR' ? parent : mainCheckout(parent);
    }
    roots.set(parent, to);
  }
  return path.join(roots.get(parent), path.basename(dir));
}

// A worktree that is already gone: Codex names the repository, and the library knows the project by it.
function ofProject(dir, { cwd, git }) {
  const main = mainCheckout(dir);
  if (!git?.repository_url || real(dir)) return main;
  const inner = path.relative(cwd, dir);
  if (inner.startsWith('..') || path.isAbsolute(inner)) return main;
  const full = r => plainUrl(/:/.test(r) ? r : `https://github.com/${r}`);
  const id = Object.entries(config?.projects ?? {}).find(([, p]) => p.remote && full(p.remote) === plainUrl(git.repository_url))?.[0];
  const root = id && rootOf(id);
  return root ? path.join(root, inner) : main;
}

// The folder a session worked in, a worktree as its main checkout.
const workOf = (cwd, session = {}) => path.dirname(ofProject(path.join(path.normalize(cwd), 'x'), { ...session, cwd }));

// --- Claude Code: a note opens every loaded skill. It answers a call of the agent, or stands alone when the person typed the name.
const NOTE = 'Base directory for this skill: ';
function claude(loads) {
  return line => {
    if (!line.includes(NOTE)) return;
    const entry = decode(line);
    const text = entry?.type === 'user' && entry.isMeta && entry.message?.content?.[0]?.text;
    const time = Date.parse(entry?.timestamp);
    if (typeof text !== 'string' || !text.startsWith(NOTE) || !time) return;
    const dir = text.slice(NOTE.length).split('\n')[0].trim();
    if (dir) loads.set(loads.size, { dir: mainCheckout(path.normalize(dir)), time, by: entry.sourceToolUseID ? 'agent' : 'person', work: typeof entry.cwd === 'string' ? workOf(entry.cwd) : '' });
  };
}

// --- Codex: the agent reads SKILL.md with an ordinary command, and a skill the person named comes as a <skill> message.

// The kind of a line stands before its content. The others hold no calls, and some repeat the whole conversation.
function codexSkips(start) {
  const kind = start.toString('latin1', 0, 256).split('"payload"')[0].match(/"type":"([^"]*)"/)?.[1];
  return kind !== undefined && !['session_meta', 'turn_context', 'response_item'].includes(kind);
}

function codex(loads) {
  let cwd = '';
  let session = { cwd: '' };
  let copiedUntil = 0;
  // An agent reads one SKILL.md in several pieces: one load per session.
  const add = (dir, time, by) => {
    const known = loads.get(dir);
    loads.set(dir, { dir, time: Math.max(time, known?.time ?? 0), by: known?.by === 'person' ? 'person' : by, work: session.cwd ? workOf(session.cwd, session) : '' });
  };
  return line => {
    if (!line.includes('SKILL.md') && !line.includes('"cwd"')) return;
    const { type, timestamp, payload: p } = decode(line) ?? {};
    const time = Date.parse(timestamp);
    if (!p || !time) return;
    if (type !== 'response_item') {
      if (p.cwd) cwd = p.cwd;
      if (type === 'session_meta' && p.cwd && !session.cwd) session = p;
      // A forked session starts with a copy of its parent's history, all of it marked with the minute of the fork.
      if (p.forked_from_id) copiedUntil = Math.max(copiedUntil, time + 1000);
      return;
    }
    if (time < copiedUntil) return;
    if (p.type === 'message' && p.role === 'user') {
      for (const part of Array.isArray(p.content) ? p.content : []) {
        const text = part?.text;
        const file = typeof text === 'string' && text.match(/^\s*<skill>\s*<name>[^<]*<\/name>\s*<path>([^<]+)[\\/]SKILL\.md<\/path>/)?.[1];
        if (file && path.isAbsolute(file)) add(ofProject(path.normalize(file), session), time, 'person');
      }
    } else if (['custom_tool_call', 'function_call', 'local_shell_call'].includes(p.type) && p.name !== 'apply_patch') {
      for (const dir of foldersIn(p.input ?? p.arguments ?? p.action, cwd)) add(ofProject(dir, session), time, 'agent');
    }
  };
}

const strings = v => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

// Skill folders whose SKILL.md a call reads.
export function foldersIn(call, cwd) {
  if (typeof call === 'string' && call.trimStart().startsWith('{')) call = decode(Buffer.from(call)) ?? call;
  const at = [call?.workdir, call?.cwd, call?.working_directory].find(v => typeof v === 'string');
  const base = at ? path.resolve(cwd, at) : cwd;
  // Code may run several commands, each in a folder of its own.
  return new Set(strings(call).flatMap(text => (text.includes('SKILL.md') ? text.split(/(?=\bexec_command\s*\()/) : [])).flatMap(text => foldersOf(text, base)));
}

const windows = process.platform === 'win32';
const WORD = windows ? /[\p{L}\p{N}_~.@+/\\:${},#%-]+$/u : /[\p{L}\p{N}_~.@+/${},#%-]+$/u;
const QUOTED = /(["'`])((?:~|\$HOME|\$\{HOME\}|\/|[A-Za-z]:[\\/])[^"'`\n]*)[\\/]SKILL\.md\1/g;
// Commands that change or list files, and tell nothing about reading them.
const OTHER = /((?:^|[\n;&|("'`]|\b(?:do|then|else)\s)[ \t]*)(?:git|ls|rm|mv|cp|mkdir|touch|chmod|stat|test|find|wc)\s[^\n;&|"'`]*/g;

function foldersOf(text, cwd) {
  // A command inside code: its line breaks and quotes are escaped.
  if (!windows) text = text.replace(/(?<!\\)\\[nrt]/g, '\n').replace(/\\(["'`])/g, '$1');
  // Files that are written, not read: patches, texts passed to a program, redirected output.
  text = text
    .replace(/\*\*\* Begin Patch[\s\S]*?(\*\*\* End Patch|$)/g, '')
    .replace(/<<-?[ \t]*(["']?)(\w+)\1[^\n]*\n[\s\S]*?(\n[ \t]*\2(?!\w)|$)/g, '\n')
    .replace(OTHER, '$1')
    .replace(/>[ \t]{0,9}["']?[^\s"';&|<>]{0,1000}SKILL\.md/g, '');
  const values = variables(text);
  const full = (dir, base) => {
    const at = dir.replace(/^(~|\$HOME|\$\{HOME\})(?=[\\/]|$)/, () => USER);
    return /[${}*]/.test(at) || at.startsWith('~') || (!path.isAbsolute(at) && !base) ? null : path.resolve(base, at);
  };
  const place = text.match(/\b(?:workdir|cwd)["']?\s*:\s*["'`]([^"'`\n]+)["'`]/)?.[1];
  // Where the commands stand: from the start and after every cd.
  const bases = [{ from: 0, at: (place && full(place, cwd)) ?? cwd }];
  for (const m of text.matchAll(/(?:^|[\s;&|("'`])cd[ \t]+(?:"([^"\n]+)"|'([^'\n]+)'|([^\s;&|"'`)]+))/g)) {
    const before = bases.at(-1).at;
    bases.push({ from: m.index + m[0].length, at: full(expand(m[1] ?? m[2] ?? m[3], values)[0] ?? '', before) ?? before });
  }
  const found = [];
  const add = (dir, index) => {
    const base = bases.findLast(b => b.from <= index).at;
    for (const one of expand(dir, values)) found.push(full(one, base));
  };
  // A path in quotes may hold spaces; it leaves the text so that its pieces are not taken for other paths.
  // With spaces it may as well be a whole command, so such a folder has to exist.
  text = text.replace(QUOTED, (all, quote, dir, index) => {
    if (/\s/.test(dir) && !skillAt(full(dir, cwd) ?? '')) return all;
    add(dir, index);
    return ' '.repeat(all.length);
  });
  // Looked for from the name back: a call may hold a picture as one word of a million letters.
  for (const { index } of text.matchAll(/(?<![\p{L}\p{N}_.-])SKILL\.md(?![\p{L}\p{N}])/gu)) {
    const before = text.slice(Math.max(0, index - 1000), index);
    if (/:\/\/[^\s"'`]*$/.test(before)) continue;
    if (!/[\\/]$/.test(before)) add('.', index);
    else {
      const dir = before.slice(0, -1).match(WORD)?.[0];
      if (dir) add(dir, index);
    }
  }
  // Only what is a skill, or was one in a folder of skills: no other word of a command goes further.
  return found.filter(dir => dir && (skillAt(dir) || (path.basename(path.dirname(dir)) === 'skills' && /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,63}$/u.test(path.basename(dir)))));
}

// for s in one two; do cat ~/.agents/skills/$s/SKILL.md; done – and D=~/.agents/skills
function variables(text) {
  const values = new Map();
  for (const [, name, value] of text.matchAll(/(?:^|[\s;&"'`])(\w+)=["']?([^\s;&"'`]+)/g)) values.set(name, [value]);
  for (const [, name, list] of text.matchAll(/\bfor\s+(\w+)\s+in\s+([^;\n]+)/g)) values.set(name, list.trim().split(/\s+/).map(v => v.replace(/["']/g, '')));
  values.delete('HOME');
  return values;
}
// Every folder that a path with variables and {one,two} means.
function expand(dir, values, depth = 0) {
  if (depth > 4) return [];
  const [whole, name] = [...dir.matchAll(/\$\{?(\w+)\}?/g)].find(m => values.has(m[1])) ?? [];
  const list = name ? values.get(name) : dir.match(/(?<!\$)\{([^{}]*,[^{}]*)\}/)?.[1].split(',');
  if (!list) return [dir];
  const part = whole ?? dir.match(/(?<!\$)\{[^{}]*,[^{}]*\}/)[0];
  return list.slice(0, 100).flatMap(v => expand(dir.replace(part, () => v), values, depth + 1));
}
