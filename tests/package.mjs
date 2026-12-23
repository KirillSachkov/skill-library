// Installs the packed program the way a person does and uses it in an empty home folder.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const box = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'skl-package-')));
const home = path.join(box, 'home folder');
fs.mkdirSync(home);
const env = { ...process.env, SKL_HOME: home, SKL_CONFIG_DIR: path.join(box, 'config'), SKL_CACHE_DIR: path.join(box, 'cache'), SKL_LANG: 'en' };
const run = (command, cwd = box) => execSync(command, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const [{ filename }] = JSON.parse(run(`npm pack --json --pack-destination "${box}"`, root));
run(`npm install --prefix "${box}" --no-audit --no-fund "${path.join(box, filename)}"`);
const skl = path.join(box, 'node_modules', '.bin', process.platform === 'win32' ? 'skl.cmd' : 'skl');
const library = path.join(home, 'my skills');

run(`"${skl}" init "${library}" --agents claude-code,codex --apply`);
run(`"${skl}" status --check`);
for (const dir of ['.agents', '.claude']) assert.ok(fs.existsSync(path.join(home, dir, 'skills', 'skill-library', 'SKILL.md')), dir);

const main = path.join(box, 'node_modules', '@kirillsachkov', 'skill-library', 'bin', 'skl.mjs');
const child = spawn(process.execPath, [main, 'ui', '--port', '0', '--no-open'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
const address = await new Promise(done => child.stdout.on('data', d => /http:\S+/.test(d) && done(String(d).match(/http:[^\s#]+/)[0])));
const page = await new Promise((done, fail) => http.get(address, res => {
  let text = '';
  res.on('data', d => (text += d)).on('end', () => done(text));
}).on('error', fail));
child.kill();
await new Promise(done => child.once('close', done));
assert.match(page, /Skill Library/);

run(`"${skl}" leave --apply`);
assert.ok(!fs.lstatSync(path.join(home, '.agents', 'skills', 'skill-library')).isSymbolicLink());
fs.rmSync(box, { recursive: true, force: true, maxRetries: 5 });
console.log(`${filename}: installed, used and left`);
