// Search in the public catalogue skills.sh. Only the typed words leave this computer, and only on request.
import { fail } from './errors.mjs';
import { L } from './lang.mjs';

export async function find(words, limit = 20) {
  const q = words.trim();
  if (q.length < 2) return [];
  let data;
  try {
    const answer = await fetch(`https://skills.sh/api/search?q=${encodeURIComponent(q)}&limit=${limit}`, { signal: AbortSignal.timeout(15000) });
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    data = await answer.json();
  } catch (e) {
    fail(L(`The skills.sh catalogue did not answer: ${e.message}. A link to a repository still works`, `Каталог skills.sh не ответил: ${e.message}. Установка по ссылке работает`), 'network');
  }
  return (data.skills ?? [])
    .map(s => ({ name: s.skillId ?? s.name, source: s.source, installs: s.installs ?? 0 }))
    .filter(s => /^[\w.-]+\/[\w.-]+$/.test(s.source ?? '') && /^[\w.-]+$/.test(s.name ?? ''))
    .map(s => ({ ...s, ref: `${s.source}@${s.name}` }));
}
