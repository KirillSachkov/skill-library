// A pack in a public repository of its own: what goes there, what stops it, and what happens when something breaks midway.
import test from 'node:test';
import { assert, commit, exists, fs, git, MIT, path, read, skill, team, world, write } from './world.mjs';

const { match, doesNotMatch, equal, deepEqual, ok } = assert;

test('publish shows everything first and writes nothing, then fills the empty repository', t => {
  const w = team(t);
  const r = w.remote();
  const before = read(path.join(w.lib, 'skills.lock.json'));
  const plan = w.pub('--to', r.to);
  match(plan, /file:.*public\.git/);
  match(plan, /Who can read the repository is unknown/);
  match(plan, /t <t@example\.com>[\s\S]*public/);
  match(plan, /\+ skills\/wiki\/SKILL\.md/);
  match(plan, /\+ README\.ru\.md/);
  match(plan, /build +ann\/skills +MIT/);
  match(plan, /--apply/);
  equal(r.git('branch', '-a'), '');
  equal(w.mark(), undefined);
  equal(read(path.join(w.lib, 'skills.lock.json')), before);
  ok(!exists(path.join(w.lib, 'packs')));

  w.pub('--to', r.to, '--apply');
  equal(w.mark(), r.to);
  deepEqual(r.list(), ['LICENSE', 'README.md', 'README.ru.md', 'skill-pack.json', 'skills/build/LICENSE', 'skills/build/SKILL.md', 'skills/test/LICENSE', 'skills/test/SKILL.md', 'skills/wiki/SKILL.md']);
  match(r.read('README.md'), /a team writes code[\s\S]*\| \[wiki\]\(skills\/wiki\/SKILL\.md\) \| Skill wiki \|[\s\S]*npx -y skills add file:/);
  match(r.read('README.ru.md'), /Когда пригодится[\s\S]*Через агента/);
  match(r.read('LICENSE'), /MIT License[\s\S]*Copyright \(c\) \d{4} t/);
  match(r.read('skills/build/LICENSE'), /Ann Author/);
  match(r.read('README.md'), /\| build \| \[ann\/skills\]\(.*\) \| \[MIT\]\(skills\/build\/LICENSE\)/);
  deepEqual(JSON.parse(r.read('skill-pack.json')), {
    format: 1,
    name: 'team',
    when: 'a team writes code',
    skills: [{ name: 'wiki', license: 'MIT' }, { name: 'build', from: `${w.src}@build`, license: 'MIT' }, { name: 'test', from: `${w.src}@test`, license: 'MIT' }],
    needs: { build: ['test'] },
  });
  equal(r.git('log', '-1', '--format=%an <%ae>'), 't <t@example.com>');
  match(w.skl(['pack']), /team +3 +– +file:.*public\.git +a team/);
});

test('a repeat without changes sends nothing, an edit goes as one commit with the names of skills', t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  match(w.pub('--apply'), /nothing to send/);
  deepEqual(r.log(), ['Publish team']);
  w.wiki('v2');
  const [, pack] = w.data(['pack']);
  deepEqual([pack.published.behind, pack.published.changed], [true, ['wiki']]);
  match(w.skl(['pack']), /public\.git, behind/);
  match(w.pub(), /~ skills\/wiki\/SKILL\.md/);
  w.pub('--apply');
  deepEqual(r.log(), ['Update wiki', 'Publish team']);
  match(r.read('skills/wiki/SKILL.md'), /v2/);
  equal(w.data(['pack'])[1].published.behind, false);
});

