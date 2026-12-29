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

test('an address with a password in skills.json lets everything work, and each way out repairs it', t => {
  const w = team(t);
  const r = w.remote();
  const bad = at => at.replace('://', `://bob:${PASSWORD}@`);
  w.settings.packs.team.publish = bad('https://git.test/a/team');
  w.settings.packs.dev.from = bad('https://git.test/a/dev');
  w.save();
  for (const args of [['status'], ['pack'], ['sync', '--apply']]) {
    const out = w.skl(args);
    ok(!out.includes(PASSWORD), args.join(' '));
    if (args[0] === 'sync') continue;
    match(out, /address of the pack team holds a password[^\n]*skl pack publish team --to https:\/\/git\.test\/a\/team\. [^\n]*skl pack publish team --off --apply/);
    match(out, /pack dev came from holds a password[^\n]*skl doctor --apply/);
  }
  deepEqual(w.data(['status']).passwords.map(p => [p.pack, p.field]), [['dev', 'from'], ['team', 'publish']]);
  match(w.skl(['pack', 'publish', 'team', '--apply'], 2), /nothing goes there[^\n]*--to https:\/\/git\.test\/a\/team/);
  // Another decision is written past it.
  w.skl(['pack', 'edit', 'team', '--when', 'a team works', '--apply']);
  w.skl(['pack', 'publish', 'team', '--off', '--apply']);
  equal(w.mark(), undefined);
  w.settings = w.json();
  w.settings.packs.team.publish = bad('https://git.test/a/team');
  w.settings.packs.dev.from = 'https://git.test/a/dev';
  w.save();
  w.pub('--to', r.to, '--apply');
  equal(w.mark(), r.to);
  doesNotMatch(w.skl(['status']), /password/);
});

test('doctor and status name a written address with a password, and what they say repairs it', t => {
  const w = team(t);
  const clean = 'https://git.test/a/team';
  const bad = clean.replace('://', `://bob:${PASSWORD}@`);
  Object.assign(w.settings.packs.team, { publish: bad, from: bad });
  w.settings.projects.shop.remote = bad.replace('team', 'shop');
  const first = w.lock().sources[w.src];
  w.save();
  const lock = path.join(w.lib, 'skills.lock.json');
  w.github['git.test'] = w.src;
  write(lock, JSON.stringify({ ...w.lock(), sources: { [bad]: w.lock().sources[w.src] }, accepted: { a: `${bad} skills/x/SKILL.md net`, b: `${bad}@build SKILL.md net` }, published: { [bad]: { skills: {}, number: 7 }, [bad.replace('bob', 'ann')]: { skills: {}, number: 2 } }, origins: { ...w.lock().origins, build: { ...w.lock().origins.build, from: `${bad}@build` } } }));
  const text = w.skl(['doctor'], 1);
  ok(!text.includes(PASSWORD));
  match(text, /! The address of the pack team holds a password or a token, nothing goes there: https:\/\/\*\*\*@git\.test\/a\/team\. [^\n]*has to be replaced[^\n]*\n +→ skl pack publish team --to https:\/\/git\.test\/a\/team\n/);
  match(text, /! The address the pack team came from[^\n]*\*\*\*@git\.test[^\n]*\n +→ skl doctor --apply\n/);
  match(text, /! An address in skills\.lock\.json[^\n]*\*\*\*@git\.test[^\n]*\n +→ skl doctor --apply\n/);
  match(text, /! The address of the project shop[^\n]*\*\*\*@git\.test[^\n]*\n +→ skl doctor --apply\n/);
  match(w.skl(['status']), /An address in skills\.lock\.json holds a password/);
  ok(read(lock).includes(PASSWORD));
  match(w.skl(['doctor', '--apply'], 1), /written without passwords now/);
  for (const file of [lock, path.join(w.lib, 'skills.json')]) ok(!read(file).includes(PASSWORD));
  doesNotMatch(w.skl(['doctor'], 1), /password/);
  deepEqual([w.mark(), w.json().packs.team.from, w.json().projects.shop.remote], [clean, clean, clean.replace('team', 'shop')]);
  equal(w.lock().published[clean].number, 7);
  equal(w.lock().sources[clean], w.lock().sources[w.src] ?? first);
  equal(w.lock().origins.build.from, `${clean}@build`);
});

