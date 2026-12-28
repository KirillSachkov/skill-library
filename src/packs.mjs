// Reads skills.json: which skills each target needs once packs, needs and minuses are expanded.
import path from 'node:path';
import { config, lock, rootOf, USER } from './config.mjs';
import { fail } from './errors.mjs';
import { real } from './files.mjs';
import { L } from './lang.mjs';
import { refusePassword } from './safe.mjs';
import { msg } from './texts.mjs';

// An entry of a row: "pack:code", a skill of the library, or either of them with a minus.
export const PACK = 'pack:';
export const isPack = item => item.startsWith(PACK);
export const isMinus = item => item.startsWith('-');
export const packItem = name => PACK + name;

// --- A skill of the library: name, or name@label for a version of its own

export function parse(key) {
  const [, name, label] = key.match(/^([a-z0-9][a-z0-9._-]*)(?:@([\p{L}\p{N}][\p{L}\p{N}._-]*))?$/iu) ?? fail(msg.notASkill(key));
  return { ref: key, name, label: label ?? null };
}
export const nameIn = key => parse(key).name;

// --- A skill in its author's repository: owner/repo@name

export const isAddress = text => /[/:]/.test(text) && text.includes('@') && !isPack(text);
// By the person: a password is refused. An address that is written down already, by hand or before that rule, goes on working:
// everything that prints hides the password, and "skl status" says how to take it out (cures() of src/publish.mjs).
export function address(text) {
  refusePassword(text);
  return recordedAddress(text);
}
export function recordedAddress(text) {
  const at = text.lastIndexOf('@');
  const [source, name] = [text.slice(0, at), text.slice(at + 1)];
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name) || !/^([\w.-]+\/[\w.-]+|(https|ssh|file):\/\/\S+)$/.test(source)) fail(msg.notASource(text));
  checkSource(source);
  return { source, name };
}
function checkSource(source) {
  const key = value =>
    value
      .toLowerCase()
      .replace(/^(https|ssh):\/\/(git@)?github\.com\//, '')
      .replace(/\/$/, '')
      .replace(/\.git$/, '');
  if (config?.retiredSources?.some(old => key(old) === key(source))) fail(msg.retiredSource(source));
}

const rowOf = name => config.projects[name]?.skills ?? [];
export const rows = () => [config.global, ...Object.keys(config.projects).map(rowOf)];

export const EDITS = ['ask', 'take', 'leave'];

// Everything skills.json says must make sense before anything is written.
export function validate() {
  const { projects, packs } = config;
  const bad = (en, ru) => fail(L(`skills.json: ${en}`, `skills.json: ${ru}`));
  for (const [name, project] of Object.entries(projects)) {
    if (!/^[\p{L}\p{N}][\p{L}\p{N}._ -]*$/u.test(name) || name === 'global')
      bad(`"${name}" cannot be a project name`, `«${name}» не подходит как имя проекта`);
    if (project.in && (!projects[project.in] || !project.folder || !isInner(project.folder)))
      bad(`${name}: "in" and "folder" must lead inside another project`, `${name}: in и folder должны вести внутрь другого проекта`);
    if (!Array.isArray(project.skills ?? []) || !(project.skills ?? []).every(i => typeof i === 'string'))
      bad(`${name}: "skills" must be a list`, `${name}: skills должен быть списком`);
    if (project.edits !== undefined && !EDITS.includes(project.edits))
      bad(`${name}: "edits" is one of ${EDITS.join(', ')}`, `${name}: edits – одно из ${EDITS.join(', ')}`);
    const parts = project.includes;
    if (project.flat !== undefined && (typeof project.flat !== 'string' || project.in || parts))
      bad(`${name}: "flat" must be the path to a folder with skills`, `${name}: flat должен быть путём к папке со скиллами`);
    if (parts === undefined) continue;
    const wrong =
      !Array.isArray(parts) ||
      new Set(parts).size !== parts.length ||
      parts.some(id => id === name || !projects[id] || projects[id].flat || projects[id].includes);
    if (wrong) bad(`${name}: wrong "includes"`, `${name}: неверный состав includes`);
  }
  for (const [name, pack] of Object.entries(packs)) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name))
      bad(`"${name}" cannot be a pack name: use a–z, 0–9 and hyphens`, `«${name}» не подходит как имя пака: нужны a–z, 0–9 и дефисы`);
    if (!Array.isArray(pack.skills)) bad(`pack ${name} has no "skills" list`, `у пака ${name} нет списка skills`);
    pack.skills.forEach(parse);
    if (pack.from !== undefined) typeof pack.from === 'string' ? recordedAddress(`${pack.from}@x`) : bad(`pack ${name}: "from" is the address of its author's repository`, `пак ${name}: from – адрес репозитория его автора`);
    if (pack.publish !== undefined) typeof pack.publish === 'string' ? recordedAddress(`${pack.publish}@x`) : bad(`pack ${name}: "publish" is the address of its repository`, `пак ${name}: publish – адрес его репозитория`);
  }
  if (config.private !== undefined && !(Array.isArray(config.private) && config.private.every(w => typeof w === 'string')))
    bad('"private" must be a list of words', 'private должен быть списком слов');
  rows().forEach(expand);
  Object.keys(lock.sources).forEach(checkSource);
  for (const { from } of Object.values(lock.origins)) from.includes('/') ? recordedAddress(from) : parse(from);
  [...Object.entries(config.needs ?? {}).flatMap(([k, v]) => [k, ...v]), ...Object.keys(config.only ?? {})].forEach(parse);
  for (const [ref, list] of Object.entries(config.only ?? {}))
    if (!Array.isArray(list) || !list.length || !list.every(id => typeof id === 'string'))
      bad(`only: ${ref} needs a list of agents`, `only: у ${ref} должен быть список агентов`);
}
const isInner = folder => !path.isAbsolute(folder) && !folder.split(/[\\/]/).includes('..');

