// export: собирает библиотеку для другого человека – программу и один управляющий скилл, без личного.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config, HOME, LIB, USER } from '../config.mjs';
import { fail } from '../errors.mjs';
import { files, inside, temporaryDir } from '../files.mjs';
import { msg } from '../texts.mjs';

const AGENTS = ['codex', 'claude-code', 'opencode', 'dsh'];

// Копируем по списку: что лежит в библиотеке, но здесь не названо, остаётся на устройстве.
const PROGRAM = [
  'skills.mjs',
  'map.html',
  'README.md',
  'README.ru.md',
  'own/skill-library/SKILL.md',
  ...AGENTS.map(agent => `icons/${agent}.svg`),
];
const GUIDES = ['INSTALL.md', 'INSTALL.ru.md'];
// Лежат в share/, у получателя библиотеки этой папки уже нет.
const REPOSITORY = [
  'README.md',
  'README.ru.md',
  'LICENSE',
  'tests/portable.test.mjs',
  '.github/workflows/portable.yml',
];

export function exportLibrary(to) {
  const out = path.resolve(to ?? fail(msg.nameNewFolder()));
  const isEmpty = !fs.existsSync(out) || (fs.statSync(out).isDirectory() && !fs.readdirSync(out).length);
  if (!isEmpty) fail(msg.folderNotEmpty(out));
  if (inside(out, LIB)) fail(msg.exportOutside());

  const draft = path.join(temporaryDir('skills-export-'), 'out');
  build(draft);
  const leaks = findPrivate(draft);
  if (leaks.length) fail(`${msg.privateFound()}:\n  ${leaks.join('\n  ')}`);
  fs.cpSync(draft, out, { recursive: true });
  console.log(`\n${msg.exported()}: ${out}\n${msg.startForAgent()}: INSTALL.md`);
}

function build(draft) {
  const put = (from, to) => {
    fs.mkdirSync(path.dirname(path.join(draft, to)), { recursive: true });
    fs.copyFileSync(path.join(LIB, from), path.join(draft, to));
  };
  const source = files(path.join(LIB, 'src'))
    .filter(f => f.endsWith('.mjs'))
    .map(f => `src/${f}`);
  for (const f of [...PROGRAM, ...source]) put(f, `skills/${f}`);
  for (const f of GUIDES) put(f, f);
  for (const f of REPOSITORY) if (fs.existsSync(path.join(LIB, 'share', f))) put(`share/${f}`, f);

  const json = (name, data) =>
    fs.writeFileSync(path.join(draft, 'skills', name), JSON.stringify(data, null, 2) + '\n');
  json('skills.json', { agents: AGENTS, packs: {}, needs: {}, global: [], projects: { '.': [] } });
  json('captions.json', { projects: {}, topics: {} });
}

// Второй заслон: имена своих проектов и домашняя папка в общих файлах.
function findPrivate(draft) {
  const projects = Object.keys(config.projects ?? {}).map(id => path.basename(path.resolve(HOME, id)));
  const secrets = [
    USER,
    os.homedir(),
    ...projects.filter(name => name !== path.basename(HOME)),
    ...Object.keys(config.shown ?? {}),
    ...Object.keys(config.closed ?? {}),
  ];
  const mentions = (text, word) => {
    const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\w-])${literal}(?![\\w-])`, 'i').test(text);
  };
  const found = files(draft).flatMap(f => {
    const text = fs.readFileSync(path.join(draft, f), 'utf8');
    return secrets.filter(word => mentions(text, word)).map(word => `${f}: ${word}`);
  });
  return [...new Set(found)];
}
