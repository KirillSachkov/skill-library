// What the pages count from the state of the library.
import { L } from './i18n';
import type { Row, Skill, State, Target } from './types';

// A skill is named by its key: name, or name@label for a version of it.
export const nameOf = (key: string) => key.split('@')[0];
export const labelOf = (key: string) => key.split('@')[1] ?? null;
export const sourceName = (source: string) => source.replace(/^\w+:\/\/(github\.com\/)?/, '');
export const skillOf = (s: State, id: string | null) => s.skills.find(x => x.id === id);
// Mine together, the others by author.
export const groupOf = (x: Skill) => x.author ?? '';
export const groupName = (group: string) => (group ? sourceName(group) : L('Mine', 'Мои'));
export const authorOf = (x: Skill) => (x.author ? sourceName(x.author) : L('me', 'я'));
// Other versions of the same skill.
export const versionsOf = (s: State, x: Skill) => s.skills.filter(y => y.name === x.name && y.id !== x.id);

export const projectsOf = (s: State) => s.targets.filter(t => t.id !== 'global');
export const globalOf = (s: State) => s.targets[0];
export const target = (s: State, id: string) => s.targets.find(t => t.id === id);

// in: the library takes a new or changed text, then the folders get theirs.
export type Pending = { target: Target; row: Row; kind: 'in' | 'new' | 'gone' | 'changed'; key: string };
export const pending = (s: State): Pending[] =>
  s.targets.flatMap(t =>
    t.rows
      .filter(r => r.todo)
      .map(row => ({ target: t, row, key: `${t.id}/${row.name}`, kind: row.todo === 'take' ? 'in' : row.todo === 'remove' ? 'gone' : row.code === 'absent' ? 'new' : ('changed' as const) })),
  );
export const pendingAt = (t: Target) => t.rows.filter(r => r.todo).length;

export type Problem = { target: Target; row: Row };
const rowsOf = (s: State, test: (r: Row) => boolean): Problem[] => s.targets.flatMap(t => t.rows.filter(test).map(row => ({ target: t, row })));
// "twin-early" passes by itself after the next sync, "draft" – with a commit in the project.
export const problems = (s: State) => rowsOf(s, r => !r.todo && (r.stop || (r.warn && !['twin-early', 'draft'].includes(r.code))));
export const drafts = (s: State) => rowsOf(s, r => r.code === 'draft');

// Where a skill stands by the lists.
export const places = (s: State, id: string) => s.targets.filter(t => t.want.some(w => w.ref === id));
export const isGlobal = (s: State, id: string) => globalOf(s).want.some(w => w.ref === id);
export const packPlaces = (s: State, pack: string) => s.targets.filter(t => t.packs.includes(pack));
// A version that changes nothing here does not ask for attention.
export const news = (s: State) => s.updates.filter(x => x.skills.length || x.pack);
// Every published pack whose repository lacks something the library has.
// A step back does not take away what a published pack has sent.
export const undone = (r: { remains: string[] }) => [L('Undone', 'Возвращено'), ...r.remains].join('. ');
export const behind = (s: State) => s.packs.filter(p => p.publish?.behind);
export const newsOf = (s: State, id: string) => news(s).find(u => u.skills.some(x => x.ref === id));
export const isOver = (t: Target) => Boolean(t.chars.limit && t.chars.chars > t.chars.limit);
export const isUnused = (x: Skill) => x.usage?.state === 'unused';
export const agentTitle = (s: State, id: string | null) => [...s.agents, ...s.others].find(a => a.id === id)?.title ?? id ?? '';