// --- A target's row: packs, skills and minuses

// Expands packs and adds the skills that the chosen ones cannot work without.
// A skill named in the row itself takes the place of its namesake from a pack: that is how a project gets its own version.
//   skills – what to install, rivals – different versions of one skill, nobody chose between them,
//   needed – removed by a minus but needed by another skill, idle – minuses that removed nothing.
export function expand(items) {
  const skills = new Map();
  const needed = new Map();
  const minuses = new Map(items.filter(isMinus).map(item => [item.slice(1), { used: false }]));
  const direct = items.filter(i => !isMinus(i) && !isPack(i));
  const chosen = new Map(direct.map(key => [nameIn(key), key]));

  const add = (key, pack, by) => {
    const skill = parse(key);
    const minus = minuses.get(key) ?? minuses.get(skill.name);
    if (minus) {
      minus.used = true;
      if (by) needed.set(skill.name, nameIn(by));
      return;
    }
    if ((pack || by) && chosen.has(skill.name) && chosen.get(skill.name) !== key) return;
    if (skills.has(key)) {
      if (pack) skills.get(key).packs.add(pack);
      return;
    }
    skills.set(key, { ...skill, packs: new Set(pack ? [pack] : []), by: by ?? null });
    for (const need of config.needs?.[key] ?? []) add(need, pack, key);
  };

  for (const key of direct) add(key, null);
  for (const item of items.filter(isPack)) {
    const name = item.slice(PACK.length);
    for (const key of (config.packs[name] ?? fail(msg.noPack(name))).skills) add(key, name);
  }

  // The pack that names the skill directly goes first, before one that brings it as a need.
  const names = (pack, key) => config.packs[pack].skills.includes(key);
  for (const s of skills.values()) s.packs = new Set([...s.packs].sort((a, b) => names(b, s.ref) - names(a, s.ref)));

  const rivals = separateRivals(skills);
  const idle = [...minuses].filter(([, minus]) => !minus.used).map(([key]) => key);
  return { skills, rivals, needed, idle };
}

// Two versions of one skill cannot stand in one folder: the person decides.
function separateRivals(skills) {
  const rivals = new Map();
  for (const name of new Set([...skills.values()].map(s => s.name))) {
    const same = [...skills.values()].filter(s => s.name === name);
    if (same.length < 2) continue;
    rivals.set(name, same);
    same.forEach(s => skills.delete(s.ref));
  }
  return rivals;
}

// --- Targets: the global folder and the projects

// Finds a target by its name or the path to its folder.
export function targetId(only) {
  if (only === 'global' || Object.hasOwn(config.projects, only)) return only;
  if (!path.isAbsolute(only) && !/[\\/]|^\.\.?$/.test(only)) return undefined;
  const root = real(path.resolve(only)) ?? path.resolve(only);
  return Object.keys(config.projects).find(name => {
    const dir = rootOf(name);
    return dir && (real(dir) ?? dir) === root;
  });
}

export const GLOBAL = Symbol('global');
const globalTarget = () => ({ id: 'global', root: USER, items: config.global });

export function targets(only) {
  const all = [
    globalTarget(),
    ...Object.entries(config.projects).map(([id, project]) => ({
      id,
      root: rootOf(id),
      items: rowOf(id),
      includes: project.includes,
      parent: project.in,
      flat: Boolean(project.flat),
      copies: project.copies === true,
      store: project.store !== false,
      edits: project.edits ?? 'ask',
    })),
  ];
  const id = only && targetId(only);
  const chosen = only ? all.filter(t => t.id === id) : all;
  if (!chosen.length) fail(msg.noTarget(only, all.map(t => t.id).join(', ')));

  return chosen.map(t => {
    const { skills: want, ...rest } = expand(t.items);
    // An agent that lives elsewhere does not see the global folder of this computer.
    const above = t.id === 'global' || t.flat ? new Map() : levelsAbove(t);
    withoutAbove(want, rest.rivals, above);
    return { ...t, want, above, ...rest };
  });
}

// Which places get a skill, packs included.
export const where = key => targets().filter(t => t.want.has(key)).map(t => t.id);

// What an agent already sees in this folder from the levels above it, by name.
function levelsAbove(target) {
  const found = new Map();
  const take = level => {
    for (const s of expand(level.items).skills.values()) if (!found.has(s.name)) found.set(s.name, { ...s, level });
  };
  take(globalTarget());
  for (let id = target.parent, left = 9; id && left; id = config.projects[id].in, left--)
    take({ id, root: rootOf(id), items: rowOf(id) });
  return found;
}

// A skill from above is not repeated below. Another version with its name would not work: agents take the global one or show both.
function withoutAbove(want, rivals, above) {
  for (const s of above.values()) {
    want.delete(s.ref);
    const other = [...want.values()].find(w => w.name === s.name);
    if (!other) continue;
    rivals.set(s.name, [{ ...s, packs: new Set([GLOBAL]) }, other]);
    want.delete(other.ref);
  }
}