test('a source is found by the address the windows show, with the password hidden', t => {
  const w = world(t);
  const [at, shown] = ['https://bob:', 'https://***'].map((user, i) => `${user}${i ? '' : PASSWORD}@git.test/a/b`);
  const now = w.publish('build', 'v2');
  const lock = w.lock();
  lock.origins.build.from = `${at}@build`;
  Object.assign(lock, { sources: { [at]: lock.sources[w.src] }, origins: { build: lock.origins.build } });
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  Object.assign(w.vars, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.${w.src}.insteadOf`, GIT_CONFIG_VALUE_0: at });
  const ask = request => {
    const run = spawnSync(process.execPath, [path.join(path.dirname(SKL), '../src/panel/worker.mjs')], { input: JSON.stringify(request), encoding: 'utf8', env: w.env() });
    ok(!run.stdout.includes(PASSWORD));
    return JSON.parse(run.stdout);
  };
  const [{ id }] = ask({ action: 'state' }).sources;
  equal(id, shown);
  deepEqual(ask({ action: 'updates', source: id }), { updates: [shown], failed: [] });
  ask({ action: 'skip', source: id });
  deepEqual({ ...w.lock().skipped }, { [at]: now });
  ask({ action: 'updates', source: id });
  w.skl(['undo', '--apply']);
  deepEqual(ask({ action: 'update', source: id }).accepted, [shown]);
  match(w.library('build'), /v2/);
  deepEqual(ask({ action: 'updates', source: id, back: true }).updates, [shown]);
  // A new skill from there too, by the command an update names.
  w.skl(['pack', 'add', 'dev', `${shown}@plan`, '--apply']);
  match(w.library('plan'), /plan v1/);
});

// --- README

test('only the marks of the program are filled, any other text of README is looked through', t => {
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

test('names of models, colours, classes and examples are not keys, however many digits they have', t => {
  const w = team(t);
  const r = w.remote();
  w.wiki([
    'api_key = "test-key-123"', 'token: "fake-token-123"', 'API_KEY=sk-test-123', 'token = "color-gray-900"', '--token: color.blue.500', 'token: "text-sm-600"',
    'token = gpt-4-0613', 'token: "gpt-3.5-turbo-0125"', 'token = claude-sonnet-4-5-20250929', '.sk-FadingCircleAnimation { }', '.sk-double-bounce1-of-the-spinner { }',
    'secret = base64url(randomBytes(24))', 'token_type = "HS256"', 'api_key: "2024-05-01T10:00"', '--token-shadow: #ff00aa12', 'token = src/auth/token2.ts',
  ].join('\n'));
  deepEqual(plan(w, r).findings, []);
  // What looks random is a value, with or without a known form.
  const random = [`Tr0ub${'4dor'}`, `q9w8${'e7r6t5'}`, `550e8400-e29b-${'41d4-a716-446655440000'}`, `aB3dE5gH${'7jK9'}`];
  w.wiki(random.map(v => `token = "${v}"`).join('\n'));
  deepEqual(found(w, r).map(([, at]) => at), random.map((_, i) => `skills/wiki/SKILL.md:${5 + i}`));
});

test('a password people make of words and years is found, the words around passwords are not', t => {
  const w = team(t);
  const r = w.remote();
  // In parts: a scanner of this repository would take them for real ones.
  const people = [
    ['password: ', 'Marina', '1990'], ['DB_PASSWORD=', 'postgres', '2023'], ['password = "', 'Winter', '2024!"'], ['пароль: ', 'Qwerty', '123'], ['pwd: ', 'letmein', '99'],
    ['"password": "', 'hunter', '22"'], ['password: ', 'hunter', '2'], ["passwd='", 'MyDog', "7!'"], ['passphrase: "', 'correct-horse-42', '-battery"'], ['POSTGRES_PASSWORD=', 'myapp_prod', '_77'],
  ].map(parts => parts.join(''));
  w.wiki(people.join('\n'));
  const { findings } = plan(w, r, 1);
  deepEqual(findings.map(f => [f.rule, `${f.at}:${f.line}`]), people.map((_, i) => ['secret', `skills/wiki/SKILL.md:${5 + i}`]));
  ok(!JSON.stringify(findings).includes('Marina'));
  w.wiki(['password: password1', 'password = "test-password-1"', 'password: argon2id', 'password: DB_PASSWORD_2', 'password: $PASS_2', 'password = req.body.password2', 'password: "at least 8 characters"', 'password = hash2(value)', 'token: token2', 'secret = "winter2024"'].join('\n'));
  deepEqual(plan(w, r).findings, []);
});

test('a skill from a clone of somebody’s repository is asked about, one from the person’s own is not', t => {
  const w = team(t);
  const clone = (name, remote) => {
    const at = repository(path.join(w.root, 'work', name));
    git(at, 'remote', 'add', 'origin', remote);
    skill(path.join(at, 'skills', name), `${name} v1`);
    w.skl(['adopt', path.join(at, 'skills', name), '--apply']);
    w.skl(['pack', 'add', 'team', name, '--apply']);
  };
  clone('lint', 'git@github.com:Bob/Tools.git');
  clone('format', 'https://git.test/me/things.git');
  deepEqual({ ...w.lock().doubts }, { lint: 'Bob/Tools@lint', format: 'https://git.test/me/things@format' });
  clone('draw', 'ssh://git@git.test:2222/me/draw.git');
  equal(w.lock().doubts.draw, 'https://git.test/me/draw@draw');
  // The pack goes to the owner of the last two.
  const r = w.remote();
  const to = 'https://git.test/me/team.git';
  const n = Number(w.env().GIT_CONFIG_COUNT ?? 0);
  Object.assign(w.vars, { GIT_CONFIG_COUNT: String(n + 1), [`GIT_CONFIG_KEY_${n}`]: `url.${r.to}.insteadOf`, [`GIT_CONFIG_VALUE_${n}`]: to });
  const { findings } = plan(w, { to }, 1);
  deepEqual(findings.map(f => [f.rule, f.what]), [['author', 'Bob/Tools@lint']]);
  match(findings[0].text, /was taken from a clone of that repository/);
});

test('a name in an address is ordinary, a token in its place is refused', t => {
  const w = team(t);
  const r = w.remote();
  w.wiki(`clone https://my-organization-2024-team@dev.azure.com/x/y\nclone https://${PASSWORD}${PASSWORD}@git.test/x/y`);
  deepEqual(found(w, r), [['secret', 'skills/wiki/SKILL.md:6', 'password']]);
  const github = `gh${'p_'}aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3fG5`;
  for (const name of [`${PASSWORD}${PASSWORD}`, github]) match(w.skl(['get', `https://${name}@git.test/a/b@build`], 2), /holds a password or a token/);
  w.settings.packs.team.publish = 'https://my-organization-2024-team@dev.azure.com/x/y';
  w.save();
  deepEqual(w.data(['status']).passwords, []);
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
  deepEqual({ ...w.lock().opened }, { [`${r.to}@wiki`]: 'wiki' });
  fs.rmSync(path.join(w.lib, 'skills/wiki@public'), { recursive: true });
  w.wiki('for me');
  match(w.stop('--apply'), /public text is gone, the common one would go[^\n]*skills\/wiki\/SKILL\.md[\s\S]*skl variant wiki public/);
  w.pub('--accept');
  w.wiki('for me and Ann');
  match(w.stop('--apply', '--accept'), /The last plan did not show this/);
  match(r.read('skills/wiki/SKILL.md'), /for everybody/);
  match(w.pub('--apply', '--accept'), /Went out with your consent[\s\S]*public text is gone/);
  // It is the text of the pack now.
  deepEqual({ ...w.lock().opened }, {});
  w.wiki('the next one');
  w.pub('--apply');
});

// A pack whose wiki has gone out from its text for everybody.
function openWiki(t) {
  const w = team(t);
  const r = w.remote();
  w.skl(['variant', 'wiki', 'public', '--apply']);
  skill(path.join(w.lib, 'skills/wiki@public'), 'for everybody');
  w.pub('--to', r.to, '--apply');
  return { w, r, gone: key => fs.rmSync(path.join(w.lib, 'skills', key), { recursive: true }) };
}

test('that a skill went out from its public text is remembered while the skill is away from the pack', t => {
  const { w, r, gone } = openWiki(t);
  w.skl(['pack', 'drop', 'team', 'wiki', '--apply']);
  w.pub('--apply');
  gone('wiki@public');
  w.wiki('for me');
  w.skl(['pack', 'add', 'team', 'wiki', '--apply']);
  deepEqual(found(w, r), [['open', 'skills/wiki/SKILL.md', 'wiki']]);
  // A new public text ends the question, and its next loss asks it again.
  w.skl(['variant', 'wiki', 'public', '--apply']);
  w.pub('--apply');
  gone('wiki@public');
  deepEqual(found(w, r), [['open', 'skills/wiki/SKILL.md', 'wiki']]);
});

test('only the skill it happened to is asked about: a rename takes the record along, another skill has nothing to do with it', t => {
  const { w, r, gone } = openWiki(t);
  w.skl(['rename', 'wiki', 'notes', '--apply']);
  deepEqual({ ...w.lock().opened }, { [`${r.to}@notes`]: 'notes' });
  const text = w.library('notes@public');
  gone('notes@public');
  deepEqual(found(w, r), [['open', 'skills/notes/SKILL.md', 'notes']]);
  // A step back brings the record back too, and a sending in between is no obstacle.
  write(path.join(w.lib, 'skills/notes@public/SKILL.md'), text);
  w.pub('--apply');
  w.skl(['undo', '--apply']);
  deepEqual({ ...w.lock().opened }, { [`${r.to}@wiki`]: 'wiki' });

  for (const key of ['wiki', 'wiki@public']) gone(key);
  skill(path.join(w.lib, 'skills/lint'), 'for me');
  w.made('lint');
  w.settings = w.json();
  w.settings.packs.team.skills = ['lint', 'build', 'test'];
  w.settings.projects.hub.skills = ['lint'];
  w.save();
  deepEqual(plan(w, r).findings, []);
});

test('a version that goes out through the public text of another one gets a copy of it with the new name', t => {
  const w = team(t);
  const r = w.remote();
  w.skl(['variant', 'wiki', 'shop', '--apply']);
  w.skl(['variant', 'wiki', 'public', '--apply']);
  skill(path.join(w.lib, 'skills/wiki@public'), 'for everybody');
  skill(path.join(w.lib, 'skills/wiki@shop'), 'for the shop');
  w.settings = w.json();
  w.settings.packs.team.skills = ['wiki@shop', 'build', 'test'];
  w.save();
  w.pub('--to', r.to, '--apply');
  match(w.skl(['rename', 'wiki@shop', 'notes', '--apply']), /text for everybody is copied: skills\/wiki@public → skills\/notes@public\. The other versions of wiki keep theirs/);
  ok(exists(path.join(w.lib, 'skills/wiki@public')));
  equal(w.lock().origins['notes@public'].from, 'notes@shop');
  w.pub('--apply');
  deepEqual(r.list().filter(f => /wiki|notes/.test(f)), ['skills/notes/SKILL.md']);
  match(r.read('skills/notes/SKILL.md'), /name: notes[\s\S]*for everybody/);
  // The common skill goes on giving out its own.
  w.skl(['rename', 'wiki', 'pages', '--apply']);
  ok(exists(path.join(w.lib, 'skills/pages@public')) && !exists(path.join(w.lib, 'skills/wiki@public')));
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

test('home folders are found behind the name of a disk and in Linux inside Windows', t => {
  const w = team(t);
  const r = w.remote();
  const places = ['/System/Volumes/Data/Users/alice', '/Volumes/Mac/Users/alice', '/Volumes/Macintosh HD/Users/alice', '\\\\wsl$\\Ubuntu\\home\\alice', '\\\\wsl.localhost\\Ubuntu\\home\\alice', '//wsl$/Ubuntu/home/alice'];
  w.wiki(places.map(p => `open ${p}${p.includes('\\') ? '\\' : '/'}notes`).join('\n'));
  deepEqual(found(w, r), places.map((p, i) => ['home', `skills/wiki/SKILL.md:${5 + i}`, p]));
  w.wiki('open /Volumes/Mac/Users/you/x, \\\\wsl$\\Ubuntu\\home\\user\\x, /Volumes/Backup/x, https://api.dev/users/alice');
  deepEqual(plan(w, r).findings, []);
});

test('a skill from a folder of this computer goes only as the person’s own, by their word, and the folder is named nowhere', t => {
  const w = team(t);
  const r = w.remote();
  const lock = w.lock();
  const at = pathToFileURL(w.author).href;
  lock.sources[at] = lock.sources[w.src];
  lock.origins.build.from = `${at}@build`;
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  const { findings, stops } = plan(w, r, 1);
  deepEqual([stops, findings.map(f => [f.rule, f.at])], [[], [['author', 'skills/build/SKILL.md']]]);
  match(findings[0].text, /came from a folder of this computer[^\n]*If it is yours, let it out: it goes as your own/);
  w.agree(['pack', 'publish', 'team', '--to', r.to]);
  match(r.read('README.md'), /\| \[build\]\(skills\/build\/SKILL\.md\) \| Skill build \| the author of the pack \|/);
  for (const file of r.list()) ok(!r.read(file).includes(at), file);
  equal(JSON.parse(r.read('skill-pack.json')).skills.find(s => s.name === 'build').source, undefined);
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

const RULES = 'Read the whole file before a change.\nName the reason of every change.\nRun the checks and show what they say.';
const lockFile = (root, skills) => write(path.join(root, 'skills-lock.json'), JSON.stringify({ version: 1, skills }));

test('every way of adoption writes down the author the lock of the project names', async t => {
  const w = team(t);
  // By folder: the project is not in the library at all.
  const app = repository(path.join(w.root, 'work', 'app'));
  skill(path.join(app, '.agents/skills/lint'), 'lint v1');
  skill(path.join(app, '.agents/skills/format'), 'format v1');
  skill(path.join(app, '.agents/skills/draw'), 'draw v1');
  lockFile(app, { lint: { source: 'bob/tools', sourceType: 'github' }, format: { source: 'https://github.com/bob/tools.git' }, draw: { source: 'https://git.test/bob/draw' } });
  match(w.skl(['adopt', path.join(app, '.agents/skills/lint'), '--apply']), /It came from bob\/tools@lint/);
  w.skl(['adopt', path.join(app, '.agents/skills/format'), '--apply']);
  // The search of the panel takes a skill in the same way.
  const run = spawnSync(process.execPath, [path.join(path.dirname(SKL), '../src/panel/worker.mjs')], { input: JSON.stringify({ action: 'take', path: path.join(app, '.agents/skills/draw') }), encoding: 'utf8', env: w.env() });
  deepEqual(JSON.parse(run.stdout), { id: 'draw' });
  deepEqual({ ...w.lock().authors }, { lint: 'bob/tools@lint', format: 'bob/tools@format', draw: 'https://git.test/bob/draw@draw' });
  // The lock of the home folder tells about the skills of agents, not about any folder in it.
  skill(path.join(w.user, 'drafts/sketch'), 'mine');
  skill(path.join(w.user, '.agents/skills/plot'), 'plot v1');
  write(path.join(w.user, '.agents/.skill-lock.json'), JSON.stringify({ version: 3, skills: { sketch: { source: 'bob/tools' }, plot: { source: 'bob/tools' } } }));
  for (const at of ['drafts/sketch', '.agents/skills/plot']) w.skl(['adopt', path.join(w.user, at), '--apply']);
  deepEqual([w.lock().authors.sketch, w.lock().authors.plot], [undefined, 'bob/tools@plot']);
});

test('before a publication the projects of this computer are asked about a skill nobody has written down', t => {
  const w = team(t);
  const r = w.remote();
  w.wiki(RULES);
  lockFile(w.shop, { wiki: { source: 'bob/tools' } });
  const { findings, skills } = plan(w, r, 1);
  deepEqual([findings.map(f => [f.rule, f.what]), skills[0].source], [[['author', 'bob/tools@wiki']], 'bob/tools']);
  // The project has another skill under this name.
  skill(path.join(w.shop, '.agents/skills/wiki'), 'Something else altogether.');
  deepEqual(plan(w, r).findings, []);
});

test('a text much like somebody’s skill is asked about, a namesake with a text of its own is not', t => {
  const w = team(t);
  const r = w.remote();
  skill(path.join(w.author, 'skills/dev/build'), RULES);
  commit(w.author);
  w.skl(['update']);
  w.skl(['update', '--apply']);
  // The same name, another text.
  skill(path.join(w.lib, 'skills/build@shop'), 'How we bake bread.\nTake flour and water.\nWait until the morning.');
  w.made('build@shop');
  w.settings.packs.team.skills = ['wiki', 'build@shop', 'test'];
  w.save();
  deepEqual(plan(w, r).findings, []);
  // Another name, much of the same text, and the library's copy of the author's skill has been rewritten since.
  w.wiki(`${RULES}\nAnd a line of my own.`);
  skill(path.join(w.lib, 'skills/build'), 'Rewritten here from the first line to the last.');
  const { findings, skills } = plan(w, r, 1);
  deepEqual(findings.map(f => [f.rule, f.at, f.what]), [['author', 'skills/wiki/SKILL.md', 'ann/skills@build']]);
  match(findings[0].text, /Nobody knows who wrote wiki: it is much like ann\/skills@build/);
  equal(skills[0].doubt, 'ann/skills');
});

test('a doubt found at adoption outlives the skill it is like, and goes along with a new name and a version', t => {
  const w = team(t);
  const r = w.remote();
  skill(path.join(w.author, 'skills/dev/build'), RULES);
  commit(w.author);
  w.skl(['update']);
  w.skl(['update', '--apply']);
  skill(path.join(w.shop, '.agents/skills/checks'), `${RULES}\nOur own line.`);
  w.skl(['adopt', 'shop', 'checks', '--apply']);
  deepEqual({ ...w.lock().doubts }, { checks: 'ann/skills@build' });
  w.settings = w.json();
  w.settings.packs = { team: { ...w.settings.packs.team, skills: ['wiki', 'checks'] } };
  w.settings.projects.shop.skills = ['checks'];
  w.settings.needs = {};
  w.save();
  w.skl(['remove', 'build', '--apply']);
  w.skl(['rename', 'checks', 'habits', '--apply']);
  deepEqual(found(w, r), [['author', 'skills/habits/SKILL.md', 'ann/skills@build']]);
  w.skl(['variant', 'habits', 'shop', '--apply']);
  w.skl(['remove', 'habits', '--apply']);
  w.skl(['pack', 'add', 'team', 'habits@shop', '--apply']);
  deepEqual(found(w, r), [['author', 'skills/habits/SKILL.md', 'ann/skills@build']]);
  // What went to the trash knows it too.
  w.skl(['restore', 'habits', '--apply']);
  equal(w.lock().doubts.habits, 'ann/skills@build');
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
  match(notes.join('\n'), /do not go to the pack[^\n]*skills\/wiki\/\.env, skills\/wiki\/\.env\.local, skills\/wiki\/cache\/page\.html, skills\/wiki\/sub\/\.env\.production, skills\/test\/\.env/);
  w.pub('--to', r.to, '--apply');
  // Another computer has none of them and agrees that the pack is fresh.
  for (const file of ['.env', '.env.local', 'cache', 'sub']) fs.rmSync(path.join(at, file), { recursive: true });
  equal(w.data(['status']).published[0].behind, false);
});

test('a skill whose SKILL.md is held back stops the pack, and nothing of it is written for others', t => {
  const w = team(t);
  const r = w.remote();
  skill(path.join(w.lib, 'skills/lint'), 'for me', 'when: never\n');
  w.made('lint');
  write(path.join(w.lib, '.gitignore'), '# mine\nskills/lint/\n');
  w.settings.packs.team.skills.push('lint');
  w.settings.needs.lint = ['wiki'];
  w.save();
  const { stops, skills, files } = plan(w, r, 1);
  deepEqual(stops.map(s => [s.code, s.text]), [['held', 'Git of the library ignores skills/lint/SKILL.md, so the skill cannot leave this computer']]);
  match(stops[0].fix, /take the rule out of skills\/\.gitignore:2, or leave the skill at home: skl pack drop team lint --apply/);
  ok(!skills.some(s => s.name === 'lint') && !files.some(f => f.includes('lint')));
  match(w.skl(['variant', 'lint', 'public'], 2), /Git of the library ignores skills\/lint\/SKILL\.md/);
  w.skl(['variant', 'lint', 'shop', '--apply']);
  ok(exists(path.join(w.lib, 'skills/lint@shop/SKILL.md')));
  // The other way out.
  write(path.join(w.lib, '.gitignore'), '# mine\n');
  ok(plan(w, r).files.includes('skills/lint/SKILL.md'));
});

test('the library is asked about the files of a skill with a Git of its own, and a version takes nothing that stays', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  const at = path.join(w.lib, 'skills/wiki');
  repository(at);
  write(path.join(w.lib, '.gitignore'), 'private.md\n');
  write(path.join(at, '.gitignore'), 'cache/\n');
  for (const file of ['private.md', 'cache/page.html', '.env', 'open.md']) write(path.join(at, file), 'x');
  const inWiki = files => files.filter(f => /wiki\/(private|cache|\.env|open)/.test(f));
  deepEqual(inWiki(plan(w, r).files), ['skills/wiki/open.md']);
  // The same behind a link, where Git of the library answers nothing about a path.
  const far = path.join(w.root, 'elsewhere/lint');
  skill(far, 'lint');
  write(path.join(far, 'private.md'), 'x');
  fs.symlinkSync(far, path.join(w.lib, 'skills/lint'), 'junction');
  w.made('lint');
  w.skl(['pack', 'add', 'team', 'lint', '--apply']);
  deepEqual(plan(w, r).files.filter(f => f.includes('lint')), ['skills/lint/SKILL.md']);
  w.skl(['pack', 'drop', 'team', 'lint', '--apply']);
  // The library's Git takes such a folder as one record of another repository.
  commit(at);
  commit(w.lib);
  deepEqual(inWiki(plan(w, r).files), ['skills/wiki/open.md']);
  const inVersion = key => fs.readdirSync(path.join(w.lib, 'skills', key)).filter(f => f !== 'cache' && !f.startsWith('.git')).sort();
  w.skl(['variant', 'wiki', 'public', '--apply']);
  deepEqual(inVersion('wiki@public'), ['SKILL.md', 'open.md']);
  ok(!exists(path.join(w.lib, 'skills/wiki@public/cache/page.html')));
  // A version of a project stays on this computer and takes everything.
  w.skl(['variant', 'wiki', 'shop', '--apply']);
  deepEqual(inVersion('wiki@shop'), ['.env', 'SKILL.md', 'open.md', 'private.md']);
  ok(exists(path.join(w.lib, 'skills/wiki@shop/cache/page.html')));
});

test('a link that leads nowhere is a finding, and the skill is taken, merged and published with it', t => {
  const w = team(t);
  const r = w.remote();
  const from = path.join(w.root, 'work', 'lint');
  skill(from, 'lint v1');
  try {
    fs.symlinkSync('./gone.md', path.join(from, 'old.md'));
  } catch {
    return t.skip('no links on this computer');
  }
  w.skl(['adopt', from, '--apply']);
  w.skl(['pack', 'add', 'team', 'lint', '--apply']);
  deepEqual(plan(w, r, 1).findings.map(f => [f.rule, f.file]), [['outside', 'skills/lint/old.md']]);
  w.agree(['pack', 'publish', 'team', '--to', r.to]);
  equal(r.read('skills/lint/old.md'), './gone.md');
  // Both texts have changed: the version meets the news of the common one.
  w.skl(['variant', 'lint', 'shop', '--apply']);
  write(path.join(w.lib, 'skills/lint@shop/shop.md'), 'x');
  write(path.join(w.lib, 'skills/lint/more.md'), 'x');
  w.skl(['update']);
  w.skl(['update', '--apply']);
  // Windows keeps the address with its own slash.
  equal(fs.readlinkSync(path.join(w.lib, 'skills/lint@shop/old.md')).replaceAll('\\', '/'), './gone.md');
  ok(exists(path.join(w.lib, 'skills/lint@shop/more.md')));
});

// A skill of the project shop, and a file in it that only this computer may see.
const NOTE = 'Prices of our supplier.';
function secluded(w, hide) {
  const at = path.join(w.shop, '.agents/skills/lint');
  skill(at, 'lint v1');
  for (const file of ['notes.txt', 'open.md']) write(path.join(at, file), file === 'open.md' ? 'x' : NOTE);
  hide(at);
  w.skl(['adopt', 'shop', 'lint', '--apply']);
  w.skl(['pack', 'add', 'team', 'lint', '--apply']);
  return at;
}
const exclude = (dir, line) => fs.appendFileSync(path.join(dir, '.git/info/exclude'), `${line}\n`);
const sent = r => r.list().filter(f => /lint|check/.test(f));

test('a file that Git hides past the skill itself stays here after the adoption, and the plan names it', t => {
  const ways = {
    'its own Git': at => (repository(at), exclude(at, 'notes.txt')),
    'the exclude of the project': (at, w) => exclude(w.shop, 'notes.txt'),
    'the rules of the project': (at, w) => write(path.join(w.shop, '.gitignore'), '.agents/skills/lint/notes.txt\n'),
    'a Git deeper in the skill': at => (write(path.join(at, 'sub/notes.txt'), NOTE), write(path.join(at, 'sub/open.md'), 'x'), repository(path.join(at, 'sub')), exclude(path.join(at, 'sub'), 'notes.txt'), fs.rmSync(path.join(at, 'notes.txt'))),
  };
  for (const library of ['inside', 'own'])
    for (const [name, hide] of Object.entries(ways)) {
      const w = team(t, { library });
      const r = w.remote();
      secluded(w, at => hide(at, w));
      const { notes, files } = plan(w, r);
      ok(!files.some(f => f.includes('notes.txt')) && files.includes('skills/lint/open.md'), name);
      match(notes.join('\n'), /are not published[^\n]*skills\/lint\/(sub\/)?notes\.txt\. [^\n]*"hidden" of skills\.lock\.json/, name);
      w.pub('--to', r.to, '--apply');
      ok(!sent(r).some(f => f.includes('notes')), name);
    }
});

test('a hidden file stays hidden in a version, under a new name, after a step back and without its Git', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  const cloud = repository(path.join(w.root, 'cloud'));
  git(cloud, 'config', 'receive.denyCurrentBranch', 'ignore');
  commit(w.lib);
  git(w.lib, 'remote', 'add', 'origin', cloud);
  git(w.lib, 'push', '-q', '-u', 'origin', 'main');
  // wiki lies in the library with a Git of its own, and a change of its text takes that Git away.
  const wiki = path.join(w.lib, 'skills/wiki');
  repository(wiki);
  exclude(wiki, 'notes.txt');
  write(path.join(wiki, 'notes.txt'), NOTE);
  const hidden = () => Object.fromEntries(Object.entries(w.lock().hidden ?? {}));
  const quiet = () => {
    const { files } = plan(w, r);
    ok(!files.some(f => f.includes('notes.txt')), files.join());
    return true;
  };
  match(w.skl(['variant', 'wiki', 'shop', '--apply']), /Git hides these files[^\n]*skills\/wiki@shop\/notes\.txt/);
  ok(exists(path.join(w.lib, 'skills/wiki@shop/notes.txt')));
  w.skl(['pack', 'drop', 'team', 'wiki', '--apply']);
  w.skl(['pack', 'add', 'team', 'wiki@shop', '--apply']);
  ok(quiet());
  w.skl(['pack', 'drop', 'team', 'wiki@shop', '--apply']);
  w.skl(['pack', 'add', 'team', 'wiki', '--apply']);
  w.skl(['mode', 'wiki', 'name', '--apply']);
  ok(!exists(path.join(wiki, '.git')) && quiet());
  w.skl(['undo', '--apply']);
  ok(quiet());
  w.skl(['rename', 'wiki', 'checks', '--apply']);
  ok(quiet());
  deepEqual(Object.keys(hidden()).sort(), ['skills/checks', 'skills/wiki@shop']);
  w.skl(['undo', '--apply']);
  ok(quiet());
  w.skl(['remove', 'wiki', '--apply']);
  equal(hidden()['skills/wiki'], undefined);
  w.skl(['restore', 'wiki', '--apply']);
  ok(quiet());
  // The person's other computer gets it: without the file a sync there would take the project's one for a former text.
  w.skl(['save', '--apply']);
  ok(git(cloud, 'ls-tree', '-r', '--name-only', 'main').includes('skills/wiki@shop/notes.txt'));
});

const said = /are not published[^\n]*skills\/lint\/notes\.txt/;
test('a hidden file does not come to a version of the skill, to its public text or through a merge by hand', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  const text = (...lines) => `${['one', 'two', 'three', 'four', 'five', 'six', 'seven'].map(l => lines.find(([was]) => was === l)?.[1] ?? l).join('\n')}`;
  const at = secluded(w, () => fs.rmSync(path.join(w.at(w.shop, 'lint'), 'notes.txt')));
  skill(at, text());
  commit(w.shop);
  w.skl(['sync', '--apply']);
  const quiet = () => {
    const { files, notes } = plan(w, r);
    ok(files.includes('skills/lint/open.md') && !files.some(f => f.includes('notes')), files.join());
    match(notes.join('\n'), /are not published[^\n]*notes\.txt/);
  };
  for (const to of ['public', 'hub']) w.skl(['variant', 'lint', to, '--apply']);
  for (const key of ['lint@public', 'lint@hub']) skill(path.join(w.lib, 'skills', key), text(['seven', key]));
  // The file appears in the project later, with an edit that goes to all versions.
  exclude(w.shop, 'notes.txt');
  write(path.join(at, 'notes.txt'), NOTE);
  skill(at, text(['one', 'ONE']));
  commit(w.shop);
  w.skl(['sync', '--apply']);
  w.skl(['update']);
  w.skl(['update', '--apply']);
  match(w.library('lint@public'), /ONE[\s\S]*lint@public/);
  ok(exists(path.join(w.lib, 'skills/lint@public/notes.txt')));
  quiet();
  w.skl(['pack', 'drop', 'team', 'lint', '--apply']);
  w.skl(['pack', 'add', 'team', 'lint@hub', '--apply']);
  fs.rmSync(path.join(w.lib, 'skills/lint@public'), { recursive: true });
  quiet();
});

test('a text merged by hand keeps what Git hid in the project', t => {
  const w = team(t);
  const r = w.remote();
  const at = secluded(w, dir => fs.rmSync(path.join(dir, 'notes.txt')));
  exclude(w.shop, 'notes.txt');
  write(path.join(at, 'notes.txt'), NOTE);
  w.edit(w.shop, 'lint', 'here');
  skill(path.join(w.lib, 'skills/lint'), 'there');
  w.skl(['settle', 'shop', 'lint', '--keep', 'all', '--apply'], 2);
  skill(path.join(w.config, 'merge/lint/skill'), 'both');
  w.skl(['resolve', 'lint', '--apply']);
  match(w.library('lint'), /both/);
  const { files, notes } = plan(w, r);
  ok(!files.some(f => f.includes('notes')), files.join());
  match(notes.join('\n'), said);
});

test('a file is hidden also where the project ignores all its skills, where the skill has a Git of its own and where its rule stays behind', t => {
  const rules = (w, text) => write(path.join(w.shop, '.gitignore'), text);
  const ways = {
    'all skills and the file': (at, w) => (rules(w, '.agents/\n'), exclude(w.shop, 'notes.txt')),
    'all skills by stars': (at, w) => rules(w, 'notes.txt\n.agents/skills/*/**\n'),
    'a Git of the skill and a rule of the project': (at, w) => (repository(at), rules(w, 'notes.txt\n')),
    'only what is named is open': (at, w) => rules(w, '.agents/skills/lint/*\n!SKILL.md\n!open.md\n'),
  };
  for (const [name, hide] of Object.entries(ways)) {
    const w = team(t);
    secluded(w, at => hide(at, w));
    const { files, notes } = plan(w, w.remote());
    ok(files.includes('skills/lint/open.md') && !files.some(f => f.includes('notes')), `${name}: ${files.join()}`);
    match(notes.join('\n'), said, name);
  }
  // A folder of the person's: its .gitignore is not a part of the skill and is not taken.
  const w = team(t, { library: 'own' });
  const from = repository(path.join(w.root, 'work/my-lint'));
  write(path.join(from, 'SKILL.md'), '---\nname: lint\ndescription: Skill lint\n---\nlint\n');
  write(path.join(from, '.gitignore'), 'scripts/notes.txt\n');
  for (const file of ['notes.txt', 'run.js']) write(path.join(from, 'scripts', file), NOTE.slice(0, 5));
  match(w.skl(['adopt', from, '--apply']), /Git hides these files[^\n]*skills\/lint\/scripts\/notes\.txt/);
  w.skl(['pack', 'add', 'team', 'lint', '--apply']);
  deepEqual(plan(w, w.remote()).files.filter(f => /scripts/.test(f)), ['skills/lint/scripts/run.js']);
});

test('a file that an earlier version has taken in spite of Git is asked about before it goes out, and an open one stays in the pack', t => {
  const w = team(t);
  const r = w.remote();
  const at = secluded(w, () => exclude(w.shop, 'notes.txt'));
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...w.lock(), hidden: undefined }));
  const [found, ...more] = plan(w, r, 1).findings.filter(f => f.rule === 'secluded');
  deepEqual([found.at, more.length], ['skills/lint/notes.txt', 0]);
  match(found.text, /in shop[^\n]*"hidden": \{ "skills\/lint": \["notes\.txt"\] \}/);
  const lock = w.lock();
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...lock, hidden: { 'skills/lint': ['notes.txt'] } }));
  ok(!plan(w, r).files.includes('skills/lint/notes.txt'));
  // "!" – for everybody after all, and then nobody asks, about the next text neither.
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...lock, hidden: { 'skills/lint': ['!notes.txt', 'notes.txt'] } }));
  ok(plan(w, r).files.includes('skills/lint/notes.txt'));
  w.pub('--to', r.to, '--apply');
  write(path.join(at, 'notes.txt'), 'another note');
  w.edit(w.shop, 'lint', 'lint v2');
  w.skl(['sync', '--apply']);
  w.pub('--apply');
  match(r.read('skills/lint/notes.txt'), /another note/);
});

