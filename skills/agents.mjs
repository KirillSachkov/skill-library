// Спрашивает самих агентов, какие скиллы они видят в папке. Модель при этом не вызывается.
// Проверка по папкам не заменяет эту: агент может пропустить скилл, который лежит на месте.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function run(command, args, cwd, ms = 60000) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill(); fail(new Error('не ответил вовремя')); }, ms);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); fail(e); });
    child.on('close', code => { clearTimeout(timer); code ? fail(new Error(err.trim().split('\n').at(-1)?.slice(0, 200) || `код ${code}`)) : done(out); });
  });
}

function onPath(command) {
  const extensions = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    for (const ext of extensions) {
      const file = path.join(dir, command + ext);
      if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return file;
    }
  }
}

async function claude(dir) {
  // /cost выполняется без модели, а первое событие сессии перечисляет скиллы
  const out = await run('claude', ['-p', '--output-format', 'stream-json', '--verbose', '/cost'], dir);
  for (const line of out.split('\n')) {
    try { const event = JSON.parse(line); if (event.subtype === 'init') return event.skills; } catch { /* не событие */ }
  }
  throw new Error('не назвал скиллы');
}

async function codex(dir) {
  const texts = [];
  const walk = v => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(JSON.parse(await run('codex', ['debug', 'prompt-input'], dir)));
  const block = texts.find(t => t.includes('<skills_instructions>')) ?? '';
  const found = [...block.matchAll(/^- ([\w.:-]+): /gm)].map(m => m[1]);
  if (!found.length) throw new Error('не назвал скиллы');
  return found;
}

async function opencode(dir, expected) {
  const url = `/api/skill?location%5Bdirectory%5D=${encodeURIComponent(dir)}`;
  let last = null;
  // Папку он читает в фоне и сразу после запуска отдаёт только встроенное: ждём ожидаемые скиллы, а если их нет – до конца срока.
  for (let i = 0; i < 12; i++) {
    const now = JSON.parse(await run('opencode', ['api', 'GET', url], dir)).data.map(s => s.id);
    if (now.length && last?.join() === now.join() && expected.every(n => now.includes(n))) return now;
    last = now;
    await new Promise(r => setTimeout(r, 800));
  }
  if (last.length) return last;
  throw new Error('список не установился');
}

async function dsh(dir) {
  // У dsh нет команды со списком, поэтому вызываем его собственный сканер
  const root = path.dirname(path.dirname(fs.realpathSync(onPath('dsh'))));
  const file = path.join(root, 'node_modules', '@deepseek-ai', 'dsh-skill-filesystem', 'lib', 'index.js');
  const { FileSystemSkillProvider } = await import(pathToFileURL(file).href);
  const quiet = () => {};
  const ctx = { logger: { warn: quiet, info: quiet, debug: quiet }, get: () => undefined, on: quiet, effect: quiet, skills: {} };
  const provider = new FileSystemSkillProvider(ctx, { invalidate: quiet, signal: new AbortController().signal }, { watch: false });
  const found = await provider.list({ cwd: dir });
  await provider.dispose();
  return (found.candidates ?? found).map(s => s.name);
}

const PROBES = { 'claude-code': ['Claude Code', 'claude', claude], codex: ['Codex', 'codex', codex], opencode: ['OpenCode', 'opencode', opencode], dsh: ['DeepSeek Harness', 'dsh', dsh] };
export const title = id => PROBES[id]?.[0] ?? id;

// places: [{ id, root, skills: [{ name, manual }] }], skills – всё, что должно быть видно в этой папке.
export async function ask(agents, places) {
  const jobs = agents.flatMap(agent => places.map(place => ({ agent, place })));
  const results = [];
  const worker = async () => {
    for (let job; (job = jobs.shift());) {
      const { agent, place } = job;
      const row = { agent, place: place.id, seen: 0, missing: [], twice: [], manual: [], absent: false, error: null };
      results.push(row);
      const [, command, probe] = PROBES[agent] ?? [];
      if (!probe) { row.error = 'проверки нет'; continue; }
      if (!onPath(command)) { row.absent = true; continue; }
      try {
        const names = await probe(place.root, place.skills.filter(s => !s.manual).map(s => s.name));
        for (const s of place.skills) {
          const times = names.filter(n => n === s.name).length;
          if (times) row.seen++;
          // Скилл с ручным вызовом агент модели не показывает, это его настройка.
          else (s.manual ? row.manual : row.missing).push(s.name);
          if (times > 1) row.twice.push(s.name);
        }
      } catch (e) { row.error = e.message; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, worker));
  return results;
}
