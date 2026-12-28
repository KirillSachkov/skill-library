// The repository of a published pack: its address in words, and what the GitHub CLI knows about it.
// Without "gh" everything works too, only the person creates the repository, and its visibility stays unknown.
import { spawnSync } from 'node:child_process';
import { fail } from './errors.mjs';
import { isInstalled } from './files.mjs';
import { L } from './lang.mjs';
import { plainUrl, url } from './sources.mjs';

// owner/repo when the address is on GitHub, null anywhere else.
export const slug = address => (/^[\w.-]+\/[\w.-]+$/.test(address) ? address : (address.match(/^\w+:\/\/(?:[^@/]+@)?github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i)?.[1] ?? null));
export const page = address => (slug(address) ? `https://github.com/${slug(address)}` : address);
export const same = (a, b) => plainUrl(url(a)) === plainUrl(url(b));

const gh = (args, timeout = 60000) => spawnSync('gh', args, { encoding: 'utf8', timeout, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_HOST: 'github.com' } });
// The answer of gh, which is not an error of Node as that of Git is.
const why = run => String(run.stderr || run.error?.message || '').trim().split('\n').at(-1);

// gh: whether the program may act through it. exists: null when only Git can tell.
export function look(address) {
  const name = slug(address);
  const blind = { gh: false, exists: null, visibility: null };
  if (!name || !isInstalled('gh')) return blind;
  const run = gh(['repo', 'view', name, '--json', 'visibility']);
  if (!run.status && !run.error) return { gh: true, exists: true, visibility: JSON.parse(run.stdout).visibility.toLowerCase() };
  // 4 – nobody has logged in.
  if (run.status === 4 || /HTTP 401/.test(run.stderr)) return blind;
  if (/could not resolve to a repository/i.test(run.stderr)) return { gh: true, exists: false, visibility: null };
  return fail(L(`GitHub did not answer about ${name}: ${why(run)}`, `GitHub не ответил про ${name}: ${why(run)}`), 'network');
}

export function create(address, visibility) {
  const run = gh(['repo', 'create', slug(address), `--${visibility}`]);
  if (run.status || run.error) fail(L(`${address} was not created: ${why(run)}`, `${address} не создан: ${why(run)}`), 'network');
}

// Git asks "gh" for the name and the key, so a person who only logged in there can send too.
export const credentials = (address, loggedIn) =>
  loggedIn && url(address).startsWith('https://github.com/')
    ? ['-c', 'credential.https://github.com.helper=', '-c', 'credential.https://github.com.helper=!gh auth git-credential']
    : [];
