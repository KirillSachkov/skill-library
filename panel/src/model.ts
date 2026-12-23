// What the pages count from the state of the library.
import { L } from './i18n';
import type { Row, Skill, State, Target } from './types';

export const nameOf = (ref: string) => ref.split(/[@/]/).pop()!;
export const isLibrary = (s: Skill) => s.source !== 'project';
export const isForeign = (s: Skill) => s.source !== 'project' && s.source !== 'own';
export const sourceName = (source: string) => (source === 'own' ? L('My skills', 'Свои') : source === 'project' ? L('Live in projects', 'Живут в проектах') : source.replace(/^\w+:\/\/(github\.com\/)?/, ''));

export const managed = (s: State) => s.targets.filter(t => t.manage && !t.shown);
export const projectsOf = (s: State) => s.targets.filter(t => t.id !== 'global' && !t.shown);
export const globalOf = (s: State) => s.targets[0];
export const target = (s: State, id: string) => s.targets.find(t => t.id === id);

export type Pending = { target: Target; row: Row; kind: 'new' | 'gone' | 'changed'; key: string };
export const pending = (s: State): Pending[] =>
  managed(s).flatMap(t =>
    t.rows
      .filter(r => r.todo)
      .map(row => ({ target: t, row, key: `${t.id}/${row.name}`, kind: row.todo === 'remove' ? 'gone' : row.code === 'absent' ? 'new' : ('changed' as const) })),
  );
export const pendingAt = (t: Target) => (t.manage ? t.rows.filter(r => r.todo).length : 0);

export type Problem = { target: Target; row: Row };
// "twin-early" passes by itself after the next sync.
export const problems = (s: State): Problem[] =>
  managed(s).flatMap(t => t.rows.filter(r => !r.todo && (r.stop || (r.warn && r.code !== 'twin-early'))).map(row => ({ target: t, row })));

// Where a skill is wanted by the lists.
export const places = (s: State, id: string) => s.targets.filter(t => t.want.some(w => w.ref === id) || t.rows.some(r => r.id === id && r.id.startsWith(`${t.id}:`)));
export const isGlobal = (s: State, id: string) => globalOf(s).want.some(w => w.ref === id);
export const packPlaces = (s: State, pack: string) => s.targets.filter(t => t.use.includes(pack));
// Skills in agents' folders and projects that nobody has decided about.
export const strays = (s: State) => s.skills.filter(x => x.found);
export const updates = (s: State) => s.sources.filter(x => x.update);
// A version that changes nothing here does not ask for attention.
export const news = (s: State) => updates(s).filter(x => x.update!.skills.length);
export const isOver = (t: Target) => Boolean(t.chars.limit && t.chars.chars > t.chars.limit);
export const isOld = (s: State, x: Skill) => s.opened && isLibrary(x) && !x.absent && !x.opened;
export const agentTitle = (s: State, id: string | null) => [...s.agents, ...s.others].find(a => a.id === id)?.title ?? id ?? '';
