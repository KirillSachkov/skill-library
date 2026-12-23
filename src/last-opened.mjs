// When a skill was last opened, approximately: from the local logs of Claude Code and Codex.
// The logs are read on this computer only, and only one date per skill is kept.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CACHE_DIR, readJson, USER } from './config.mjs';
import { onPath, writeJson } from './files.mjs';

export const DAYS = 28;
const LOGS = ['.claude/projects', '.codex/sessions'];
const FILE = path.join(CACHE_DIR, 'opened.json');
// Without ripgrep Node reads the logs itself, newest first, and stops at this size.
const BUDGET = 600 * 1024 * 1024;

// The skill was called, named as a command, or its SKILL.md was read.
const OPENED = [
  '"name":"Skill","input":\\{"skill":"[a-z0-9:-]+',
  '<command-name>/[a-z0-9:-]+',
  '"(?:name":"(?:Read|Bash)|type":"(?:function_call|custom_tool_call|local_shell_call))".{0,3000}?skills/[a-z0-9-]+/SKILL\\.md',
].join('|');

function recentLogs(dir, since) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) return recentLogs(at, since);
    if (!e.name.endsWith('.jsonl')) return [];
    const s = fs.statSync(at);
    return s.mtimeMs > since ? [{ at, time: s.mtimeMs, size: s.size }] : [];
  });
}

// What was found last time, without reading the logs again.
export const remembered = () => readJson(FILE, {}).dates ?? null;

export function lastOpened() {
  const since = Date.now() - DAYS * 86400000;
  const logs = LOGS.flatMap(dir => recentLogs(path.join(USER, dir), since)).sort((a, b) => b.time - a.time);
  if (!logs.length) return null;
  // A log that has not changed since the last reading is not read again.
  const old = readJson(FILE, {}).logs ?? {};
  const seen = {};
  const fresh = [];
  for (const log of logs) {
    const key = `${log.at}\0${log.size}`;
    if (old[key]) seen[key] = old[key];
    else fresh.push(log);
  }
  const found = onPath('rg') ? withRipgrep(fresh) : withNode(fresh);
  for (const log of fresh) if (found.has(log.at)) seen[`${log.at}\0${log.size}`] = [...found.get(log.at)];

  const dates = {};
  for (const log of logs)
    for (const name of seen[`${log.at}\0${log.size}`] ?? []) dates[name] = Math.max(dates[name] ?? 0, log.time);
  writeJson(FILE, { dates, logs: seen });
  return dates;
}

const nameIn = match => match.match(/([a-z0-9-]+)(?:\/SKILL\.md)?$/)?.[1];

function withRipgrep(logs) {
  const found = new Map(logs.map(l => [l.at, new Set()]));
  const options = ['--no-config', '-oN', '--with-filename', '--null', '--no-messages'];
  for (let i = 0; i < logs.length; i += 200) {
    const part = logs.slice(i, i + 200).map(l => l.at);
    const run = spawnSync('rg', [...options, OPENED, ...part], { encoding: 'utf8', maxBuffer: 1 << 29 });
    if (run.error) return new Map();
    for (const line of run.stdout.split('\n')) {
      const [file, match] = line.split('\0');
      const name = match && nameIn(match);
      if (name) found.get(file)?.add(name);
    }
  }
  return found;
}

function withNode(logs) {
  const found = new Map();
  const pattern = new RegExp(OPENED, 'g');
  let left = BUDGET;
  for (const { at, size } of logs) {
    if ((left -= size) < 0) break;
    try {
      const names = fs.readFileSync(at, 'utf8').matchAll(pattern);
      found.set(at, new Set([...names].map(m => nameIn(m[0])).filter(Boolean)));
    } catch {
      /* a log longer than a string allows */
    }
  }
  return found;
}
