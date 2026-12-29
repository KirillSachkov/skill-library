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
// News of an author's repository, or of the common skill of a version. gone: the author has removed the skill. left: only his pack has no more of it.
export type Update = {
  id: string; common: string | null; from: string; to: string; back?: boolean; added: string[];
  skills: { ref: string; name: string; gone?: boolean; patch?: Patch[]; findings?: Finding[]; edited?: boolean; clash?: string[]; left?: boolean }[];
  pack?: PackNews;
};
// What has changed in the composition of somebody's pack. on: the author has written this need down, or has taken it back.
export type PackNews = {
  name: string; flaw: string | null; when: string | null;
  added: { name: string; ref: string; description: string; findings: Finding[]; needs: string[]; neededBy: string[] }[];
  gone: { name: string; key: string }[]; needs: { name: string; need: string; on: boolean }[];
};
// What came of taking the news: what has joined the pack and what waits for a decision of its own.
export type Taken = { clash: Clash[]; pack: { name: string; joined: string[]; added: { name: string; command: string }[] } | null };
export type Clash = { key: string; files: string[]; path: string; place: string | null };
// Null publish: the pack stands only in this library. from: somebody's repository the pack was taken from.
export type Pack = { id: string; when: string; skills: string[]; from: string | null; page: string | null; publish: Public | null };
// How its skills work together. order: false – nobody has described it, the picture shows links. pictures: by the route, '' – all of them; null with a mistake in the description.
export type Flow = { order: boolean; file: string; problems: string[]; unseen: string | null; routes: { id: string; name: string }[]; pictures: Record<string, { light: string; dark: string }> | null };
// The public copy of a pack against the library. broken: the last sending broke off, nobody knows what has arrived. text: the difference in words.
export type Lag = { to: string; page: string; sent: boolean; broken: boolean; behind: boolean; text: string; added: string[]; changed: string[]; removed: string[]; files: boolean; about: boolean };
export type Public = Lag & { fix: string | null };
export type PublicFinding = { rule: string; title: string; file: string; at: string; line: number | null; text: string; what: string | null; key: string; accepted: boolean };
// Everything that will become public, before it is sent. print: which plan the person has seen.
export type Job = {
  pack: string; to: string; page: string; create: boolean; visibility: string | null; readers: string; signed: string; empty: boolean; author: { name: string; email: string };
  skills: { name: string; key: string; source: string | null; license: string | null; doubt: string | null; unknown: boolean }[]; files: string[]; changes: { file: string; change: 'added' | 'changed' | 'removed' }[];
  message: string | null; findings: PublicFinding[]; foreign: { folder: string; files: { file: string; change: 'added' | 'changed' | 'removed'; at: string | null }[] } | null;
  stops: { code: string; text: string; fix?: string }[]; notes: string[]; blocked: boolean; print: string;
};
// replaced: the license files that give way to a new one.
export type Plan = Job & { created: string[]; replaced: string[]; sent: boolean; stale: boolean };
// One pack of a saving. ready: it will go. same: the repository already holds it. stopped: job says by what. failed: error says why. held: one of the last two.
export type Sending = { pack: string; to: string; page: string; lag: Lag; held: boolean; result: 'ready' | 'sent' | 'same' | 'stopped' | 'failed'; job: Job | null; error?: string; reason?: string | null };
// A new file with keys: the library does not save it until the person says so. ignore: the line of .gitignore that keeps it here.
export type Asked = { file: string; held?: boolean; key: string; ignore: string };
export type Saving = { dirty: string[]; asks: Asked[]; kept?: string[]; ahead: number; packs: Sending[]; unrecorded?: string | null };
export type LogEntry = { id: number; at: string; what: string; detail: string; undone: boolean; canUndo: boolean };
export type State = {
  version: string; storage: { id: string; path: string; what: string }[]; lang: 'en' | 'ru'; window: number | null; days: number;
  // Null until the logs are read for the first time.
  logs: { id: string; title: string; keeps: boolean; sessions: number; unread: number }[] | null;
  library: { path: string; git: { own: boolean; project: string; branch: string; remote: boolean; ahead: number; behind: number; dirty: string[]; asks: Asked[] } | null };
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
