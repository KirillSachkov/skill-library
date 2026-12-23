// The program itself: where it is installed, its latest release, update and removal through npm.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PACKAGE } from './device.mjs';
import { fail } from './errors.mjs';
import { real, stat } from './files.mjs';
import { L } from './lang.mjs';

const NAME = '@kirillsachkov/skill-library';
const RELEASES = process.env.SKL_RELEASES || 'https://github.com/KirillSachkov/skill-library/releases';
const ARCHIVE = `${RELEASES}/latest/download/skill-library.tgz`;

// The folder npm calls prefix, or null when something else put the program here: a clone, npx, another manager.
export function prefix(folder = PACKAGE) {
  const tail = path.join(process.platform === 'win32' ? '' : 'lib', 'node_modules', ...NAME.split('/'));
  const at = folder.endsWith(path.sep + tail) ? folder.slice(0, -tail.length - 1) : null;
  // A project's own node_modules looks the same on Windows, but has package.json next to it.
  return at && !fs.existsSync(path.join(at, 'package.json')) ? at : null;
}
export const removal = () => (prefix() ? `npm uninstall -g --prefix "${prefix()}" ${NAME}` : null);

// Different copies of the program that a shell can find: an update of one leaves the other old.
export function copies() {
  const names = process.platform === 'win32' ? ['skl.cmd'] : ['skl'];
  const found = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).flatMap(dir => names.map(n => path.join(dir, n))).filter(p => stat(p) && real(p));
  return [...new Map(found.map(p => [real(p), p])).values()];
}

export async function latest() {
  try {
    const answer = await fetch(`${RELEASES}/latest`, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    const tag = answer.headers.get('location')?.match(/\/tag\/v(\d+\.\d+\.\d+)$/)?.[1];
    if (tag) return tag;
  } catch {
    /* the reason does not matter: there is no answer */
  }
  return fail(L(`No answer from ${RELEASES}. Check the network and try again`, `${RELEASES} не отвечает. Проверь сеть и повтори`));
}
export const newer = (a, b) => {
  const [x, y] = [a, b].map(v => v.split('.').map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};

function npm(args) {
  const windows = process.platform === 'win32';
  const run = spawnSync('npm', windows ? args.map(a => `"${a}"`) : args, { encoding: 'utf8', shell: windows, cwd: path.parse(PACKAGE).root });
  if (run.status) fail(`npm ${args.join(' ')}\n${run.stderr || run.error?.message || ''}`.trim());
}
export function upgrade() {
  const at = prefix();
  if (!at) fail(L(`The program was not installed by “npm install -g”: it runs from ${PACKAGE}. Update it the way it came here`, `Программа поставлена не через «npm install -g»: она работает из ${PACKAGE}. Обнови её тем же способом, каким ставилась`));
  npm(['install', '-g', '--no-audit', '--no-fund', '--prefix', at, ARCHIVE]);
}
export function uninstall() {
  npm(['uninstall', '-g', '--prefix', prefix(), NAME]);
}
