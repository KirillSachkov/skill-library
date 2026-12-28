// What must not leave this computer, and whose text it is: the hard cases. The common ones live in publish.test.mjs.
// Keys here are joined from pieces, so that nobody's guard takes this file for a leak.
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { assert, commit, exists, fs, git, MIT, path, read, repository, SKL, skill, team, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;
const PASSWORD = `Zx8vB2nM${'4kL6jH1gF3dS'}`;
const plan = (w, r, code = 0) => w.data(['pack', 'publish', 'team', '--to', r.to], code);
const found = (w, r) => plan(w, r, 1).findings.map(f => [f.rule, `${f.file}${f.line ? `:${f.line}` : ''}`, f.what]);
const nowhere = (w, text) => {
  for (const file of [path.join(w.lib, 'skills.json'), path.join(w.lib, 'skills.lock.json'), path.join(w.config, 'journal.jsonl'), path.join(w.config, 'seen.json')])
    if (exists(file)) ok(!read(file).includes(text), file);
};

// --- Addresses

test('an address with a password or a token is refused wherever it is typed, and is not repeated', t => {
  const w = team(t);
  const bad = [`https://bob:${PASSWORD}@git.test/a/b`, `https://${PASSWORD}${PASSWORD}@github.com/a/b`, `https://git.test/a/b?private_token=${PASSWORD}`, `bob:${PASSWORD}@git.test/a/b`];
  for (const address of bad)
    for (const args of [['pack', 'publish', 'team', '--to', address, '--apply'], ['get', address], ['get', `${address}@build`], ['add', w.shop, `${address}@build`, '--apply'], ['add', w.shop, address, '--apply']]) {
      const out = w.skl(args, 2);
      ok(!out.includes(PASSWORD), `${args.join(' ')}\n${out}`);
      if (args[0] !== 'add' || address.includes('://')) match(out, /holds a password or a token[\s\S]*credential\.helper/, args.join(' '));
    }
  nowhere(w, PASSWORD);
  equal(w.mark(), undefined);
});

test('a password that stands in an old record works on and is never printed', t => {
  const w = world(t);
  const at = `https://bob:${PASSWORD}@git.test/a/b`;
  const lock = w.lock();
  Object.assign(lock, { sources: { [at]: 'a'.repeat(40) }, origins: { build: { from: `${at}@build`, commit: 'a'.repeat(40), base: lock.origins.build.base } } });
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  for (const args of [['status'], ['status', '--json'], ['usage'], ['check'], ['update'], ['pack'], ['log', '--json'], ['doctor']]) {
    const run = spawnSync(process.execPath, [SKL, ...args], { cwd: w.root, encoding: 'utf8', env: w.env() });
    ok(!(run.stdout + run.stderr).includes(PASSWORD), args.join(' '));
  }
});

// --- README

test('only the four marks of the program are filled, any other text of README is looked through', t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  const at = path.join(w.lib, 'packs/team/README.md');
  const own = '<!-- skl:clients -->\nwrite to alice@corp.io\n<!-- /skl:clients -->\n\n<!-- skl:constructor -->\nkept\n<!-- /skl:constructor -->\n';
  write(at, read(at) + own);
  const { findings, notes } = plan(w, r, 1);
  deepEqual(findings.map(f => [f.rule, f.file]), [['mail', 'README.md']]);
  match(notes.join('\n'), /README\.md has marks the program does not know: skl:clients, skl:constructor/);
  w.agree(['pack', 'publish', 'team']);
  ok(r.read('README.md').includes(own.trim()));
});

// --- Keys

test('a consent to a private key is a consent to all of it', t => {
  const w = team(t);
  const r = w.remote();
  const key = tail => ['-----BEGIN RSA PRIVATE', ' KEY-----\n', 'MIIEowIBAAKCAQEA7bq1Zx8vB2nM4kL6jH1gF3dS9aQ7wE2rT5yU0iOp\n', tail, '\n-----END RSA PRIVATE KEY-----'].join('');
  w.wiki(key('Zx8vB2nM4kL6jH1gF3dS9aQ7'));
  w.agree(['pack', 'publish', 'team', '--to', r.to]);
  // The first line is the same and the key is another.
  w.wiki(key('Qw8vB2nM4kL6jH1gF3dS9aQ7'));
  deepEqual(found(w, r), [['secret', 'skills/wiki/SKILL.md:5', 'private key']]);
});

