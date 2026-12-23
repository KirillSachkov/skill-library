// Other people's repositories: fetch the exact version, find a skill in it and recognise it later by its fingerprint.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CACHE_DIR, config, lock } from './config.mjs';
import { fail } from './errors.mjs';
import { digest, files, hash, inside, real, skillAt, stat, temporaryDir } from './files.mjs';
import { ownDir } from './folders.mjs';
import { L } from './lang.mjs';
import { parse } from './packs.mjs';
import { declaredName, setManual } from './skill-file.mjs';
import { msg } from './texts.mjs';

export const git = (args, cwd, timeout = 120000) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout,
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -oBatchMode=yes' },
  }).trimEnd();

export const url = source => (source.includes('://') ? source : `https://github.com/${source}.git`);
export const plainUrl = u =>
  u
    .trim()
    .replace(/^(ssh:\/\/)?git@([^:/]+)[:/]/, 'https://$2/')
    .replace(/^https:\/\/[^@/]+@/, 'https://')
    .replace(/\/$/, '')
    .replace(/\.git$/, '')
    .toLowerCase();

// The latest version: the default branch, or the branch or tag from sources.<source>.follow.
export function head(source) {
  const follow = config?.sources?.[source]?.follow;
  const wanted = follow ? [`refs/heads/${follow}`, `refs/tags/${follow}`, `refs/tags/${follow}^{}`] : ['HEAD'];
  const found = git(['ls-remote', url(source), ...wanted], undefined, 30000)
    .split('\n')
    .filter(Boolean)
    .map(line => line.split(/\s+/));
  // An annotated tag points to a tag object, and "^{}" to the commit itself.
  const line = found.find(([, ref]) => ref.endsWith('^{}')) ?? found[0];
  return line?.[0] || fail(msg.noLatest(source));
}

// The project itself keeps this skill, and the library gives its copies to others.
const remotes = new Map();
export function remoteOf(root) {
  if (!remotes.has(root)) {
    let value = null;
    try {
      value = fs.existsSync(path.join(root, '.git')) ? git(['remote', 'get-url', 'origin'], root) : null;
    } catch {
      /* no remote */
    }
    remotes.set(root, value);
  }
  return remotes.get(root);
}
export function authored(root, name) {
  const sources = Object.keys(lock.skills)
    .filter(ref => ref.includes('@') && parse(ref).name === name)
    .map(ref => parse(ref).source);
  if (!sources.length) return false;
  const remote = remoteOf(root);
  return Boolean(remote) && sources.some(s => plainUrl(url(s)) === plainUrl(remote));
}

// --- Fetch

// Versions stay in the cache by source and commit, so an installed version works without a network.
export function fetchSource(source, commit) {
  const dir = path.join(CACHE_DIR, 'sources', `${source.replace(/[^\w.-]+/g, '-').slice(-60)}-${digest(source, 6)}`, commit);
  if (fs.existsSync(dir)) return dir;
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const next = fs.mkdtempSync(path.join(path.dirname(dir), '.next-'));
  try {
    git(['init', '-q'], next);
    git(['fetch', '-q', '--depth', '1', url(source), commit], next);
    git(['-c', 'core.autocrlf=false', '-c', 'core.symlinks=false', 'checkout', '-q', 'FETCH_HEAD'], next);
    // Another command may have brought the same version meanwhile.
    if (!fs.existsSync(dir)) fs.renameSync(next, dir);
  } catch (e) {
    const why = String(e.stderr || e.message).trim().split('\n').at(-1);
    fail(L(`${source}: could not download the version ${commit.slice(0, 8)}. ${why}`, `${source}: не удалось скачать версию ${commit.slice(0, 8)}. ${why}`), 'network');
  } finally {
    fs.rmSync(next, { recursive: true, force: true });
  }
  return dir;
}

function findSkill(repo, name) {
  const found = files(repo).filter(
    f => f.endsWith('/SKILL.md') && path.posix.basename(path.posix.dirname(f)) === name,
  );
  if (!found.length) return isSingleSkill(repo, name) ? repo : fail(msg.noSkill(name), 'no-skill');
  if (found.length === 1) return path.join(repo, path.dirname(found[0]));

  // Authors keep copies for different clients (.claude/skills, .cursor/skills): the original is outside hidden folders.
  const open = found.filter(f => !f.split('/').some(part => part.startsWith('.')));
  const identical = () => new Set(found.map(f => hash(path.join(repo, path.dirname(f))))).size === 1;
  if (open.length !== 1 && !identical()) fail(msg.severalFolders(name, found.join(', ')));
  return path.join(repo, path.dirname(open[0] ?? found[0]));
}

// The whole repository is one skill.
const isSingleSkill = (repo, name) => skillAt(repo) && declaredName(repo) === name;

// Names of all skills in a downloaded repository or in a folder.
export function skillsIn(repo) {
  const found = files(repo)
    .filter(f => f.endsWith('/SKILL.md'))
    .map(f => path.posix.basename(path.posix.dirname(f)));
  if (skillAt(repo)) found.push(declaredName(repo));
  return [...new Set(found)].filter(n => n && /^[a-z0-9][a-z0-9._-]*$/i.test(n)).sort();
}

