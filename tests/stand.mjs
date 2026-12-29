// A stand to try the program by hand: an invented library, two projects, an author and a small GitHub on this disk.
//   node tests/stand.mjs [folder]   makes it anew, prints what to type next. Default: .evidence/stand
// Nothing outside the folder is read or written, and "gh" is a stand-in. For macOS and Linux.
import { execFileSync } from 'node:child_process';
import { fakeGithub, fs, path, PACKAGE, SKL, team, write } from './world.mjs';

const at = path.resolve(process.argv[2] ?? path.join(PACKAGE, '.evidence', 'stand'));
const MARK = '.skl-stand';
if (fs.existsSync(at) && (!fs.statSync(at).isDirectory() || fs.readdirSync(at).length) && !fs.existsSync(path.join(at, MARK))) throw new Error(`${at} is not a stand, choose another folder`);
fs.rmSync(at, { recursive: true, force: true });
write(path.join(at, MARK), 'Made by tests/stand.mjs, which deletes this folder to make it anew.\n');
const w = team({ after() {} }, { library: 'own', root: at });
fakeGithub(w);
// team shows an order of work, dev only the links between its skills.
w.flow();
// The stand-in is a script of the older kind, and the package around the stand says otherwise.
write(path.join(w.root, 'bin/package.json'), '{ "type": "commonjs" }\n');
const git = path.join(w.root, 'gitconfig');
fs.appendFileSync(git, `[url "file://${w.author}"]\n\tinsteadOf = https://github.com/ann/skills.git\n[user]\n\tname = Ann Author\n\temail = ann@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\thooksPath = /dev/null\n`);
write(path.join(w.root, 'bin/skl'), `#!/bin/sh\nexec "${process.execPath}" "${SKL}" "$@"\n`);
fs.chmodSync(path.join(w.root, 'bin/skl'), 0o755);
const vars = { SKL_HOME: w.user, SKL_CONFIG_DIR: w.config, SKL_CACHE_DIR: path.join(w.root, 'cache'), GIT_CONFIG_GLOBAL: git, SKL_LANG: 'en', TMPDIR: path.join(w.root, 'tmp') };
write(path.join(w.root, 'env.sh'), `${Object.entries(vars).map(([k, v]) => `export ${k}="${v}"`).join('\n')}\nexport PATH="${path.join(w.root, 'bin')}:$PATH"\n`);
const run = (...args) => execFileSync(path.join(w.root, 'bin/skl'), args, { cwd: w.root, encoding: 'utf8', env: { ...process.env, ...vars, PATH: w.path } });
run('sync', '--apply');
run('save', '--apply');
console.log(`. ${path.join(w.root, 'env.sh')}\nskl status`);
