// Everything GitHub checks, in one command: npm run check. What passes says one line, what fails shows why.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const run = (name, command) =>
  new Promise(done => {
    const from = Date.now();
    let text = '';
    const child = spawn(command, { cwd: root, shell: true });
    for (const out of [child.stdout, child.stderr]) out.setEncoding('utf8').on('data', d => (text += d));
    child.on('close', code => {
      // The tests repeat those that failed at the end.
      const why = text.slice(Math.max(0, text.lastIndexOf('✖ failing tests:')));
      console.log(`${code === 0 ? '✓' : '✗'} ${name}, ${Math.round((Date.now() - from) / 1000)} s${code === 0 ? '' : `\n${why}`}`);
      done(code === 0);
    });
  });

// The package holds web/, so it is built before the package is packed.
const built =
  (await run('the tools of the panel', 'npm ci --no-audit --no-fund')) &&
  (await run('the panel is built', 'npm run build')) &&
  (await run('web/ in Git matches its source', `node -e "const s = require('child_process').execSync('git status --porcelain web') + ''; console.log(s); process.exit(s ? 1 : 0)"`));
const passed = await Promise.all([run('tests', 'node tests/run.mjs'), run('the package: install, use, publish, upgrade, remove', 'node tests/package.mjs')]);
process.exit(built && passed.every(Boolean) ? 0 : 1);
