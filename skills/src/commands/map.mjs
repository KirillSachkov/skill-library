// map: собирает страницу с картой скиллов и открывает её в браузере.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { title } from '../clients.mjs';
import { config, HOME, LIB, readJson } from '../config.mjs';
import { names, skillAt, real } from '../files.mjs';
import { DAYS, lastOpened } from '../last-opened.mjs';
import { details } from '../skill-file.mjs';
import { msg } from '../texts.mjs';
import { look } from './agents.mjs';
import { report } from './status.mjs';

export async function map(file, { fast }) {
  const data = await collect(fast);
  const out = path.resolve(file ?? path.join(os.tmpdir(), 'skills-map.html'));
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  const page = fs.readFileSync(path.join(LIB, 'map.html'), 'utf8');
  fs.writeFileSync(
    out,
    page.replace('/*DATA*/null', () => json),
  );
  console.log(`${msg.map()}: ${out}`);

  const bare = withoutCaption(data);
  if (bare.length) console.log(`${msg.noCaption()}: ${bare.join(', ')}`);
  if (!file) openPage(out);
}

async function collect(fast) {
  const data = report();
  for (const t of data.targets) {
    t.skills = t.skills.filter(s => s.path && skillAt(s.path)).map(s => ({ ...s, ...details(s.path), editPath: s.ref?.startsWith('own/') ? path.join(LIB, s.ref) : real(s.path) }));
  }
  return {
    ...data,
    agents: data.agents.map(id => ({ id, title: title(id) })),
    shown: shownFolders(),
    icons: icons(),
    captions: readJson(path.join(LIB, 'captions.json'), { projects: {}, topics: {} }),
    // Доступ показываем по ответам самих агентов, с --fast – по папкам.
    live: fast ? null : (await look()).rows,
    closed: config.closed ?? {},
    opened: lastOpened(),
    days: DAYS,
  };
}

// Папки, которые читает другой агент: показываем, но не меняем.
function shownFolders() {
  const skillsIn = dir =>
    names(dir)
      .map(name => path.join(dir, name))
      .filter(skillAt)
      .map(p => ({ name: path.basename(p), path: p, ...details(p) }));
  return Object.entries(config.shown ?? {}).map(([label, dirs]) => ({
    label,
    skills: dirs.flatMap(dir => skillsIn(path.resolve(HOME, dir))),
  }));
}

function icons() {
  const dir = path.join(LIB, 'icons');
  if (!fs.existsSync(dir)) return {};
  const found = fs.readdirSync(dir).filter(f => f.endsWith('.svg'));
  return Object.fromEntries(found.map(f => [f.slice(0, -4), fs.readFileSync(path.join(dir, f), 'utf8')]));
}

function withoutCaption({ captions, targets, shown }) {
  const known = new Set(Object.values(captions.topics).flatMap(Object.keys));
  const all = new Set([...targets, ...shown].flatMap(t => t.skills.map(s => s.name)));
  return [...all].filter(name => !known.has(name));
}

function openPage(file) {
  const command = { darwin: 'open', win32: 'explorer' }[process.platform] ?? 'xdg-open';
  spawn(command, [file], { stdio: 'ignore', detached: true })
    .on('error', () => console.log(msg.openYourself()))
    .unref();
}
