// The agents: where they look for skills and how to ask them what they see. No model is called.
// A look at the folders does not replace the question: an agent may skip a skill that is in its place.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { onPath } from './files.mjs';
import { L } from './lang.mjs';

// The last line of an error says the most, but some clients print a call stack after it.
const reason = err => {
  const lines = err.trim().split('\n');
  return (lines.findLast(l => /^(error|fatal)\b/i.test(l)) ?? lines.at(-1)).slice(0, 200);
};

function run(command, args, cwd, env = {}, ms = 60000) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    let out = '',
      err = '';
    const timer = setTimeout(() => {
      child.kill();
      fail(new Error(L('no answer in time', 'не ответил вовремя')));
    }, ms);
    child.stdout.on('data', d => {
      out += d;
    });
    child.stderr.on('data', d => {
      err += d;
    });
    child.on('error', e => {
      clearTimeout(timer);
      fail(e);
    });
    child.on('close', code => {
      clearTimeout(timer);
      code ? fail(new Error(reason(err) || L(`exit code ${code}`, `код ${code}`))) : done(out);
    });
  });
}

async function claude(dir) {
  // /cost runs without a model, and the first event of a session lists the skills
  const out = await run('claude', ['-p', '--output-format', 'stream-json', '--verbose', '/cost'], dir);
  for (const line of out.split('\n')) {
    try {
      const event = JSON.parse(line);
      if (event.subtype === 'init') return event.skills;
    } catch {
      /* not an event */
    }
  }
  throw new Error(L('did not list its skills', 'не назвал скиллы'));
}

async function codex(dir) {
  const texts = [];
  const walk = v => {
    if (typeof v === 'string') texts.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(JSON.parse(await run('codex', ['debug', 'prompt-input'], dir)));
  const block = texts.find(t => t.includes('<skills_instructions>')) ?? '';
  const found = [...block.matchAll(/^- ([\w.:-]+): /gm)].map(m => m[1]);
  if (!found.length) throw new Error(L('did not list its skills', 'не назвал скиллы'));
  return found;
}

async function opencode(dir, expected) {
  const url = `/api/skill?location%5Bdirectory%5D=${encodeURIComponent(dir)}`;
  let last = null;
  // It reads the folder in the background and first answers with built-in skills only: wait for the expected ones.
  for (let i = 0; i < 12; i++) {
    const now = JSON.parse(await run('opencode', ['api', 'GET', url], dir)).data.map(s => s.id);
    if (now.length && last?.join() === now.join() && expected.every(n => now.includes(n))) return now;
    last = now;
    await new Promise(r => setTimeout(r, 800));
  }
  if (last.length) return last;
  throw new Error(L('the list did not settle', 'список не установился'));
}

async function gemini(dir) {
  // It shows project skills only in a trusted folder; the trust covers this one call
  const out = await run('gemini', ['skills', 'list'], dir, { GEMINI_CLI_TRUST_WORKSPACE: 'true' });
  return [...out.matchAll(/^(\S+) \[Enabled\]/gm)].map(m => m[1]);
}

async function dsh(dir) {
  // dsh has no listing command, so its own scanner is called
  const bin = onPath('dsh'),
    scanner = path.join('@deepseek-ai', 'dsh-skill-filesystem', 'lib', 'index.js');
  // On Windows the command is a file next to node_modules, elsewhere a link into the package.
  const roots = [
    path.dirname(path.dirname(fs.realpathSync(bin))),
    path.join(path.dirname(bin), 'node_modules', '@deepseek-ai', 'dsh'),
  ];
  const file = roots
    .flatMap(r => [path.join(r, 'node_modules', scanner), path.join(r, '..', '..', scanner)])
    .find(f => fs.existsSync(f));
  if (!file) throw new Error(L('its skill scanner was not found', 'не нашёлся его сканер скиллов'));
  const { FileSystemSkillProvider } = await import(pathToFileURL(file).href);
  const quiet = () => {};
  const ctx = {
    logger: { warn: quiet, info: quiet, debug: quiet },
    get: () => undefined,
    on: quiet,
    effect: quiet,
    skills: {},
  };
  const provider = new FileSystemSkillProvider(
    ctx,
    { invalidate: quiet, signal: new AbortController().signal },
    { watch: false },
  );
  const found = await provider.list({ cwd: dir });
  await provider.dispose();
  return (found.candidates ?? found).map(s => s.name);
}

// agents.json: global and project are the agent's own folders. A missing one means that the agent reads
// the shared .agents/skills there. also: one more folder of its own that it reads next to the shared one,
// the library puts nothing there. detect is a settings folder that shows the agent is on the computer.
// limit is how much text of names and descriptions the agent takes.
// Folders and limits come from the MIT-licensed table of runkids/skillshare, see THIRD_PARTY.md.
const TABLE = JSON.parse(
  fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'agents.json'), 'utf8'),
);
const PROBES = {
  'claude-code': { command: 'claude', probe: claude },
  codex: { command: 'codex', probe: codex },
  opencode: { command: 'opencode', probe: opencode },
  dsh: { command: 'dsh', probe: dsh },
  'gemini-cli': { command: 'gemini', probe: gemini },
};