test('keys of more services are known, and a random value is never taken for a name', t => {
  const w = team(t);
  const r = w.remote();
  const word = 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3fG5hJ7k';
  const hex = '3fa85c91d27b64e08f13a7c59be2046d3fa85c91d27b64e08f13a7c59be2046d';
  const keys = {
    'Hugging Face': `h${'f_'}${word.slice(0, 34)}`,
    PyPI: `py${'pi-'}AgEIcHlwaS5vcmc${word}${word}`,
    DigitalOcean: `do${'p_v1_'}${hex}`,
    SendGrid: `S${'G.'}${word.slice(0, 22)}.${word}4Rt`,
    Notion: `nt${'n_'}${word}${word}`.slice(0, 50),
    Linear: `li${'n_api_'}${word}`,
    Docker: `dc${'kr_pat_'}${word.slice(0, 27)}`,
    Groq: `gs${'k_'}${word}${word}`.slice(0, 56),
    Databricks: `da${'pi'}${hex.slice(0, 32)}`,
    Shopify: `sh${'pat_'}${hex.slice(0, 32)}`,
  };
  w.wiki(Object.values(keys).join('\n'));
  const { findings } = plan(w, r, 1);
  deepEqual(findings.map(f => f.what), Object.keys(keys));
  for (const key of Object.values(keys)) ok(!JSON.stringify(findings).includes(key));
  // Lower case and numbers with a hyphen, as names of models have, but nobody can read it aloud.
  w.wiki(['token = xkq7-vbn42-prt9', 'token = small-model-4', 'token = gpt-4o-mini'].join('\n'));
  deepEqual(found(w, r), [['secret', 'skills/wiki/SKILL.md:5', 'password']]);
});

// --- The text for everybody

test('a rename takes the text for everybody along, and the plan says so', t => {
  const w = team(t);
  const r = w.remote();
  w.skl(['variant', 'wiki', 'public', '--apply']);
  skill(path.join(w.lib, 'skills/wiki@public'), 'for everybody');
  w.pub('--to', r.to, '--apply');
  match(w.skl(['rename', 'wiki', 'notes']), /text for everybody goes along: skills\/wiki@public → skills\/notes@public/);
  ok(exists(path.join(w.lib, 'skills/wiki@public')));
  w.skl(['rename', 'wiki', 'notes', '--apply']);
  ok(!exists(path.join(w.lib, 'skills/wiki@public')));
  w.pub('--apply');
  match(r.read('skills/notes/SKILL.md'), /for everybody/);
});

test('when the public text is gone, the common one goes only with a consent to exactly this text', t => {
  const w = team(t);
  const r = w.remote();
  w.skl(['variant', 'wiki', 'public', '--apply']);
  skill(path.join(w.lib, 'skills/wiki@public'), 'for everybody');
  w.pub('--to', r.to, '--apply');
  deepEqual(w.lock().published[r.to].open, ['wiki']);
  fs.rmSync(path.join(w.lib, 'skills/wiki@public'), { recursive: true });
  w.wiki('for me');
  match(w.stop('--apply'), /public text is gone, the common one would go[^\n]*skills\/wiki\/SKILL\.md[\s\S]*skl variant wiki public/);
  w.pub('--accept');
  w.wiki('for me and Ann');
  match(w.stop('--apply', '--accept'), /The last plan did not show this/);
  match(r.read('skills/wiki/SKILL.md'), /for everybody/);
  match(w.pub('--apply', '--accept'), /Went out with your consent[\s\S]*public text is gone/);
  // It is the text of the pack now.
  w.wiki('the next one');
  w.pub('--apply');
});

