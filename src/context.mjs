// How much of the agent's list of skills is taken by names and descriptions before the work starts.
import { AGENTS, device } from './config.mjs';
import { limitOf } from './clients.mjs';

// skills: [{ name, description, manual: { claude, codex } }]
export function usage(agent, skills) {
  const limit = limitOf(agent, device.window);
  const hidden = s => (agent === 'codex' ? s.manual.codex : s.manual.claude);
  const chars = skills
    .filter(s => !hidden(s) && !s.spared?.includes(agent))
    .reduce((sum, s) => sum + s.name.length + Math.min(s.description.length, limit?.cap ?? Infinity), 0);
  return { agent, chars, limit: limit?.chars ?? null, free: limit?.chars === null };
}

// The agent that is closest to its limit speaks for the project.
export function tightest(skills) {
  const all = AGENTS.map(id => usage(id, skills));
  const limited = all.filter(u => u.limit).sort((a, b) => b.chars / b.limit - a.chars / a.limit);
  return limited[0] ?? all[0] ?? { agent: null, chars: 0, limit: null };
}