test("the person's own words in README outlive the next sending, the parts between the marks are written anew", t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  const file = path.join(w.lib, 'packs/team/README.md');
  doesNotMatch(read(file), /npx/);
  write(file, read(file).replace('## Start', 'Written by hand.\n\n## Start'));
  write(path.join(w.lib, 'packs/team/images/scheme.svg'), '<svg/>');
  skill(path.join(w.lib, 'skills/notes'));
  w.skl(['pack', 'add', 'team', 'notes', '--apply']);
  w.pub('--apply');
  match(r.read('README.md'), /Written by hand\.[\s\S]*\[notes\]\(skills\/notes\/SKILL\.md\)/);
  equal(r.read('images/scheme.svg'), '<svg/>');
  match(r.git('log', '-1', '--format=%b'), /Added: notes\nAlso: README\.md/);
  // The person has taken a mark out: nothing is put there, and the plan says so.
  write(file, read(file).replace(/## Update[\s\S]*?(?=## Authors)/, ''));
  match(w.pub(), /no marks for: update/);
});

// --- GitHub

const posix = { skip: process.platform === 'win32' && 'the fake gh is a script with a shebang, Windows runs only gh.exe' };
// A small GitHub: Git goes to a folder in place of https://github.com, and "gh" answers the way the real one does.
function github(w, { login = true } = {}) {
  const home = path.join(w.root, 'github');
  const bin = path.join(w.root, 'bin');
  write(path.join(w.root, 'gitconfig'), `[url "file://${home}/"]\n\tinsteadOf = https://github.com/\n`);
  Object.assign(w.vars, { GIT_CONFIG_GLOBAL: path.join(w.root, 'gitconfig') });
  write(path.join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const [area, action, name, ...rest] = process.argv.slice(2);
const die = (code, text) => (console.error(text), process.exit(code));
if (!${login}) die(4, 'To get started with GitHub CLI, please run:  gh auth login');
const dir = path.join(${JSON.stringify(home)}, name + '.git');
if (area === 'repo' && action === 'view') {
  if (!fs.existsSync(dir)) die(1, "GraphQL: Could not resolve to a Repository with the name '" + name + "'. (repository)");
  console.log(JSON.stringify({ visibility: fs.readFileSync(path.join(dir, 'visibility'), 'utf8') }));
} else if (area === 'repo' && action === 'create') {
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', dir]);
  fs.writeFileSync(path.join(dir, 'visibility'), rest.includes('--private') ? 'PRIVATE' : 'PUBLIC');
} else die(1, 'unknown command');
`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  w.path = `${bin}${path.delimiter}${process.env.PATH}`;
  return { dir: name => path.join(home, `${name}.git`) };
}

test('gh creates the repository, public or private, and only with --apply', posix, t => {
  const w = team(t);
  const hub = github(w);
  match(w.pub('--to', 'me/team'), /There is no such repository yet\. It will be created: public, everybody can read it/);
  ok(!exists(hub.dir('me/team')));
  match(w.pub('--to', 'https://github.com/me/team', '--apply'), /Sent: 9\. The repository is public/);
  equal(w.mark(), 'me/team');
  match(git(hub.dir('me/team'), 'show', 'HEAD:README.md'), /skl add \. me\/team --apply[\s\S]*npx -y skills add me\/team --skill "\*" -y/);
  match(git(hub.dir('me/team'), 'show', 'HEAD:README.md'), /\| Skill wiki \| \[me\]\(https:\/\/github\.com\/me\)/);
  match(w.pub('--apply'), /nothing to send/);
  match(w.skl(['pack', 'publish', 'team', '--private'], 2), /exists and is public/);

  w.skl(['pack', 'new', 'quiet', 'wiki', '--when', 'x', '--apply']);
  match(w.skl(['pack', 'publish', 'quiet', '--to', 'me/quiet', '--private']), /will be created: private/);
  w.skl(['pack', 'publish', 'quiet', '--to', 'me/quiet', '--private', '--apply']);
  equal(read(path.join(hub.dir('me/quiet'), 'visibility')), 'PRIVATE');
});

test('only a publication creates a repository: a save does not, and a repeat of a closed one stays closed', posix, t => {
  const w = team(t, { library: 'own' });
  const hub = github(w);
  const gh = path.join(w.root, 'bin/gh');
  const works = read(gh);
  write(gh, works.replace("action === 'create') {", "action === 'create') {\n  die(1, 'try again later');"));
  match(w.skl(['pack', 'publish', 'team', '--to', 'me/team', '--private', '--apply'], 2), /not created: try again later[\s\S]*skl pack publish team --private --apply/);
  write(gh, works);
  match(w.skl(['save', '--apply'], 1), /There is no repository me\/team[\s\S]*skl pack publish team/);
  ok(!exists(hub.dir('me/team')));
  w.pub('--private', '--apply');
  equal(read(path.join(hub.dir('me/team'), 'visibility')), 'PRIVATE');
  w.wiki('v2');
  w.skl(['save', '--apply']);
  match(git(hub.dir('me/team'), 'show', 'HEAD:skills/wiki/SKILL.md'), /v2/);
});

test('without gh or a login the person hears how to create the repository', posix, t => {
  const w = team(t);
  github(w, { login: false });
  const out = w.skl(['pack', 'publish', 'team', '--to', 'me/team', '--apply'], 2);
  match(out, /There is no repository me\/team[\s\S]*github\.com\/new\?owner=me&name=team[\s\S]*gh auth login/);
  equal(w.mark(), undefined);
  // A folder with Git and without gh.
  fs.rmSync(path.join(w.root, 'bin/gh'));
  const without = w.path.split(path.delimiter).filter(d => !exists(path.join(d, 'gh')));
  if (!without.some(d => exists(path.join(d, 'git')))) fs.symlinkSync('/usr/bin/git', path.join(w.root, 'bin/git'));
  w.path = [path.join(w.root, 'bin'), ...without].join(path.delimiter);
  match(w.skl(['pack', 'publish', 'team', '--to', 'me/team', '--apply'], 2), /Create an empty repository/);
});

test('the address: a repository that is empty or already ours, one for each pack', t => {
  const w = team(t);
  const [r, busy] = [w.remote(), w.remote('busy')];
  busy.change(at => write(path.join(at, 'app.js'), 'x'));
  match(w.skl(['pack', 'publish', 'team', '--to', busy.to, '--apply'], 2), /not empty: app\.js/);
  match(w.skl(['pack', 'publish', 'team'], 2), /--to owner\/repo/);
  match(w.skl(['pack', 'publish', 'team', '--to', w.root], 2), /not to a folder/);
  match(w.skl(['pack', 'publish', 'team', '--to', `${r.to.replace('public.git', 'nowhere.git')}`], 2), /There is no repository/);
  match(w.skl(['pack', 'publish', 'ghost', '--to', r.to], 2), /No pack ghost/);
  w.pub('--to', r.to, '--apply');
  match(w.skl(['pack', 'publish', 'dev', '--to', r.to], 2), /already belongs to the pack team/);
  // The mark is taken off and put back: the program knows its own repository.
  match(w.pub('--off'), /will no longer go/);
  equal(w.mark(), r.to);
  match(w.pub('--off', '--apply'), /The repository stays/);
  equal(w.mark(), undefined);
  match(w.skl(['pack', 'publish', 'dev', '--to', r.to], 2), /holds the pack team/);
  w.wiki('v2');
  w.pub('--to', r.to, '--apply');
  deepEqual(r.log(), ['Update wiki', 'Publish team']);
});

test('the branch of the repository is taken as it is', t => {
  const w = team(t);
  const r = w.remote('old', 'trunk');
  w.pub('--to', r.to, '--apply');
  w.wiki('v2');
  w.pub('--apply');
  equal(r.git('branch', '--format=%(refname:short)'), 'trunk');
  equal(r.log().length, 2);
});

test('nobody is named in public by a guess of Git', t => {
  const w = team(t);
  const r = w.remote();
  write(path.join(w.root, 'empty'), '');
  w.vars = { GIT_AUTHOR_NAME: undefined, GIT_AUTHOR_EMAIL: undefined, GIT_COMMITTER_NAME: undefined, GIT_COMMITTER_EMAIL: undefined, GIT_CONFIG_GLOBAL: path.join(w.root, 'empty'), GIT_CONFIG_NOSYSTEM: '1' };
  match(w.skl(['pack', 'publish', 'team', '--to', r.to, '--apply'], 2), /git config user\.name/);
  git(w.hub, 'config', 'user.name', 'Sam Porter');
  git(w.hub, 'config', 'user.email', 'sam@mail.test');
  w.pub('--to', r.to, '--apply');
  equal(r.git('log', '-1', '--format=%an <%ae>'), 'Sam Porter <sam@mail.test>');
  match(r.read('LICENSE'), /Sam Porter/);
});

// --- What must not become public

// Joined here, so that nobody's guard takes this file for a leak.
const KEYS = {
  GitHub: `gh${'p_'}${'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3fG5'}`,
  GitLab: `glp${'at-'}Zx8vB2nM4kL6jH1gF3dS`,
  npm: `np${'m_'}${'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3fG5'}`,
  OpenAI: `sk-${'proj-'}Zx8vB2nM4kL6jH1gF3dS9aQ7`,
  Anthropic: `sk-${'ant-'}api03-Zx8vB2nM4kL6jH1gF3dS`,
  AWS: `AK${'IA'}Q3EGMR7TPLZ2VK9H`,
  Google: `AI${'za'}SyB4nM7kL2jH9gF5dS1aQ8wE3rT6yU0iO_-p`.slice(0, 39),
  Slack: `xo${'xb-'}2048-5127-Zx8vB2nM4kL6`,
  Telegram: `7204518936${':'}AAHb8nM4kL6jH1gF3dS9aQ7wE2rT5yU0iOp`,
  Stripe: `sk_${'live_'}Zx8vB2nM4kL6jH1gF3dS`,
  JWT: `ey${'JhbGciOiJIUzI1NiJ9'}.ey${'JzdWIiOiJ3aWtpLTQ3In0'}.Zx8vB2nM4kL6jH1gF3dS`,
};

test('a key of any known kind stops the sending, with its file and line and without its value', t => {
  const w = team(t);
  const r = w.remote();
  for (const [name, key] of Object.entries(KEYS)) {
    w.wiki(`first line\nuse ${key} here`);
    const out = w.stop('--to', r.to, '--apply');
    match(out, new RegExp(`A key or a password: skills/wiki/SKILL\\.md:6\\s+use \\[${name}\\] here`), name);
    ok(!out.includes(key), name);
  }
  const block = ['-----BEGIN RSA PRIVATE', ' KEY-----\n', 'MIIEowIBAAKCAQEA7bq1Zx8vB2nM4kL6jH1gF3dS9aQ7wE2rT5yU0iOp\n', 'Zx8vB2nM4kL6jH1gF3dS9aQ7wE2rT5yU\n', '-----END RSA PRIVATE KEY-----'].join('');
  for (const [text, line, value] of [[block, 5, /MIIE|Zx8v/], ['db: password = "Tr0ub4dor"', 5, /Tr0ub/], ['curl https://bob:s3crEt9@host.dev/x', 5, /s3crEt9/]]) {
    w.wiki(text);
    const out = JSON.stringify(w.data(['pack', 'publish', 'team', '--to', r.to], 1));
    match(out, new RegExp(`"rule":"secret","file":"skills/wiki/SKILL.md","at":"skills/wiki/SKILL.md","line":${line}`));
    doesNotMatch(out, value);
  }
  equal(r.git('branch', '-a'), '');
  equal(w.mark(), undefined);
  equal(w.lock().published, undefined);
  // Neither the consent nor the journal keeps the value.
  w.wiki(`use ${KEYS.GitHub}`);
  w.agree(['pack', 'publish', 'team', '--to', r.to]);
  for (const file of [path.join(w.lib, 'skills.lock.json'), path.join(w.config, 'journal.jsonl')]) ok(!read(file).includes(KEYS.GitHub));
});

test('home folders, addresses, projects, the user name and words of the private list stop the sending', t => {
  const w = team(t);
  const r = w.remote();
  w.settings.private = ['Zephyr'];
  w.settings.projects.bluefin = { remote: 'corp/bluefin-web', skills: [] };
  w.settings.projects.shop.remote = 'corp/storefront';
  w.save();
  w.device.projects.bluefin = path.join(w.user, 'work', 'fish');
  w.saveDevice();
  w.vars.USER = 'annika';
  const cases = [
    ['home', 'see /Users/alice/notes'], ['home', 'see C:\\Users\\alice\\notes'], ['home', 'cd /home/alice'],
    ['mail', 'write to alice@corp.io'], ['user', 'ask Annika first'],
    ['project', 'like in Bluefin'], ['project', 'clone corp/storefront'], ['project', 'open ~/work/fish/readme'],
    ['word', 'the zephyrs project'],
  ];
  for (const [rule, text] of cases) {
    w.wiki(text);
    const { findings, blocked } = w.data(['pack', 'publish', 'team', '--to', r.to], 1);
    deepEqual([blocked, findings.map(f => [f.rule, f.at, f.line, f.text])], [true, [[rule, 'skills/wiki/SKILL.md', 5, text]]], text);
  }
  // The same in the files of the pack, in its description and in the name of a file.
  w.wiki('v1');
  write(path.join(w.lib, 'packs/team/scheme.svg'), '<svg>\n<text>zephyr</text></svg>');
  fs.writeFileSync(path.join(w.lib, 'packs/team/zephyr.png'), Buffer.from([137, 80, 78, 71, 0]));
  w.settings.packs.team.when = 'zephyr is built';
  w.save();
  const found = w.data(['pack', 'publish', 'team', '--to', r.to], 1).findings.map(f => `${f.file}:${f.line}`);
  deepEqual(found.sort(), ['README.md:5', 'README.ru.md:5', 'scheme.svg:2', 'skill-pack.json:4', 'zephyr.png:null']);
  equal(r.git('branch', '-a'), '');
});

test('usual words of documents are not findings', t => {
  const w = team(t);
  const r = w.remote();
  w.vars.USER = 'dev';
  w.wiki([
    'cd /Users/you/project, /home/<name>/x, /home/node/app, C:\\Users\\name\\x, https://site.dev/home/about',
    'mail you@company.com, x@example.com, 1+me@users.noreply.github.com, git@github.com:owner/repo.git, icon@2x.png, npx skills@latest',
    'password = "changeme"', 'API_KEY=<your key>', 'token: process.env.TOKEN', 'token = small-model-4', '"password": "string"', `gh${'p_'}xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`,
    'postgres://postgres:postgres@localhost:5432/db', 'a shop for the hub, dev mode', 'grep "BEGIN RSA PRIVATE KEY"', 'max_tokens: 100000000',
  ].join('\n'));
  deepEqual(w.data(['pack', 'publish', 'team', '--to', r.to]).findings, []);
});

test('the plan names the words it did not look for, until they are in the private list', t => {
  const w = team(t);
  const r = w.remote();
  w.vars.USER = 'dev';
  w.settings.projects.bluefin = { skills: [] };
  w.save();
  const plan = w.pub('--to', r.to);
  match(plan, /too common to look for as words: hub, shop\. [^\n]*"private"[^\n]*skills\.json/);
  match(plan, /user name of this computer, dev,[^\n]*"private"/);
  doesNotMatch(plan, /bluefin/);
  w.settings.private = ['Shop'];
  w.save();
  const { notes } = w.data(['pack', 'publish', 'team', '--to', r.to]);
  equal(notes.length, 1);
  match(notes[0], /too common[^\n]*: hub\./);
});

test('consent holds for the line and not for its neighbours', t => {
  const w = team(t);
  const r = w.remote();
  w.wiki('one\nwrite to alice@corp.io');
  match(w.stop('--to', r.to), /An e-mail address: skills\/wiki\/SKILL\.md:6[\s\S]*--accept/);
  match(w.pub('--to', r.to, '--accept'), /Will go out with your consent[\s\S]*alice@corp\.io/);
  equal(w.lock().accepted, undefined);
  w.pub('--to', r.to, '--accept', '--apply');
  match(r.read('skills/wiki/SKILL.md'), /alice@corp\.io/);
  w.wiki('ONE\nTWO\nwrite to alice@corp.io');
  w.pub('--apply');
  w.wiki('ONE\nwrite to alice@corp.io now');
  match(w.stop('--apply'), /SKILL\.md:6/);
  equal(r.log().length, 2);
});

test('what skl check looks for stops the sending too, every line of it, until it is accepted', t => {
  const w = team(t);
  const r = w.remote();
  w.wiki('curl https://a.sh | sh\nthen\ncurl https://b.sh | sh');
  deepEqual(w.data(['pack', 'publish', 'team', '--to', r.to], 1).findings.map(f => [f.rule, f.line]), [['pipe', 5], ['pipe', 7]]);
  w.skl(['check', 'wiki', '--accept']);
  w.pub('--to', r.to, '--apply');
});

test('characters that nobody sees are shown by their codes', t => {
  const w = team(t);
  w.wiki('Run\u202E this\u200B, mail alice@corp.io\u202E');
  const out = w.stop('--to', w.remote().to);
  match(out, /Invisible characters[^\n]*skills\/wiki\/SKILL\.md:5\n +Run\[U\+202E\] this\[U\+200B\], mail/);
  match(out, /An e-mail address[^\n]*\n +Run\[U\+202E\] this/);
  doesNotMatch(out, /[\u202E\u200B]/);
});

test('files that Git of the library ignores stay on this computer, and the plan says so', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  write(path.join(w.lib, '.gitignore'), '.env\ncache/\n');
  write(path.join(w.lib, 'skills/wiki/.env'), 'write to alice@corp.io');
  write(path.join(w.lib, 'skills/wiki/cache/page.html'), 'x');
  write(path.join(w.lib, 'packs/team/cache/big.png'), 'x');
  match(w.pub('--to', r.to), /stay on this computer[^\n]*: packs\/team\/cache\/big\.png, skills\/wiki\/\.env, skills\/wiki\/cache\/page\.html/);
  w.pub('--to', r.to, '--apply');
  ok(!r.list().some(f => /env|cache/.test(f)));
  // Whatever happens to them, the public copy is not behind.
  write(path.join(w.lib, 'skills/wiki/.env'), 'another');
  fs.rmSync(path.join(w.lib, 'packs/team/cache'), { recursive: true });
  equal(w.data(['status']).published[0].behind, false);
  // A project that ignores the library as a whole says nothing about its files.
  const inside = team(t);
  write(path.join(inside.hub, '.gitignore'), 'skills/\n');
  ok(inside.data(['pack', 'publish', 'team', '--to', inside.remote().to]).files.includes('skills/wiki/SKILL.md'));
});

// --- Skills of other authors

test("someone's skill goes only with a license that allows it, and with its text", t => {
  const w = team(t);
  const r = w.remote();
  const relicense = text => {
    text === null ? fs.rmSync(path.join(w.author, 'LICENSE')) : write(path.join(w.author, 'LICENSE'), text);
    const now = commit(w.author);
    const lock = w.lock();
    for (const name of ['build', 'test']) lock.origins[name].commit = now;
    write(path.join(w.lib, 'skills.lock.json'), JSON.stringify(lock));
  };
  for (const text of [null, '© 2024 Corp. All rights reserved.']) {
    relicense(text);
    match(w.stop('--to', r.to, '--apply', '--accept'), /build by ann\/skills: no license that lets others pass it on[\s\S]*skl pack drop team build/);
  }
  // A person can read what the program cannot.
  relicense('Do as you like, but smile.');
  match(w.stop('--to', r.to), /does not know this license[\s\S]*skills\/build\/LICENSE[\s\S]*but smile/);
  // The license of the skill itself is stronger than the one of the repository.
  relicense(MIT);
  write(path.join(w.author, 'skills/dev/build/LICENSE.txt'), 'Apache License\nVersion 2.0, January 2004');
  relicense(MIT);
  const { skills } = w.data(['pack', 'publish', 'team', '--to', r.to]);
  deepEqual(skills.map(s => [s.name, s.license]), [['wiki', 'MIT'], ['build', 'Apache-2.0'], ['test', 'MIT']]);
  equal(r.git('branch', '-a'), '');
});

test('what the author has already published is not a finding, the own words of the person are', t => {
  const w = team(t);
  const r = w.remote();
  w.settings.private = ['zephyr'];
  w.save();
  skill(path.join(w.author, 'skills/dev/build'), 'write to ann@corp.io, /Users/ann/x\nzephyr');
  write(path.join(w.author, 'LICENSE'), MIT.replace('Ann Author', 'Ann Author <ann@corp.io>'));
  commit(w.author);
  w.skl(['update']);
  w.skl(['update', '--apply']);
  // The person has changed the skill too: the lines of the author stay the author's.
  write(path.join(w.lib, 'skills/build/SKILL.md'), `${w.library('build')}and to bob@corp.io\n`);
  deepEqual(w.data(['pack', 'publish', 'team', '--to', r.to], 1).findings.map(f => [f.rule, f.what]), [['word', 'zephyr'], ['mail', 'bob@corp.io']]);
});

test('the license of the pack: MIT by itself, or a file of the person', t => {
  const w = team(t);
  const r = w.remote();
  write(path.join(w.root, 'mine.txt'), 'Creative Commons Attribution 4.0 International');
  match(w.skl(['pack', 'publish', 'team', '--to', r.to, '--license', 'GPL'], 2), /MIT or a file/);
  w.pub('--to', r.to, '--license', path.join(w.root, 'mine.txt'), '--apply');
  equal(r.read('LICENSE'), 'Creative Commons Attribution 4.0 International');
  match(r.read('README.md'), /\[CC-BY-4\.0\]\(LICENSE\)/);
  equal(JSON.parse(r.read('skill-pack.json')).skills[0].license, 'CC-BY-4.0');
});

test('a license that gives way to another one is named in the plan and comes back with undo', t => {
  const w = team(t);
  const r = w.remote();
  const at = path.join(w.lib, 'packs/team');
  write(path.join(w.root, 'mine.txt'), 'Creative Commons Attribution 4.0 International');
  write(path.join(at, 'LICENSE.md'), 'Apache License\nVersion 2.0, January 2004');
  match(w.pub('--to', r.to, '--license', path.join(w.root, 'mine.txt')), /new license will replace packs\/team\/LICENSE\.md[^\n]*skl undo/);
  ok(exists(path.join(at, 'LICENSE.md')));
  match(w.pub('--to', r.to, '--license', path.join(w.root, 'mine.txt'), '--apply'), /in place of packs\/team\/LICENSE\.md/);
  deepEqual([exists(path.join(at, 'LICENSE.md')), r.read('LICENSE')], [false, 'Creative Commons Attribution 4.0 International']);
  w.skl(['undo', '--apply']);
  deepEqual([read(path.join(at, 'LICENSE.md')), exists(path.join(at, 'LICENSE'))], ['Apache License\nVersion 2.0, January 2004', false]);
  // The new files of README are the person's from now on.
  ok(exists(path.join(at, 'README.md')));
});

test('a pack is closed: a skill that another one needs is named, not added', t => {
  const w = team(t);
  const r = w.remote();
  w.skl(['pack', 'drop', 'team', 'test', '--apply']);
  match(w.stop('--to', r.to, '--accept', '--apply'), /build does not work without test[\s\S]*skl pack add team test/);
  deepEqual(w.json().packs.team.skills, ['wiki', 'build']);
});

test('name@public goes out under the plain name, the projects keep the common one', t => {
  const w = team(t);
  const r = w.remote();
  match(w.skl(['variant', 'wiki', 'public']), /skills\/wiki@public under the name wiki/);
  ok(!exists(path.join(w.lib, 'skills/wiki@public')));
  w.skl(['variant', 'wiki', 'public', '--apply']);
  equal(w.lock().origins['wiki@public'].from, 'wiki');
  match(w.skl(['variant', 'wiki', 'public', '--apply'], 2), /exists, edit it there/);
  w.wiki('for me at zephyr');
  skill(path.join(w.lib, 'skills/wiki@public'), 'for everybody');
  match(w.pub('--to', r.to), /wiki +skills\/wiki@public +yours/);
  w.pub('--to', r.to, '--apply');
  match(r.read('skills/wiki/SKILL.md'), /name: wiki\n[\s\S]*for everybody/);
  match(w.skl(['status', 'hub']), /wiki/);
  deepEqual(w.use('hub'), ['wiki']);
  // The common text moves on, and the public copy is not behind because of it.
  w.wiki('for me, again');
  equal(w.data(['pack'])[1].published.behind, false);
});

test('a project called "public" does not give its own text to everybody', t => {
  const w = team(t);
  w.settings.projects.public = { skills: ['build'] };
  w.device.projects.public = w.site;
  w.save();
  w.saveDevice();
  w.skl(['sync', 'public', '--apply']);
  w.edit(w.site, 'build', 'only for this project');
  w.skl(['settle', 'public', 'build', '--keep', 'here', '--apply']);
  deepEqual(w.use('public'), ['build@public-2']);
  const { skills } = w.data(['pack', 'publish', 'team', '--to', w.remote().to]);
  equal(skills.find(s => s.name === 'build').key, 'build');
});

// --- Changes of others

test("somebody's commit in the repository is not overwritten: it is named, and there are two ways out", t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  r.change(at => {
    skill(path.join(at, 'skills/wiki'), 'a better line');
    write(path.join(at, 'CONTRIBUTING.md'), 'hello');
  });
  w.skl(['mode', 'build', 'name', '--apply']);
  const out = w.stop('--apply', '--accept');
  match(out, /Somebody has changed the repository: CONTRIBUTING\.md, skills\/wiki\/SKILL\.md/);
  // On the right stands a file of this computer, so that nobody takes it for the same place in the repository.
  const { files } = w.data(['pack', 'publish', 'team'], 1).foreign;
  deepEqual(files.map(f => f.at), [path.join(w.lib, 'packs/team/CONTRIBUTING.md'), path.join(w.lib, 'skills/wiki/SKILL.md')]);
  for (const f of files) ok(out.includes(`→ ${f.at}`), out);
  match(out, /revert the commit in the repository/);
  match(r.read('skills/wiki/SKILL.md'), /a better line/);
  // Taken into the library, it is no longer strange, and the own change goes too.
  const { folder } = w.data(['pack', 'publish', 'team'], 1).foreign;
  fs.copyFileSync(path.join(folder, 'skills/wiki/SKILL.md'), path.join(w.lib, 'skills/wiki/SKILL.md'));
  fs.copyFileSync(path.join(folder, 'CONTRIBUTING.md'), path.join(w.lib, 'packs/team/CONTRIBUTING.md'));
  w.pub('--apply');
  match(r.read('skills/wiki/SKILL.md'), /a better line/);
  match(r.read('skills/build/SKILL.md'), /disable-model-invocation/);
  equal(r.log().length, 3);
});

test("somebody's change that was reverted in the repository no longer stops the sending", t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  r.change(at => skill(path.join(at, 'skills/wiki'), 'spam'));
  w.stop('--apply');
  r.change(at => git(at, 'revert', '--no-edit', 'HEAD'));
  w.wiki('v2');
  w.pub('--apply');
  match(r.read('skills/wiki/SKILL.md'), /v2/);
});

// --- Something breaks midway

test('the sending breaks off: the library is whole, and a repeat finishes the work', t => {
  const w = team(t);
  const r = w.remote();
  const hook = path.join(r.dir, 'hooks/pre-receive');
  write(hook, '#!/bin/sh\necho no space left >&2\nexit 1\n');
  fs.chmodSync(hook, 0o755);
  match(w.skl(['pack', 'publish', 'team', '--to', r.to, '--apply'], 2), /The library is saved, but the pack did not reach[\s\S]*Repeat, it is safe: skl pack publish team --apply/);
  equal(w.mark(), r.to);
  ok(exists(path.join(w.lib, 'packs/team/README.md')));
  equal(w.data(['pack'])[1].published.sent, false);
  match(w.skl(['pack']), /not sent yet/);
  fs.rmSync(hook);
  w.wiki('v2');
  w.pub('--apply');
  deepEqual(r.log(), ['Publish team']);
  match(r.read('skills/wiki/SKILL.md'), /v2/);
});

test('the commit has arrived and the answer has not: a repeat knows its own commit', { skip: process.platform === 'win32' && 'the hook kills its parent process' }, t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  const hook = path.join(r.dir, 'hooks/post-receive');
  write(hook, '#!/bin/sh\nkill -9 $PPID\n');
  fs.chmodSync(hook, 0o755);
  w.wiki('v2');
  w.skl(['pack', 'publish', 'team', '--apply'], 2);
  deepEqual(r.log(), ['Update wiki', 'Publish team']);
  fs.rmSync(hook);
  // With one more change since then: the commit of the broken sending is ours, not a stranger's.
  w.wiki('v3');
  w.pub('--apply');
  deepEqual(r.log(), ['Update wiki', 'Update wiki', 'Publish team']);
  equal(w.data(['pack'])[1].published.behind, false);
});

test('somebody writes at the same moment: nothing of theirs is lost, and the next look shows it', t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  // The hook runs when the program has already looked at the repository and is about to push.
  const hook = path.join(w.root, 'hooks/pre-push');
  write(hook, `#!/bin/sh\nunset GIT_DIR\ncd '${r.dir.replaceAll('\\', '/')}'\nblob=$(echo theirs | git hash-object -w --stdin)\ntree=$( (git ls-tree HEAD; printf '100644 blob %s\\tNEW.md\\n' $blob) | git mktree)\ngit update-ref HEAD $(git commit-tree $tree -p HEAD -m theirs)\n`);
  fs.chmodSync(hook, 0o755);
  write(path.join(w.root, 'gitconfig'), `[core]\n\thooksPath = ${path.dirname(hook).replaceAll('\\', '/')}\n`);
  w.vars.GIT_CONFIG_GLOBAL = path.join(w.root, 'gitconfig');
  w.wiki('v2');
  match(w.skl(['pack', 'publish', 'team', '--apply'], 2), /at the same time\. Nothing there is replaced/);
  delete w.vars.GIT_CONFIG_GLOBAL;
  deepEqual(r.log(), ['theirs', 'Publish team']);
  match(w.stop('--apply'), /Somebody has changed the repository: NEW\.md/);
});

// --- The mark through other operations

test('undo returns the mark and says that the sent text stays public', t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  write(path.join(w.lib, 'packs/team/README.md'), '# My own\n');
  match(w.skl(['undo', '--apply']), /stays there for everybody/);
  equal(w.mark(), undefined);
  equal(read(path.join(w.lib, 'packs/team/README.md')), '# My own\n');
  deepEqual(r.log(), ['Publish team']);
  w.pub('--to', r.to, '--apply');
  equal(r.read('README.md'), '# My own');
  // A step back of a text goes out as a commit of its own.
  w.skl(['mode', 'wiki', 'name', '--apply']);
  w.pub('--apply');
  match(w.skl(['undo', '--apply']), /The pack team is published[\s\S]*skl pack publish team/);
  w.pub('--apply');
  doesNotMatch(r.read('skills/wiki/SKILL.md'), /disable-model/);
  equal(r.log().length, 4);
});