test('a hidden text under the name of an open file does not go out without a word, from another computer neither', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  const at = w.at(w.shop, 'lint');
  skill(at, 'lint v1');
  write(path.join(at, 'config.json'), 'a template');
  commit(w.shop);
  w.skl(['adopt', 'shop', 'lint', '--apply']);
  w.skl(['pack', 'add', 'team', 'lint', '--apply']);
  w.pub('--to', r.to, '--apply');
  git(w.shop, 'rm', '-q', '--cached', '.agents/skills/lint/config.json');
  write(path.join(w.shop, '.gitignore'), 'config.json\n');
  write(path.join(at, 'config.json'), 'our own');
  w.edit(w.shop, 'lint', 'lint v2');
  w.skl(['sync', '--apply']);
  deepEqual([...w.lock().hidden['skills/lint']], ['?config.json']);
  const found = code => plan(w, r, code).findings.map(f => [f.rule, f.at]);
  deepEqual(found(1), [['secluded', 'skills/lint/config.json']]);
  w.skl(['variant', 'lint', 'public', '--apply']);
  deepEqual(found(1), [['secluded', 'skills/lint@public/config.json']]);
  fs.rmSync(path.join(w.lib, 'skills/lint@public'), { recursive: true });
  // The project is not on this computer.
  delete w.device.projects.shop;
  w.saveDevice();
  deepEqual(found(1), [['secluded', 'skills/lint/config.json']]);
  w.skl(['save', '--apply'], 1);
  match(r.read('skills/lint/config.json'), /a template/);
  w.pub('--accept', '--apply');
  match(r.read('skills/lint/config.json'), /our own/);
  deepEqual(found(0), []);
});

