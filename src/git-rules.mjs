// Which files of a skill's folder Git hides from other people, by the rules around it: .gitignore of the project and of the folder,
// .git/info/exclude, the person's own rules for every repository, and those of a Git inside the folder.
// Git itself cannot be asked in place: where it ignores a folder whole, as a project does with .agents, it says nothing about the files in it.
// So the rules are laid out in an empty repository, the ones about the whole folder are taken out there, and Git is asked about the files.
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

// The line of .gitignore that names one file and nothing else.
export const ignoring = file => `/${file.replace(/[*?[\\]| $/g, '\\$&')}`;
// Which of these files, there already or not, the next "git add" of a project would take. One that its Git holds has been let in.
export function openToGit(root, names) {
  const run = spawnSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], { cwd: root, input: names.join('\0'), encoding: 'utf8' });
  // 1: no rule names any of them. Anything above: no Git here.
  if (run.error || run.status > 1) return [];
  const closed = new Set([...run.stdout.split('\0'), ...ask(root, ['--literal-pathspecs', 'ls-files', '-z', '--', ...names]).split('\0')]);
  return names.filter(f => !closed.has(f));
}

// What a repository says about itself. Asked once: the skills of one project lie in one folder. null – no repository here.
const repositories = new Map();
function repository(cwd) {
  if (!repositories.has(cwd)) {
    const [inside, prefix = '', exclude = ''] = ask(cwd, ['rev-parse', '--is-inside-work-tree', '--show-prefix', '--git-path', 'info/exclude']).split('\n');
    const setting = (...args) => ask(cwd, ['config', ...args]).trim();
    const own = process.env.XDG_CONFIG_HOME || path.join(process.env.HOME ?? process.env.USERPROFILE ?? '', '.config');
    repositories.set(cwd, inside !== 'true' ? null : {
      prefix,
      exclude: path.resolve(cwd, exclude),
      everywhere: path.resolve(cwd, setting('--type=path', '--get', 'core.excludesFile') || path.join(own, 'git', 'ignore')),
      ignoreCase: setting('--type=bool', '--get', 'core.ignoreCase') === 'true',
      held: plain(ask(cwd, ['ls-files', '-z', '--', '.']).split('\0').filter(Boolean)),
    });
  }
  return repositories.get(cwd);
}

// dir: a real folder. A file that one of the repositories holds is open, whatever the rules say.
export function hiddenByGit(dir, all = files(dir)) {
  const [above, name] = [path.dirname(dir), path.basename(dir)];
  const around = [
    ...ownGits(dir).map(sub => ({ cwd: path.join(dir, sub), sub: sub && `${sub}/`, prefix: '', held: f => f.slice(sub ? sub.length + 1 : 0) })),
    { cwd: above, sub: '', prefix: `${name}/`, held: f => `${name}/${f}` },
  ].map(r => ({ ...r, git: repository(r.cwd) })).filter(r => r.git);
  const free = all.filter(f => !around.some(r => f.startsWith(r.sub) && r.git.held.has(r.held(f).normalize('NFC'))));
  const found = plain(around.flatMap(r => hiddenBy(dir, r, free.filter(f => f.startsWith(r.sub)))));
  return all.filter(f => found.has(f.normalize('NFC')));
}
// The files that the .gitignore files in the folder name: these rules go along with the text.
export const hiddenByItself = (dir, all = files(dir)) => (all.some(f => path.posix.basename(f) === RULES) ? layOut(dir, { prefix: '', sub: '', ignoreCase: process.platform !== 'linux' }, all, []) : []);

function hiddenBy(dir, { cwd, sub, prefix: last, git }, names) {
  if (!names.length) return [];
  const prefix = last && git.prefix + last;
  // From the root of the repository down to the folder.
  const steps = prefix.split('/').slice(0, -2);
  const rules = prefix ? [...steps, ''].map((_, i) => [path.join(cwd, ...steps.slice(i).map(() => '..'), RULES), [...steps.slice(0, i), RULES].join('/')]) : [];
  return layOut(path.join(dir, sub), { prefix, sub, ignoreCase: git.ignoreCase }, names, [...rules, [git.exclude, '.git/info/exclude'], [git.everywhere, EVERYWHERE]]);
}

const EVERYWHERE = '.git/everywhere';
function layOut(dir, { prefix, sub, ignoreCase }, names, around) {
  const room = temporaryDir('skl-rules-');
  const write = (to, text) => {
    fs.mkdirSync(path.dirname(path.join(room, to)), { recursive: true });
    fs.writeFileSync(path.join(room, to), text);
  };
  // An empty repository, as "git init" makes it.
  for (const folder of ['objects', 'refs']) fs.mkdirSync(path.join(room, '.git', folder), { recursive: true });
  write('.git/HEAD', 'ref: refs/heads/main\n');
  write('.git/config', `[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tignorecase = ${ignoreCase}\n`);
  // Git follows a link to the rules for a whole repository and for every one, but not a link in place of .gitignore.
  const lay = (from, to) => {
    const file = to.startsWith('.git/') ? fs.statSync(from, { throwIfNoEntry: false }) : stat(from);
    if (file?.isFile()) write(to, fs.readFileSync(from));
  };
  for (const [from, to] of around) lay(from, to);
  for (const file of files(dir).filter(f => path.posix.basename(f) === RULES)) lay(path.join(dir, file), prefix + file);
  // A rule may be about folders alone.
  fs.mkdirSync(path.join(room, prefix), { recursive: true });
  const [folder, skill] = [prefix.slice(0, -1), `${prefix}SKILL.md`];
  // macOS keeps one letter as two characters in some names, and Git compares the rule with the other way of writing.
  const asked = [...new Set([...(prefix ? [folder, skill] : []), ...names.map(f => prefix + f.slice(sub.length)).flatMap(f => [f, f.normalize('NFC')])])].join('\0');
  const check = () => {
    const said = ask(room, ['-c', `core.excludesFile=${slashes(path.join(room, EVERYWHERE))}`, 'check-ignore', '-v', '-z', '--no-index', '--stdin'], asked).split('\0');
    const rules = new Map();
    for (let i = 0; i + 3 < said.length; i += 4) if (!said[i + 2].startsWith('!')) rules.set(said[i + 3], { file: said[i], line: Number(said[i + 1]), rule: said[i + 2] });
    return rules;
  };
  // A rule about the whole folder, .agents/ or skills/*/*, says nothing about single files.
  const whole = rules => {
    if (!prefix) return null;
    const about = rules.get(skill);
    return rules.get(folder) ?? (about && /(^|\/)\*+$/.test(about.rule) && !slashes(about.file).startsWith(prefix) ? about : null);
  };
  let rules = check();
  for (let found = whole(rules), left = 1000; found && left; found = whole(rules), left--) {
    const at = path.resolve(room, found.file);
    const lines = fs.readFileSync(at, 'utf8').split('\n');
    lines[found.line - 1] = '';
    fs.writeFileSync(at, lines.join('\n'));
    rules = check();
  }
  fs.rmSync(room, { recursive: true, force: true });
  if (prefix) rules.delete(folder);
  return [...rules.keys()].filter(f => f !== skill || names.includes(`${sub}SKILL.md`)).map(f => sub + f.slice(prefix.length));
}
