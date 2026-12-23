export type Finding = { rule: string; level: 'stop' | 'look'; file: string; line: number | null; text: string; key: string; title: string };
export type Skill = {
  id: string; name: string; source: string; project?: string; caption: string; description: string; byName: boolean;
  lines: number; size: number; files: number; flaws?: string; findings: Finding[]; opened: number | null;
  needs?: string[]; neededBy?: string[]; absent?: boolean; found?: boolean;
};
export type Row = {
  id: string | null; name: string; ref: string | null; packs: string[]; code: string; state: string; advice: string | null;
  todo: 'install' | 'remove' | null; stop: boolean; warn: boolean; fp: string | null; path: string | null;
  local: boolean; found: boolean; by?: string; owners?: { label: string }[]; rivals?: { ref: string; above: boolean }[];
};
export type Usage = { agent: string | null; chars: number; limit: number | null };
export type Target = {
  id: string; title: string; path: string | null; exists: boolean; manage: boolean; shown?: boolean; parent: string | null;
  includes: string[] | null; copies?: boolean; use: string[]; want: { ref: string; packs: string[]; by: string | null }[];
  git: { branch: string | null; dirty: number } | null; rows: Row[]; chars: Usage; byAgent: Usage[]; count: number;
};
export type Agent = { id: string; title: string; asked: boolean; links: boolean; global: string; project: string; limit: number | null };
export type Patch = { file: string; lines: string[] };
export type Update = {
  from: string; to: string; back: boolean; added: string[];
  skills: { ref: string; name: string; gone?: boolean; patch?: Patch[]; findings?: Finding[] }[];
};
export type Pack = { id: string; title: string; when: string; skills: string[] };
export type LogEntry = { id: number; at: string; what: string; detail: string; undone: boolean; canUndo: boolean };
export type State = {
  version: string; lang: 'en' | 'ru'; window: number | null; days: number; opened: boolean;
  library: { path: string; git: { own: boolean; project: string; branch: string; remote: boolean; ahead: number; behind: number; dirty: string[] } | null };
  agents: Agent[]; others: Agent[]; allAgents: { id: string; title: string }[]; targets: Target[]; skills: Skill[]; packs: Pack[];
  sources: { id: string; commit: string; before: string | null; update: Update | null }[];
  closed: { name: string; why: string }[]; trash: { id: string; name: string; at: string; copy: boolean; local: boolean; target: string | null }[]; trashDays: number;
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
export type Found = { name: string; ref: string; description: string; flaws: string; findings: Finding[]; have: boolean };