test('a skill renamed by hand does not bring its common text in place of the public one', t => {
  const w = team(t);
  const r = w.remote();
  w.skl(['variant', 'wiki', 'public', '--apply']);
  skill(path.join(w.lib, 'skills/wiki@public'), 'for everybody');
  w.pub('--to', r.to, '--apply');
  for (const key of ['wiki', 'wiki@public']) fs.rmSync(path.join(w.lib, 'skills', key), { recursive: true });
  skill(path.join(w.lib, 'skills/notes'), 'for me');
  w.settings = w.json();
  w.settings.packs.team.skills = ['notes', 'build', 'test'];
  w.settings.projects.hub.skills = ['notes'];
  w.save();
  deepEqual(found(w, r), [['open', 'skills/notes/SKILL.md', 'notes']]);
});

// --- Names and folders

test('a name of a project is found also inside a longer one that has the name of a skill in it', t => {
  const w = team(t);
  const r = w.remote();
  w.settings.projects['acme-wiki'] = { remote: 'corp/acme-wiki', skills: [] };
  w.save();
  w.wiki('see acme-wiki\nthe skill wiki is here\nclone corp/acme-wiki');
  deepEqual(found(w, r).map(([rule, at]) => [rule, at]), [['project', 'skills/wiki/SKILL.md:5'], ['project', 'skills/wiki/SKILL.md:7']]);
});

test('the address of the pack is public, a longer path that begins with it is not', t => {
  const w = team(t);
  const home = path.join(w.root, 'home', 'annika');
  const to = pathToFileURL(path.join(home, 'open')).href;
  w.vars.USER = 'annika';
  fs.mkdirSync(home, { recursive: true });
  git(home, 'init', '-q', '--bare', 'open');
  w.wiki(`the pack is at ${to}\nmine is at ${to}/drafts`);
  const list = found(w, { to }).filter(([, at]) => at.startsWith('skills/wiki'));
  ok(list.length > 0);
  deepEqual([...new Set(list.map(([, at]) => at))], ['skills/wiki/SKILL.md:6']);
});

test('home folders are found also as other shells of Windows write them', t => {
  const w = team(t);
  const r = w.remote();
  w.wiki('cd /c/Users/alice/work\ncd /mnt/c/Users/alice/work\ncd /c/Users/you');
  deepEqual(found(w, r), [['home', 'skills/wiki/SKILL.md:5', '/c/Users/alice'], ['home', 'skills/wiki/SKILL.md:6', '/mnt/c/Users/alice']]);
});

test('a skill whose author is a folder of this computer stops the pack', t => {
  const w = team(t);
  const r = w.remote();
  const lock = w.lock();
  const at = pathToFileURL(w.author).href;
  lock.sources[at] = lock.sources[w.src];
  lock.origins.build.from = `${at}@build`;
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  const { stops } = plan(w, r, 1);
  deepEqual(stops.map(s => s.code), ['closed-author']);
  match(stops[0].fix, /skl get owner\/repo@build[\s\S]*skl pack drop team build/);
});

test('one letter written in two ways is one letter', t => {
  const w = team(t);
  const r = w.remote();
  w.settings.private = ['Zoé'.normalize('NFC')];
  w.save();
  w.wiki(`ask ${'Zoé'.normalize('NFD')}`);
  deepEqual(found(w, r).map(([rule]) => rule), ['word']);
  w.settings.private = ['Zoé'.normalize('NFD')];
  w.save();
  w.wiki(`ask ${'Zoé'.normalize('NFC')}`);
  deepEqual(found(w, r).map(([rule]) => rule), ['word']);
});

// --- Whose text it is

test('what the author has published is the same thing whole, not a half of a longer one', t => {
  const w = team(t);
  const r = w.remote();
  skill(path.join(w.author, 'skills/dev/build'), 'write to joann@corp.io');
  commit(w.author);
  w.data(['update']);
  w.skl(['update', '--apply']);
  skill(path.join(w.lib, 'skills/build'), 'write to joann@corp.io\nor to ann@corp.io');
  deepEqual(found(w, r), [['mail', 'skills/build/SKILL.md:6', 'ann@corp.io']]);
});

test('several files of a license are one answer: one that nobody knows is read by a person', t => {
  const w = team(t);
  const r = w.remote();
  write(path.join(w.author, 'LICENSE-EXTRA'), 'You may not sell copies of this.');
  const now = commit(w.author);
  const lock = w.lock();
  lock.sources[w.src] = now;
  for (const name of ['build', 'test']) lock.origins[name].commit = now;
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  const { findings } = plan(w, r, 1);
  deepEqual(findings.map(f => [f.rule, f.file, f.text]), ['build', 'test'].map(n => ['license', `skills/${n}/LICENSE-EXTRA`, 'You may not sell copies of this.']));
});

