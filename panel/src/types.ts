export type Finding = { rule: string; level: 'stop' | 'look'; file: string; line: number | null; text: string; key: string; title: string };
// A skill of the library. id: its name, or name@label when the library keeps several versions of it.
export type Skill = {
  id: string; name: string; label: string | null;
  // author: the repository it came from. base: the common skill this version was made from.
  author: string | null; base: string | null;
  caption: string; description: string; byName: boolean; lines: number; size: number; files: number; flaws?: string;
  findings: Finding[]; usage: Loads | null; needs: string[]; neededBy: string[]; only: string[] | null;
};
// A skill past the library. texts: a folder for each different text. other: the library has one more under this name.
export type Past = { name: string; code: string; state: string; texts: string[]; other: boolean; path: string | null; description: string };
export type LoadState = 'used' | 'unused' | 'unknown';
// Null: it does not stand there. byAgent: the agent chose it, byPerson: the person named it.
export type Loads = { state: LoadState; count: number; byAgent: number; byPerson: number; last: number | null };
export type Row = {
  // id: the skill of the library that stands here. key: the name a new or changed text will get there.
  id: string | null; name: string; ref: string | null; key: string | null; packs: string[]; code: string; state: string; advice: string | null;
  todo: 'install' | 'remove' | 'take' | null; stop: boolean; warn: boolean; fp: string | null; path: string | null;
  local: boolean; found: boolean; texts?: string[]; other?: boolean; by?: string; owners?: { label: string }[]; rivals?: { ref: string; above: boolean }[]; usage: Loads | null;
};
export type Usage = { agent: string | null; chars: number; limit: number | null; free?: boolean };
export type Target = {
  id: string; title: string; path: string | null; exists: boolean; flat: boolean; parent: string | null;
  includes: string[] | null; files: 'links' | 'copies'; edits: 'ask' | 'take' | 'leave'; store: 'yes' | 'no';
  packs: string[]; want: { ref: string; packs: string[]; by: string | null }[];
  git: { branch: string | null; dirty: number } | null; rows: Row[]; chars: Usage; byAgent: Usage[]; count: number;
};
export type Agent = { id: string; title: string; asked: boolean; links: boolean; global: string; project: string; limit: number | null };
export type Patch = { file: string; lines: string[] };
// News of an author's repository, or of the common skill of a version.
export type Update = {
  id: string; common: string | null; from: string; to: string; back?: boolean; added: string[];
  skills: { ref: string; name: string; gone?: boolean; patch?: Patch[]; findings?: Finding[]; edited?: boolean; clash?: string[] }[];
};
export type Clash = { key: string; files: string[]; path: string; place: string | null };
export type Pack = { id: string; when: string; skills: string[] };
export type LogEntry = { id: number; at: string; what: string; detail: string; undone: boolean; canUndo: boolean };
export type State = {
  version: string; storage: { id: string; path: string; what: string }[]; lang: 'en' | 'ru'; window: number | null; days: number;
  // Null until the logs are read for the first time.
  logs: { id: string; title: string; keeps: boolean; sessions: number; unread: number }[] | null;
  library: { path: string; git: { own: boolean; project: string; branch: string; remote: boolean; ahead: number; behind: number; dirty: string[] } | null };
  agents: Agent[]; readers: { id: string; title: string }[]; others: Agent[]; allAgents: { id: string; title: string }[]; targets: Target[]; skills: Skill[]; packs: Pack[];
  sources: { id: string; commit: string; before: string | null }[]; updates: Update[]; clashes: Clash[];
  strangers: Past[];
  closed: { name: string; why: string }[]; trash: { id: string; name: string; at: string; copy: boolean; target: string | null }[]; trashDays: number;
  log: LogEntry[]; rules: { level: 'stop' | 'look'; title: string }[];
};
// What a search of the disk brings.
export type Search = {
  folder: string; folders: number; seconds: number; inner: number;
  projects: { path: string; short: string; id: string | null; name: string; skills: string[]; other: number; copies: string[] }[];
  holders: { path: string; short: string; count: number }[];
  loose: { name: string; description: string; have: boolean; places: { path: string; short: string }[] }[];
  programs: { folder: string; count: number }[];
};
