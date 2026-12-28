// The whole way of a person in an empty home folder: the installer, daily use, a public pack that another computer
// installs and follows, update, removal, the way back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { exec, execSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const box = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'skl-package-')));
const home = path.join(box, 'home folder');
fs.mkdirSync(home);
const env = { ...process.env, SKL_HOME: home, SKL_CONFIG_DIR: path.join(box, 'config'), SKL_CACHE_DIR: path.join(box, 'cache'), SKL_LANG: 'en', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'ann@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'ann@example.com' };
const run = (command, cwd = box, as = env) => execSync(command, { cwd, env: as, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const windows = process.platform === 'win32';
const [{ filename }] = JSON.parse(run(`npm pack --json --pack-destination "${box}"`, root));
const archive = path.join(box, filename);
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

// The installer, as its one line runs it, with a global npm folder of its own.
const global = path.join(box, 'global');
const place = prefix => fs.mkdirSync(windows ? prefix : path.join(prefix, 'lib', 'node_modules'), { recursive: true });
place(global);
Object.assign(env, { npm_config_prefix: global, SKL_PACKAGE: archive, HOME: home });
const bin = windows ? global : path.join(global, 'bin');
const searched = Object.keys(env).find(k => k.toUpperCase() === 'PATH');
// A program that already stands on this computer must stay out of sight: the installer would update it.
const others = env[searched].split(path.delimiter).filter(dir => !['skl', 'skl.cmd'].some(name => fs.existsSync(path.join(dir, name))));
env[searched] = [bin, ...others].join(path.delimiter);
const install = () => run(windows ? `powershell -NoProfile -ExecutionPolicy Bypass -File "${path.join(root, 'install.ps1')}"` : `sh "${path.join(root, 'install.sh')}"`);
assert.match(install(), new RegExp(`skl ${version.replaceAll('.', '\\.')} is installed`));
const skl = path.join(bin, windows ? 'skl.cmd' : 'skl');
const library = path.join(home, 'my skills');
const program = path.join(global, ...(windows ? [] : ['lib']), 'node_modules', '@kirillsachkov', 'skill-library');

run(`"${skl}" init "${library}" --agents claude-code,codex --apply`);
run(`"${skl}" new mine --when "Always" --apply`);
run(`"${skl}" add global mine --apply`);
run(`"${skl}" status --check`);
run(`"${skl}" doctor`);
for (const dir of ['.agents', '.claude']) assert.ok(fs.existsSync(path.join(home, dir, 'skills', 'skill-library', 'SKILL.md')), dir);

// A public pack. A bare repository stands for GitHub; everything else is what the person and the README of the pack say.
const remote = path.join(box, 'team.git');
run(`git init -q --bare -b main "${remote}"`);
const to = pathToFileURL(remote).href;
run(`"${skl}" pack new team --when "a team writes code" mine --apply`);
assert.match(run(`"${skl}" pack publish team --to ${to}`), /skills\/mine\/SKILL\.md[\s\S]*--apply/);
run(`"${skl}" pack publish team --to ${to} --apply`);

// Another computer, with nothing on it. The commands are taken from README of the pack, only the address of the release is replaced.
const readme = run('git show HEAD:README.md', remote);
const [away, shop] = [path.join(box, 'other home'), path.join(box, 'shop')];
for (const dir of [away, shop]) fs.mkdirSync(dir);
run('git init -q', shop);
const prefix = path.join(box, 'other global');
place(prefix);
const other = { ...env, HOME: away, SKL_HOME: away, SKL_CONFIG_DIR: path.join(box, 'other config'), SKL_CACHE_DIR: path.join(box, 'other cache'), npm_config_prefix: prefix };
other[searched] = [windows ? prefix : path.join(prefix, 'bin'), ...others].join(path.delimiter);
const told = start => {
  const line = readme.split('\n').find(l => l.startsWith(start)) ?? assert.fail(`README of the pack has no ${start}`);
  return run(line.replace(/ +#.*/, '').replace(/https:\S+\.tgz/, `"${archive}"`), shop, other);
};
for (const line of ['npm install -g', 'skl init', 'skl add .']) told(line);
const copy = path.join(shop, '.agents', 'skills', 'mine', 'SKILL.md');
assert.match(fs.readFileSync(copy, 'utf8'), /Always/);

// The author edits the skill and saves the library; the reader asks for news.
const original = path.join(library, 'skills', 'mine', 'SKILL.md');
fs.appendFileSync(original, '\nOne more rule.\n');
assert.match(run(`"${skl}" save --apply`), /team[\s\S]*Update mine/);
assert.match(told('skl update'), /mine: SKILL\.md/);
for (const line of ['skl update --apply', 'skl sync --apply']) told(line);
assert.match(fs.readFileSync(copy, 'utf8'), /One more rule/);
run('skl status --check', shop, other);

// upgrade: a release page of our own says that a newer version exists.
const page0 = http.createServer((req, res) => {
  if (req.url === '/latest') return res.writeHead(302, { location: `${req.headers.host}/tag/v999.0.0` }).end();
  fs.createReadStream(archive).pipe(res);
});
await new Promise(done => page0.listen(0, '127.0.0.1', done));
const later = command => new Promise((done, fail) => exec(command, { cwd: box, env: { ...env, SKL_RELEASES: `http://127.0.0.1:${page0.address().port}` }, encoding: 'utf8' }, (e, out, err) => (e ? fail(new Error(`${out}${err}`)) : done(out))));
assert.match(await later(`"${skl}" upgrade`), /→ 999\.0\.0/);
assert.match(await later(`"${skl}" upgrade --apply`), /→ 999\.0\.0[\s\S]*Nothing to change/);
page0.close();

const main = path.join(program, 'bin', 'skl.mjs');
const child = spawn(process.execPath, [main, 'ui', '--port', '0', '--no-open'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
const address = await new Promise(done => child.stdout.on('data', d => /http:\S+/.test(d) && done(String(d).match(/http:[^\s#]+/)[0])));
const page = await new Promise((done, fail) => http.get(address, res => {
  let text = '';
  res.on('data', d => (text += d)).on('end', () => done(text));
}).on('error', fail));
child.kill();
await new Promise(done => child.once('close', done));
assert.match(page, /Skill Library/);

// Away for good: the skills stay as files, nothing of the program does.
run(`"${skl}" uninstall --apply`);
assert.ok(!fs.existsSync(program) && !fs.existsSync(skl) && !fs.existsSync(env.SKL_CONFIG_DIR) && !fs.existsSync(env.SKL_CACHE_DIR));
for (const dir of ['.agents', '.claude']) assert.match(fs.readFileSync(path.join(home, dir, 'skills', 'mine', 'SKILL.md'), 'utf8'), /Always/);
assert.ok(!fs.lstatSync(path.join(home, '.agents', 'skills', 'mine')).isSymbolicLink());
assert.ok(!fs.existsSync(path.join(home, '.agents', 'skills', 'skill-library')));

// And back: the same library, everything in its place.
install();
run(`"${skl}" init "${library}" --agents claude-code,codex --apply`);
run(`"${skl}" status --check`);
assert.equal(fs.realpathSync(path.join(home, '.agents', 'skills', 'mine')), path.join(library, 'skills', 'mine'));
run(`"${skl}" uninstall --apply`);
fs.rmSync(box, { recursive: true, force: true, maxRetries: 5 });
console.log(`${filename}: installed, used, published, updated, removed, brought back and removed`);