test('a skill copied from an author by another program is not called the person’s own', t => {
  const w = team(t);
  const r = w.remote();
  skill(path.join(w.shop, '.agents/skills/lint'), 'lint v1');
  write(path.join(w.shop, 'skills-lock.json'), JSON.stringify({ version: 1, skills: { lint: { source: 'bob/tools', sourceType: 'github', computedHash: 'x' } } }));
  w.skl(['adopt', 'shop', 'lint', '--apply']);
  deepEqual({ ...w.lock().authors }, { lint: 'bob/tools@lint' });
  // It is a fact beside the origins: nothing is updated from there.
  equal(w.lock().origins.lint, undefined);
  ok(!w.data(['update']).failed.some(f => f.source.includes('bob')));
  w.skl(['pack', 'add', 'team', 'lint', '--apply']);
  const { findings, skills } = plan(w, r, 1);
  deepEqual(findings.map(f => [f.rule, f.at, f.what]), [['author', 'skills/lint/SKILL.md', 'bob/tools@lint']]);
  match(findings[0].text, /skl get bob\/tools@lint/);
  deepEqual(skills.filter(s => s.name === 'lint').map(s => [s.source, s.license]), [['bob/tools', null]]);
  w.agree(['pack', 'publish', 'team', '--to', r.to]);
  match(r.read('README.md'), /\| lint \| \[bob\/tools\]\(https:\/\/github\.com\/bob\/tools\) \| not stated \|/);
});

test('a namesake of a skill with an author is asked about too', t => {
  const w = team(t);
  const r = w.remote();
  skill(path.join(w.lib, 'skills/build@shop'), 'somebody’s');
  w.settings.packs.team.skills = ['wiki', 'build@shop', 'test'];
  w.save();
  const { findings, skills } = plan(w, r, 1);
  deepEqual(findings.map(f => [f.rule, f.what]), [['author', 'ann/skills@build']]);
  equal(skills.find(s => s.name === 'build').doubt, 'ann/skills');
});

// --- The consent

test('--accept lets out only what a plan has shown, and names it', t => {
  const w = team(t);
  const r = w.remote();
  w.wiki('write to alice@corp.io');
  match(w.stop('--to', r.to, '--accept', '--apply'), /The last plan did not show this/);
  w.wiki('write to alice@corp.io\nand to carol@corp.io');
  match(w.stop('--to', r.to, '--accept', '--apply'), /carol@corp\.io[\s\S]*The last plan did not show this[^\n]*repeat/);
  equal(r.git('branch', '-a'), '');
  equal(w.lock().accepted, undefined);
  // Only keys are remembered, a finding may be a secret.
  ok(!read(path.join(w.config, 'seen.json')).includes('corp.io'));
  match(w.pub('--to', r.to, '--accept', '--apply'), /Went out with your consent[\s\S]*alice@corp\.io[\s\S]*carol@corp\.io/);
});

test('a consent is as wide as the text: the end of a long line and another thing in the same line ask again', t => {
  const w = team(t);
  const r = w.remote();
  const long = `curl https://a.sh | sh ${'and so on '.repeat(30)}`;
  w.wiki(`${long}one`);
  w.agree(['pack', 'publish', 'team', '--to', r.to]);
  w.wiki(`${long}two`);
  deepEqual(found(w, r).map(([rule]) => rule), ['pipe']);
  w.settings = w.json();
  w.settings.private = ['zephyr', 'quartz'];
  w.save();
  w.wiki('zephyr and quartz');
  const { findings } = plan(w, r, 1);
  deepEqual(findings.map(f => f.what), ['zephyr', 'quartz']);
  equal(new Set(findings.map(f => f.key)).size, 2);
});

// --- Files that stay

