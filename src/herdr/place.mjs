// The Skills tab in Herdr, the desktop app for agents: it is a mod of Herdr that comes with this program (herdr/skill-library)
// and stands in the right panel of herdr-kit. The mod is copied to Herdr, the tab is written in the layout, its keys in keys.json.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as cfg from '../config.mjs';
import { PACKAGE } from '../device.mjs';
import { files, onPath, stat, writeJson, writeWhole } from '../files.mjs';
import { lang } from '../lang.mjs';

export const MOD = 'skill-library';
const FROM = path.join(PACKAGE, 'herdr', MOD);
const app = () => process.env.HERDR_APP_HOME || path.join(cfg.USER, '.config', 'herdr-app');
const MOD_AT = () => path.join(app(), 'mods', MOD);
// Herdr draws only what lies in its own folder. Not beside the mod: it is loaded anew after each change in there.
const PICTURES = 'cache/skill-library';
const LAYOUT = () => path.join(app(), 'layouts', 'kit.json');
const KEYS = () => path.join(app(), 'keys.json');
const json = file => (fs.existsSync(file) ? cfg.readJson(file) : null);

// A key a person uses for something else stays theirs. Inside the tab its own keys go before the general ones, as everywhere in Herdr.
const keysHere = () => {
  const mac = process.platform === 'darwin';
  return {
    'layout:kit': { [mac ? 'cmd-shift-s' : 'ctrl-shift-s']: `kit.tab-${MOD}` },
    [`mod:${MOD}`]: Object.fromEntries((mac ? ['cmd-w'] : ['ctrl-w', 'ctrl-shift-w']).map(k => [k, `${MOD}.close`])),
  };
};
const TAB = {
  id: MOD,
  type: 'block',
  content: { mod: MOD, props: { tab: { title: { en: 'Skills', ru: 'Скиллы' }, icon: `mods/${MOD}/skill.svg`, width: 420 } } },
};
const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).map(c => find(c, id)).find(Boolean));

// fnm gives each terminal a folder of its own, a link to the chosen Node.js that goes away with the terminal.
const lasting = file => {
  const own = file.match(/^.*[\\/]fnm_multishells[\\/][^\\/]+/)?.[0];
  return own ? path.join(path.resolve(path.dirname(own), fs.readlinkSync(own)), file.slice(own.length)) : file;
};
// Where the mod finds the program. The path from PATH outlives an update of Node.js, the one of this process may not.
const where = () => `// Written by skl.\nexport default ${JSON.stringify({ node: lasting(onPath('node') ?? process.execPath), ask: path.join(PACKAGE, 'src', 'herdr', 'ask.mjs'), lang: cfg.languageHere() ?? lang() }, null, 2)};\n`;
// Herdr puts its own types beside a mod, for whoever edits it.
const modFiles = dir => files(dir).filter(f => !f.endsWith('.d.ts') && f !== 'jsconfig.json');
const shipped = () => new Map(modFiles(FROM).map(f => [f, f === 'place.js' ? Buffer.from(where()) : fs.readFileSync(path.join(FROM, f))]));

// "none": there is no herdr-kit on this computer; "off"; "old": the tab is of another version of the program; "on".
export function herdr() {
  const layout = json(LAYOUT());
  if (!find(layout, 'panel-body')) return 'none';
  if (!find(layout, MOD) || !fs.existsSync(MOD_AT())) return 'off';
  const now = shipped();
  const have = modFiles(MOD_AT());
  const same = have.length === now.size && have.every(f => now.get(f)?.equals(fs.readFileSync(path.join(MOD_AT(), f))));
  return same ? 'on' : 'old';
}

export function put() {
  // Herdr loads a mod anew after each change, so only what differs is written; the tab comes last, when there is something in it.
  const now = shipped();
  for (const [f, body] of now) {
    const at = path.join(MOD_AT(), f);
    if (!fs.existsSync(at) || !body.equals(fs.readFileSync(at))) writeWhole(at, body);
  }
  for (const f of modFiles(MOD_AT())) if (!now.has(f)) fs.rmSync(path.join(MOD_AT(), f));
  const layout = json(LAYOUT());
  // The keys come with the tab once: who has taken one away does not get it back with an update.
  if (find(layout, MOD)) return;
  find(layout, 'panel-body').children.push(TAB);
  writeJson(LAYOUT(), layout);
  const keys = json(KEYS()) ?? {};
  const before = JSON.stringify(keys);
  for (const [section, list] of Object.entries(keysHere()))
    for (const [key, action] of Object.entries(list)) if (!(key in (keys[section] ?? {})) && (section !== 'layout:kit' || !(key in (keys.global ?? {})))) (keys[section] ??= {})[key] = action;
  if (JSON.stringify(keys) !== before) writeJson(KEYS(), keys);
}

const DAYS = 14;
// svgs: the texts. Returns for each its path from the folder of Herdr; the name is made of the text, so a new picture is never taken for the old one.
export function pictures(svgs) {
  const dir = path.join(app(), PICTURES);
  const made = svgs.map(svg => `${createHash('sha1').update(svg).digest('hex').slice(0, 16)}.svg`);
  const known = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const now = new Date();
  // One that is asked for again is young again: the window may still show it.
  made.forEach((name, i) => (known.includes(name) ? fs.utimesSync(path.join(dir, name), now, now) : writeWhole(path.join(dir, name), svgs[i])));
  for (const name of known) if (!made.includes(name) && Date.now() - (stat(path.join(dir, name))?.mtimeMs ?? 0) > DAYS * 864e5) fs.rmSync(path.join(dir, name), { force: true });
  return made.map(name => `${PICTURES}/${name}`);
}

export function take() {
  const layout = json(LAYOUT());
  const panel = find(layout, 'panel-body');
  if (panel?.children?.some(n => n.id === MOD)) {
    panel.children = panel.children.filter(n => n.id !== MOD);
    if (panel.active === MOD) delete panel.active;
    writeJson(LAYOUT(), layout);
  }
  const keys = json(KEYS());
  if (keys) {
    const before = JSON.stringify(keys);
    for (const [section, list] of Object.entries(keysHere())) {
      for (const [key, action] of Object.entries(list)) if (keys[section]?.[key] === action) delete keys[section][key];
      if (section !== 'layout:kit' && keys[section] && !Object.keys(keys[section]).length) delete keys[section];
    }
    if (JSON.stringify(keys) !== before) writeJson(KEYS(), keys);
  }
  fs.rmSync(MOD_AT(), { recursive: true, force: true });
  fs.rmSync(path.join(app(), PICTURES), { recursive: true, force: true });
}
// After an update of the program the tab gets the version that goes with it.
export const refresh = () => herdr() === 'old' && (put(), true);