test('a public text copied to a new name still asks about the hidden text in it', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  const file = name => path.join(w.lib, 'skills', name, 'config.json');
  w.skl(['variant', 'wiki', 'public', '--apply']);
  w.skl(['variant', 'wiki', 'hub', '--apply']);
  w.skl(['pack', 'new', 'second', 'wiki@hub', '--when', 'x', '--apply']);
  write(file('wiki@public'), 'our own');
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...w.lock(), hidden: { 'skills/wiki@public': ['?config.json'] } }));
  w.skl(['rename', 'wiki', 'red', '--apply']);
  ok(exists(file('red@public')) && exists(file('wiki@public')));
  deepEqual(plan(w, r, 1).findings.map(f => [f.rule, f.at]), [['secluded', 'skills/red@public/config.json']]);
});

test('a hidden file whose name begins with a sign of the list stays here, and the plan says what to write', t => {
  const w = team(t);
  const r = w.remote();
  const names = ['!key.txt', '?ask.txt', 'key.txt'];
  if (process.platform === 'win32') names.splice(1, 1);
  const at = secluded(w, dir => names.forEach(f => (write(path.join(dir, f), NOTE), exclude(w.shop, f.replace('!', '\\!').replace('?', '\\?')))) ?? exclude(w.shop, 'notes.txt'));
  ok(exists(at));
  const files = () => plan(w, r).files.filter(f => /key|ask/.test(f));
  deepEqual(files(), []);
  const lock = w.lock();
  ok(lock.hidden['skills/lint'].includes('\\!key.txt'));
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...lock, hidden: { 'skills/lint': [...lock.hidden['skills/lint'], '!!key.txt'] } }));
  deepEqual(files(), ['skills/lint/!key.txt']);
  // What the question says to write is right for JSON as it stands.
  if (process.platform === 'win32') return;
  write(path.join(at, '\\both.txt'), NOTE);
  write(path.join(w.lib, 'skills/lint/\\both.txt'), NOTE);
  exclude(w.shop, '\\\\both.txt');
  const [{ text }] = plan(w, r, 1).findings;
  const [, home, all] = text.match(/: \[(".*")\] \}.* write (".*") there/);
  for (const [said, go] of [[home, false], [all, true]]) {
    write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...lock, hidden: { 'skills/lint': [...lock.hidden['skills/lint'], JSON.parse(said)] } }));
    equal(plan(w, r).files.includes('skills/lint/\\both.txt'), go, said);
  }
});