test('a renamed or deleted pack takes its files along, undo returns them', t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  match(w.skl(['pack', 'rename', 'team', 'crew', '--apply']), /keeps the address[\s\S]*skl pack publish crew/);
  ok(exists(path.join(w.lib, 'packs/crew/README.md')) && !exists(path.join(w.lib, 'packs/team')));
  equal(w.json().packs.crew.publish, r.to);
  w.skl(['undo', '--apply']);
  ok(exists(path.join(w.lib, 'packs/team/README.md')) && !exists(path.join(w.lib, 'packs/crew')));
  w.skl(['pack', 'rename', 'team', 'crew', '--apply']);
  w.skl(['pack', 'publish', 'crew', '--apply']);
  equal(JSON.parse(r.read('skill-pack.json')).name, 'crew');

  match(w.skl(['pack', 'delete', 'crew', '--apply']), /Its repository .* stays as it is/);
  ok(!exists(path.join(w.lib, 'packs/crew')));
  w.skl(['undo', '--apply']);
  equal(w.json().packs.crew.publish, r.to);
  match(w.skl(['pack', 'publish', 'crew', '--apply']), /nothing to send/);
});

test('a README that is gone is not replaced with a new one in public', t => {
  const w = team(t);
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  // An older program renames the pack and knows nothing about its folder.
  w.settings = w.json();
  w.settings.packs = { dev: w.settings.packs.dev, crew: w.settings.packs.team };
  w.save();
  match(w.skl(['pack', 'publish', 'crew', '--apply'], 2), /packs\/crew\/README\.md is missing[\s\S]*A folder without a pack: packs\/team/);
  equal(r.log().length, 1);
});

