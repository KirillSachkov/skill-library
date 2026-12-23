// Когда скилл открывали последний раз: по локальным журналам Claude Code и Codex, приблизительно.
// Журналы читаются только на этом компьютере, в карту попадает одна дата на скилл.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { USER } from './config.mjs';

export const DAYS = 28;
const LOGS = ['.claude/projects', '.codex/sessions'];

// Скилл вызвали, назвали командой или прочитали его SKILL.md.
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
    const time = fs.statSync(at).mtimeMs;
    return time > since ? [[at, time]] : [];
  });
}

// Без ripgrep дат не будет: карта покажет остальное.
export function lastOpened() {
  const since = Date.now() - DAYS * 24 * 60 * 60 * 1000;
  const times = new Map(LOGS.flatMap(dir => recentLogs(path.join(USER, dir), since)));
  const logs = [...times.keys()];
  const options = ['--no-config', '-oN', '--with-filename', '--null', '--no-messages'];
  const dates = {};
  try {
    for (let i = 0; i < logs.length; i += 200) {
      const args = [...options, OPENED, ...logs.slice(i, i + 200)];
      const found = spawnSync('rg', args, { encoding: 'utf8', maxBuffer: 1 << 29 });
      if (found.error) return null;
      for (const line of found.stdout.split('\n')) {
        const [file, match] = line.split('\0');
        const name = match?.match(/([a-z0-9-]+)(?:\/SKILL\.md)?$/)?.[1];
        if (name && times.get(file) > (dates[name] ?? 0)) dates[name] = times.get(file);
      }
    }
  } catch {
    return null;
  }
  return logs.length ? dates : null;
}