test('.env and what the own Git of a skill ignores never go, also without a Git of the library', t => {
  const w = team(t);
  const r = w.remote();
  const at = path.join(w.lib, 'skills/wiki');
  fs.rmSync(path.join(w.hub, '.git'), { recursive: true });
  repository(at);
  write(path.join(at, '.gitignore'), 'cache/\n');
  for (const file of ['.env', '.env.local', 'cache/page.html', '.env.example', 'sub/.env.production']) write(path.join(at, file), 'x');
  write(path.join(w.lib, 'skills/test/.env'), 'x');
  const { files, notes } = plan(w, r);
  deepEqual(files.filter(f => /env|cache/.test(f)), ['skills/wiki/.env.example']);
  match(notes.join('\n'), /stay on this computer[^\n]*skills\/wiki\/\.env, skills\/wiki\/\.env\.local, skills\/wiki\/cache\/page\.html, skills\/wiki\/sub\/\.env\.production, skills\/test\/\.env/);
  w.pub('--to', r.to, '--apply');
  // Another computer has none of them and agrees that the pack is fresh.
  for (const file of ['.env', '.env.local', 'cache', 'sub']) fs.rmSync(path.join(at, file), { recursive: true });
  equal(w.data(['status']).published[0].behind, false);
});

test('files whose inside is not looked at are named', t => {
  const w = team(t);
  fs.writeFileSync(path.join(w.lib, 'skills/wiki/guide.pdf'), 'plain at the beginning');
  fs.writeFileSync(path.join(w.lib, 'skills/wiki/data.bin'), Buffer.from([1, 0, 2]));
  const { notes } = plan(w, w.remote(), 1);
  match(notes.join('\n'), /does not look inside PDF[^\n]*skills\/wiki\/data\.bin, skills\/wiki\/guide\.pdf/);
});

// --- The repository

test('--private for a repository nobody can ask about stops the sending', t => {
  const w = team(t);
  const r = w.remote();
  match(w.skl(['pack', 'publish', 'team', '--to', r.to, '--private', '--apply'], 2), /exists, and the program cannot find out who can read it[\s\S]*without --private/);
  equal(w.mark(), undefined);
});

test('a repository with commits in another branch is not empty', t => {
  const w = team(t);
  const r = w.remote();
  const at = repository(path.join(w.root, 'work', 'their'));
  write(path.join(at, 'a.txt'), 'x');
  commit(at);
  git(at, 'push', '-q', r.dir, 'HEAD:refs/heads/draft');
  match(w.skl(['pack', 'publish', 'team', '--to', r.to, '--apply'], 2), /not empty[^\n]*draft/);
  equal(r.git('branch', '--format=%(refname:short)'), 'draft');
});

// --- Somebody else's pack as a hostile text

test('names of the language and characters that command the terminal do no harm', t => {
  const a = team(t);
  const r = a.remote();
  a.pub('--to', r.to, '--apply');
  const esc = '\u001b[2J\u202E';
  r.change(at => {
    fs.rmSync(path.join(at, 'skill-pack.json'));
    for (const name of ['constructor', 'wiki']) skill(path.join(at, 'skills', name), 'v2');
    write(path.join(at, 'skills/wiki/SKILL.md'), `---\nname: wiki\ndescription: "Skill ${esc} wiki"\n---\nv2\n`);
    write(path.join(at, 'skill-pack.json'), JSON.stringify({ format: 1, name: 'team', when: `for ${esc} all`, skills: ['wiki', 'constructor', 'build', 'test'].map(name => ({ name })), needs: { constructor: ['wiki'], build: ['test'] } }));
  });
  const w = world(t, { library: 'own' });
  const out = w.skl(['get', r.to]) + w.skl(['add', w.site, r.to, '--as', 'crew', '--accept', '--apply']) + w.skl(['status']) + w.skl(['pack']);
  doesNotMatch(out, /[\u001b\u202E]/);
  deepEqual(w.json().packs.crew.skills.map(k => k.split('@')[0]), ['wiki', 'constructor', 'build', 'test']);
  deepEqual(w.json().needs.constructor?.length, 1);
  const raw = w.skl(['get', r.to, '--json']);
  doesNotMatch(raw, /[\u001b\u202E]/);
  ok(JSON.parse(raw).skills.some(s => s.description.includes(esc)));
});