test('rules behind a link and names with a letter of two characters hide a file too', t => {
  const w = team(t);
  const rules = path.join(w.root, 'rules');
  const two = 'прайс-й.txt'.normalize('NFD');
  write(rules, 'notes.txt\nпрайс-й.txt\n');
  secluded(w, at => {
    write(path.join(at, two), NOTE);
    fs.rmSync(path.join(w.shop, '.git/info/exclude'), { force: true });
    try {
      fs.symlinkSync(rules, path.join(w.shop, '.git/info/exclude'));
    } catch {
      fs.copyFileSync(rules, path.join(w.shop, '.git/info/exclude'));
    }
  });
  // Where Git tells the two ways of writing apart, the rule is not about this file; it stays here all the same.
  deepEqual(plan(w, w.remote()).files.filter(f => f.includes('lint')), ['skills/lint/SKILL.md', 'skills/lint/open.md']);
});

test('thousands of hidden files are written down as one folder', t => {
  const w = team(t);
  secluded(w, at => {
    write(path.join(at, 'scripts/run.js'), 'x');
    for (let i = 0; i < 30; i++) write(path.join(at, `scripts/node_modules/a/${i}.js`), 'x');
    exclude(w.shop, 'node_modules/\nnotes.txt');
  });
  deepEqual([...w.lock().hidden['skills/lint']], ['notes.txt', 'scripts/node_modules/']);
});