// Links from someone's repository are checked out as text with an address.
// Those that lead inside the repository are replaced with the content, the others stay text.
function resolveLinks(repo, skill, out) {
  const base = fs.realpathSync(repo);
  for (const line of git(['ls-files', '-s', '-z'], repo).split('\0')) {
    const [, mode, file] = line.match(/^(\d+) \S+ \d\t([\s\S]+)$/) ?? [];
    const at = mode === '120000' && path.join(base, file);
    if (!at || !inside(at, skill)) continue;
    const to = real(path.resolve(path.dirname(at), fs.readFileSync(at, 'utf8')));
    const rel = to && path.relative(base, to).split(path.sep);
    const outside = !rel || ['', '..', '.git'].includes(rel[0]) || path.isAbsolute(rel[0]);
    if (outside || inside(at, to)) continue;
    const place = path.join(out, path.relative(real(skill), at));
    fs.rmSync(place, { force: true });
    fs.cpSync(to, place, { recursive: true });
  }
}

// Someone's skill together with the author's license: a copy must not travel without it.
const prepared = new Map();
export function withNotices(source, commit, name) {
  const key = `${source} ${commit} ${name}`;
  if (!prepared.has(key)) {
    const repo = fetchSource(source, commit);
    const skill = findSkill(repo, name);
    const out = path.join(temporaryDir('skl-'), name);
    fs.cpSync(skill, out, {
      recursive: true,
      verbatimSymlinks: true,
      filter: f => path.basename(f) !== '.git',
    });
    resolveLinks(repo, skill, out);
    for (const e of fs.readdirSync(repo, { withFileTypes: true })) {
      const isNotice = e.isFile() && /^(licen[sc]e|notice|copying)/i.test(e.name);
      const to = path.join(out, e.name);
      if (isNotice && !fs.existsSync(to)) fs.copyFileSync(path.join(repo, e.name), to);
    }
    prepared.set(key, out);
  }
  return prepared.get(key);
}

function byName(dir, name) {
  const out = path.join(temporaryDir('skl-'), name);
  fs.cpSync(dir, out, { recursive: true, verbatimSymlinks: true });
  setManual(out, true);
  return out;
}

export const isManual = ({ ref, own }) => !own && Boolean(config.manual?.includes(ref));

// The folder a skill is installed from: your own or a downloaded one.
export function sourceDir(skill) {
  if (skill.own) return skillAt(ownDir(skill.name)) ? ownDir(skill.name) : fail(msg.noOwn(skill.name));
  const commit = lock.sources[skill.source] ?? fail(msg.readFirst(skill.ref), 'unread');
  const plain = withNotices(skill.source, commit, skill.name);
  if (!isManual(skill)) return plain;
  const key = `${plain} by name`;
  if (!prepared.has(key)) prepared.set(key, byName(plain, skill.name));
  return prepared.get(key);
}

// --- Recognise a version

// lock.skills keeps fingerprints of every version the program installed, the current one first.
// They tell an old version from a manual edit. lock.manual keeps the current "by name" variant.
export function remember(skill, value) {
  const { ref } = skill;
  const versions = lock.skills[ref] ?? [];
  if (isManual(skill)) {
    lock.manual = { ...lock.manual, [ref]: value };
    if (!versions.includes(value)) lock.skills[ref] = [...versions, value];
  } else if (versions[0] !== value) lock.skills[ref] = [value, ...versions.filter(v => v !== value)];
}

// Fingerprint of the version that must stand now.
export function current(skill) {
  if (skill.own) return hash(sourceDir(skill));
  const variant = lock.manual?.[skill.ref];
  const known = isManual(skill) ? variant : lock.skills[skill.ref]?.find((v, i) => i === 0 && v !== variant);
  if (known) return known;
  const value = hash(sourceDir(skill));
  remember(skill, value);
  return value;
}

// The same skill installed by hand differs only in the license the program adds: it can be replaced without a loss.
export function knowPlain(skill) {
  try {
    const value = current(skill);
    const plain = hash(findSkill(fetchSource(skill.source, lock.sources[skill.source]), skill.name));
    lock.skills[skill.ref] = [...new Set([...(lock.skills[skill.ref] ?? [value]), plain])];
  } catch {
    /* the source is out of reach: the recorded versions decide */
  }
}

// --- What the person typed: owner/repo, a GitHub or skills.sh address, or a folder

export function readAddress(text) {
  const input = text.trim().replace(/^npx skills add /, '');
  const folder = input.startsWith('~/') ? path.join(os.homedir(), input.slice(2)) : input;
  if (/^([.~]|\/|[a-z]:[\\/])/i.test(input)) {
    const at = real(path.resolve(folder));
    if (!at || !stat(at).isDirectory()) fail(L(`No folder ${input}`, `Нет папки ${input}`));
    return { folder: at };
  }
  const site = input.match(/^https?:\/\/(?:www\.)?(?:github\.com|skills\.sh)\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(.*?))?\/?(?:[?#].*)?$/);
  if (site) {
    const [, owner, repo, rest = ''] = site;
    const parts = rest.split('/').filter(p => p && p !== 'SKILL.md');
    const name = parts[0] === 'tree' || parts[0] === 'blob' ? parts.slice(2).at(-1) : parts.at(-1);
    return { source: `${owner}/${repo}`, name };
  }
  if (input.startsWith('own/')) fail(msg.notASource(input));
  const at = input.lastIndexOf('@');
  if (at > 0 && !/[/:]/.test(input.slice(at + 1))) {
    const { source, name } = parse(input);
    return { source, name };
  }
  return { source: parse(`${input}@x`).source };
}