export const ALL = Object.keys(TABLE);
export const title = id => TABLE[id]?.title ?? id;
export const known = id => Object.hasOwn(TABLE, id);
export const canAsk = id => Object.hasOwn(PROBES, id);
export const folderOf = (id, level) => TABLE[id]?.[level];
export const alsoOf = (id, level) => TABLE[id]?.also?.[level];

// Characters of names and descriptions the agent accepts: chars is null when it is known to have
// no limit, the whole answer is null when nothing is known. cap cuts each description.
export function limitOf(id, window) {
  const limit = TABLE[id]?.limit;
  if (!limit) return null;
  const size = id === 'claude-code' && window ? window : limit.window;
  return { chars: limit.chars ?? (limit.fraction ? Math.round(size * limit.fraction * limit.charsPerToken) : null), cap: limit.cap ?? Infinity };
}

// Other installers create settings folders that hold nothing but skills (.pi/agent/skills) for agents
// that are not here, so that is not a sign.
const isUsed = (at, depth = 3) => {
  if (!fs.existsSync(at)) return false;
  if (!fs.statSync(at).isDirectory()) return true;
  return fs.readdirSync(at).some(n => !['skills', '.DS_Store'].includes(n) && (depth === 0 || isUsed(path.join(at, n), depth - 1)));
};
export const detected = home =>
  ALL.filter(
    id =>
      (TABLE[id].detect && isUsed(path.join(home, TABLE[id].detect))) ||
      (PROBES[id] && onPath(PROBES[id].command)),
  );

// places: [{ id, root, skills: [{ name, manual, seen }] }]: skills must be visible in that folder,
// seen tells for which agents the skill lies in its place. An agent's names outside mine are its own:
// built-in skills and plugins, the library shows them and never changes them.
export async function ask(agents, places, mine = new Set()) {
  const jobs = agents.flatMap(agent => places.map(place => ({ agent, place })));
  const results = [];
  const worker = async () => {
    for (let job; (job = jobs.shift());) {
      const { agent, place } = job;
      const row = {
        agent,
        place: place.id,
        seen: 0,
        missing: [],
        twice: [],
        manual: [],
        extra: [],
        anyway: [],
        absent: false,
        folders: false,
        error: null,
      };
      results.push(row);
      const [skills, spared] = [false, true].map(no => place.skills.filter(s => Boolean(s.spared?.includes(agent)) === no));
      const { command, probe } = PROBES[agent] ?? {};
      if (!probe) {
        row.folders = true;
        for (const s of skills)
          if (s.seen[agent]) row.seen++;
          else row.missing.push(s.name);
        continue;
      }
      if (!onPath(command)) {
        row.absent = true;
        continue;
      }
      try {
        const names = await probe(
          place.root,
          skills.filter(s => !s.manual).map(s => s.name),
        );
        row.anyway = spared.map(s => s.name).filter(n => names.includes(n));
        for (const s of skills) {
          const times = names.filter(n => n === s.name).length;
          if (times) row.seen++;
          // An agent hides a by-name skill from the model, that is its own setting.
          else (s.manual ? row.manual : row.missing).push(s.name);
          if (times > 1) row.twice.push(s.name);
        }
        const here = new Set(place.skills.map(s => s.name));
        row.extra = [...new Set(names)].filter(n => !here.has(n) && !mine.has(n)).sort();
      } catch (e) {
        row.error = e.message;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, worker));
  return results;
}