test('another computer keeps the hidden file of a project, and no pack takes it there either', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  commit(w.lib);
  const at = secluded(w, () => exclude(w.shop, 'notes.txt'));
  w.skl(['save', '--apply']);
  const other = path.join(w.root, 'other');
  git(w.root, 'clone', '-q', w.lib, other);
  w.device.library = other;
  w.saveDevice();
  fs.rmSync(path.join(w.root, 'cache'), { recursive: true });
  w.skl(['sync', '--apply']);
  equal(read(path.join(at, 'notes.txt')), NOTE);
  ok(!plan(w, r).files.some(f => f.includes('notes')));
});

test('a rule about one place of the library follows the skill to its new name', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  write(path.join(w.lib, '.gitignore'), 'skills/wiki/notes.txt\npacks/team/draft.md\n*.log\n');
  for (const file of ['skills/wiki/notes.txt', 'skills/wiki/a.log', 'packs/team/draft.md']) write(path.join(w.lib, file), NOTE);
  w.skl(['rename', 'wiki', 'checks', '--apply']);
  w.skl(['pack', 'rename', 'team', 'crew', '--apply']);
  // What the rules reach by themselves is not repeated.
  deepEqual({ ...w.lock().hidden }, { 'packs/crew': ['draft.md'], 'skills/checks': ['notes.txt'] });
  const { files } = w.data(['pack', 'publish', 'crew', '--to', r.to]);
  ok(!files.some(f => /notes|draft|\.log/.test(f)), files.join());
});

