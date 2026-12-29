// Which files of a skill's folder Git hides from other people, by the rules around it: .gitignore of the project and of the folder,
// .git/info/exclude, the person's own rules for every repository, and those of a Git inside the folder.
// Git itself cannot be asked in place: where it ignores a folder whole, as a project does with .agents, it says nothing about the files in it.
// So the rules are laid out in an empty repository, the ones about the whole folder are taken out there, and Git is asked about the rest.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { files, stat, temporaryDir } from './files.mjs';

const RULES = '.gitignore';
const ask = (cwd, args, input) => {
  const run = spawnSync('git', args, { cwd, input, encoding: 'utf8', maxBuffer: 1 << 28 });
  return run.error || run.status ? '' : run.stdout;
};
// macOS may write one letter as two characters.
export const plain = list => new Set(list.map(f => f.normalize('NFC')));
const slashes = p => p.replaceAll(path.sep, '/');

// The folders inside that have a Git of their own, '' – the folder itself. The Git around it sees nothing in them.
export function ownGits(dir, sub = '') {
  return fs.readdirSync(path.join(dir, sub), { withFileTypes: true }).flatMap(e => (e.name === '.git' ? [sub] : e.isDirectory() ? ownGits(dir, sub ? `${sub}/${e.name}` : e.name) : []));
}

// dir: a real folder. A file that one of the repositories holds is open, whatever the rules say.
export function hiddenByGit(dir, all = files(dir)) {
  const inner = ownGits(dir).map(sub => ({ cwd: path.join(dir, sub), sub: sub && `${sub}/`, prefix: '' }));
  const above = path.dirname(dir);
  const outer = ask(above, ['rev-parse', '--is-inside-work-tree']).trim() === 'true' ? [{ cwd: above, sub: '', prefix: `${ask(above, ['rev-parse', '--show-prefix']).trim()}${path.basename(dir)}/` }] : [];
  const repositories = [...inner, ...outer];
  const held = plain(repositories.flatMap(({ cwd, sub, prefix }) => ask(cwd, ['ls-files', '-z', '--', prefix ? `./${path.basename(dir)}` : '.']).split('\0').filter(Boolean).map(f => (prefix ? f.slice(path.basename(dir).length + 1) : sub + f))));
  const found = plain(repositories.flatMap(r => ignored(dir, r, all.filter(f => f.startsWith(r.sub) && !held.has(f.normalize('NFC'))))));
  return all.filter(f => found.has(f.normalize('NFC')));
}
// The files that the .gitignore files in the folder name: these rules go along with the text.
export const hiddenByItself = (dir, all = files(dir)) => (all.some(f => path.posix.basename(f) === RULES) ? layOut(dir, { prefix: '', sub: '' }, all, []) : []);

function ignored(dir, { cwd, sub, prefix }, names) {
  if (!names.length) return [];
  const around = [];
  // From the root of the repository down to the folder.
  const steps = prefix.split('/').slice(0, -2);
  for (let i = 0; prefix && i <= steps.length; i++) around.push([path.join(cwd, ...Array(steps.length - i).fill('..'), RULES), [...steps.slice(0, i), RULES].join('/')]);
  const at = ask(cwd, ['rev-parse', '--git-path', 'info/exclude']).trim();
  if (at) around.push([path.resolve(cwd, at), '.git/info/exclude']);
  const config = process.env.XDG_CONFIG_HOME || path.join(process.env.HOME ?? process.env.USERPROFILE ?? '', '.config');
  around.push([path.resolve(cwd, ask(cwd, ['config', '--type=path', '--get', 'core.excludesFile']).trim() || path.join(config, 'git', 'ignore')), EVERYWHERE]);
  return layOut(path.join(dir, sub), { prefix, sub }, names, around);
}

const EVERYWHERE = '.git/everywhere';
function layOut(dir, { prefix, sub }, names, around) {
  const room = temporaryDir('skl-rules-');
  ask(room, ['-c', 'init.templateDir=', 'init', '-q']);
  const lay = (from, to) => {
    if (!stat(from)?.isFile()) return;
    fs.mkdirSync(path.dirname(path.join(room, to)), { recursive: true });
    fs.copyFileSync(from, path.join(room, to));
  };
  for (const [from, to] of around) lay(from, to);
  for (const file of files(dir).filter(f => path.posix.basename(f) === RULES)) lay(path.join(dir, file), prefix + file);
  // A rule may be about folders alone.
  fs.mkdirSync(path.join(room, prefix), { recursive: true });
  const check = paths => {
    const said = ask(room, ['-c', `core.excludesFile=${slashes(path.join(room, EVERYWHERE))}`, 'check-ignore', '-v', '-z', '--no-index', '--stdin'], paths.join('\0')).split('\0');
    const rules = [];
    for (let i = 0; i + 3 < said.length; i += 4) if (!said[i + 2].startsWith('!')) rules.push({ file: said[i], line: Number(said[i + 1]), rule: said[i + 2], path: said[i + 3] });
    return rules;
  };
  // A rule about the whole folder, .agents/ or skills/*/*, says nothing about single files.
  const whole = () => {
    const [folder] = prefix ? check([prefix.slice(0, -1)]) : [];
    if (folder) return folder;
    const [skill] = prefix ? check([`${prefix}SKILL.md`]) : [];
    return skill && /(^|\/)\*+$/.test(skill.rule) && !slashes(skill.file).startsWith(prefix) ? skill : null;
  };
  for (let found = whole(), left = 1000; found && left; found = whole(), left--) {
    const at = path.resolve(room, found.file);
    const lines = fs.readFileSync(at, 'utf8').split('\n');
    lines[found.line - 1] = '';
    fs.writeFileSync(at, lines.join('\n'));
  }
  return check(names.map(f => prefix + f.slice(sub.length))).map(r => sub + r.path.slice(prefix.length));
}