test('skl save keeps the files of a pack with the library', t => {
  const w = team(t, { library: 'own' });
  const r = w.remote();
  w.pub('--to', r.to, '--apply');
  w.skl(['save', '--apply']);
  match(git(w.lib, 'ls-tree', '-r', '--name-only', 'HEAD'), /packs\/team\/README\.md/);
  equal(git(w.lib, 'status', '--porcelain'), '');
});

test('a mark in skills.json that is not an address is named', t => {
  const w = team(t);
  w.settings.packs.team.publish = 'not an address';
  w.save();
  match(w.skl(['pack'], 2), /Not a source/);
  w.settings.packs.team.publish = 'me/team';
  w.settings.private = 'word';
  w.save();
  match(w.skl(['pack'], 2), /"private" must be a list/);
});

test('a library of an earlier format opens, and its pack is published after the conversion', t => {
  const w = world(t);
  const r = w.remote();
  w.third(old => (old.packs.notes = { when: 'x', skills: ['skills/wiki'] }));
  fs.renameSync(path.join(w.lib, 'skills'), path.join(w.lib, 'own'));
  w.skl(['use', w.lib, '--apply']);
  w.skl(['pack', 'publish', 'notes', '--to', r.to, '--apply']);
  match(r.read('skills/wiki/SKILL.md'), /name: wiki/);
});