test('only what is hidden there is held back: not the whole skill, not a file the library already gives to everybody', t => {
  const w = team(t);
  const r = w.remote();
  // The project keeps its skills out of Git, and the skill has a rule of its own, which goes along.
  write(path.join(w.shop, '.gitignore'), '.agents/\n');
  write(path.join(w.lib, 'skills/test/dist.js'), 'x');
  const at = secluded(w, dir => write(path.join(dir, '.gitignore'), 'notes.txt\n'));
  equal(w.lock().hidden, undefined);
  deepEqual(plan(w, r).files.filter(f => f.includes('lint')), ['skills/lint/.gitignore', 'skills/lint/SKILL.md', 'skills/lint/open.md']);
  // The person has taken the rule away: the file goes.
  write(path.join(w.lib, 'skills/lint/.gitignore'), '# nothing\n');
  w.skl(['sync', '--apply']);
  ok(plan(w, r).files.includes('skills/lint/notes.txt'));
  // The copy in the project is hidden by a rule about folders called dist, the library has the same file open.
  write(path.join(w.shop, '.gitignore'), 'dist/\n');
  write(path.join(w.lib, 'skills/lint/dist/run.js'), 'run');
  w.skl(['sync', '--apply']);
  write(path.join(at, 'dist/own.js'), NOTE);
  w.edit(w.shop, 'lint', 'lint v2');
  w.skl(['settle', 'shop', 'lint', '--keep', 'mine', '--apply']);
  match(w.library('lint'), /lint v2/);
  // Who made that file first is not known any more, so it is asked about before it goes out for the first time.
  const { files, findings } = plan(w, r, 1);
  deepEqual(findings.map(f => [f.rule, f.at]), [['secluded', 'skills/lint/dist/run.js']]);
  ok(files.includes('skills/lint/dist/run.js') && !files.includes('skills/lint/dist/own.js'), files.join());
});

test('a skill that somebody has put into the library by hand is asked about once', t => {
  const w = team(t);
  const r = w.remote();
  const other = w.remote('other');
  const by = name => plan(w, r, 1).findings.filter(f => f.what === name).map(f => [f.rule, f.at]);
  skill(path.join(w.lib, 'skills/tdd'), 'Red, then green.');
  w.skl(['new', 'lint', '--when', 'code is written', '--apply']);
  w.skl(['pack', 'add', 'team', 'tdd', 'lint', '--apply']);
  // The program has seen the folder and kept its text; that does not make it the author.
  w.skl(['add', 'shop', 'tdd', '--apply']);
  deepEqual(by('tdd'), [['author', 'skills/tdd/SKILL.md']]);
  deepEqual(by('lint'), []);
  const said = w.stop('--to', r.to);
  match(said, /Nobody knows who wrote tdd: its folder was put into the library by hand/);
  match(said, /tdd +whose is unknown/);
  // The question goes along with a new name and a version.
  w.skl(['rename', 'tdd', 'red', '--apply']);
  deepEqual(by('red'), [['author', 'skills/red/SKILL.md']]);
  w.pub('--to', r.to, '--accept', '--apply');
  ok(r.list().includes('skills/red/SKILL.md'));
  // Another text and another address: the answer holds, also when the publication is taken back.
  w.skl(['undo', '--apply']);
  deepEqual(w.data(['pack', 'publish', 'team', '--to', r.to]).findings, []);
  w.pub('--to', r.to, '--apply');
  skill(path.join(w.lib, 'skills/red'), 'Red, green, then clean.');
  w.pub('--apply');
  w.skl(['pack', 'new', 'second', 'red', '--when', 'x', '--apply']);
  deepEqual(w.data(['pack', 'publish', 'second', '--to', other.to]).findings, []);
  // It was deleted, and somebody's folder came under the same name.
  w.skl(['remove', 'red', '--apply']);
  skill(path.join(w.lib, 'skills/red'), 'Another one.');
  w.skl(['pack', 'add', 'team', 'red', '--apply']);
  deepEqual(by('red'), [['author', 'skills/red/SKILL.md']]);
});

test('a library that no command has written yet is not asked about, a folder put there later is', t => {
  const w = team(t);
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify({ ...w.lock(), versions: { build: ['0'.repeat(16)] } }));
  const by = code => plan(w, w.remote(), code).findings.map(f => f.what);
  deepEqual(by(0), []);
  w.skl(['new', 'lint', '--when', 'code is written', '--apply']);
  deepEqual(by(0), []);
  skill(path.join(w.lib, 'skills/tdd'), 'Red, then green.');
  w.skl(['pack', 'add', 'team', 'tdd', '--apply']);
  deepEqual(by(1), ['tdd']);
});

test('a skill that went out before the program began to ask is not asked about', t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  const lock = w.lock();
  delete lock.versions.wiki;
  write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  w.wiki('v2');
  w.pub('--apply');
  match(r.read('skills/wiki/SKILL.md'), /v2/);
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
