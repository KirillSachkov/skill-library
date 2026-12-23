// Reads skills.json: which skills each target needs once packs, needs and minuses are expanded.
import path from 'node:path';
import { config, lock, rootOf, USER } from './config.mjs';
import { fail } from './errors.mjs';
import { real } from './files.mjs';
import { L } from './lang.mjs';
import { msg } from './texts.mjs';

export const isRef = item => /[/@]/.test(item);
export const isMinus = item => item.startsWith('-');

// --- One entry: skills/name for your own, source@name for someone's

// The folder with your own skills in the library. skills/repo@name is still a repository on GitHub.
export const OWN = 'skills';
export const ownRef = name => `${OWN}/${name}`;
export const isOwn = ref => /^skills\/[^/@]+$/.test(ref);

function checkSource(source) {
  const key = value =>
    value
      .toLowerCase()
      .replace(/^(https|ssh):\/\/(git@)?github\.com\//, '')
      .replace(/\/$/, '')
      .replace(/\.git$/, '');
  if (config?.retiredSources?.some(old => key(old) === key(source))) fail(msg.retiredSource(source));
}

export function parse(ref) {
  if (/^own\/[^/@]+$/.test(ref)) fail(L(`Your own skills live in skills/ now: ${ownRef(ref.slice(4))}`, `Свои скиллы теперь лежат в skills/: ${ownRef(ref.slice(4))}`));
  const at = ref.lastIndexOf('@');
  const own = isOwn(ref);
  const name = own ? ref.slice(OWN.length + 1) : ref.slice(at + 1);
  const source = own ? null : ref.slice(0, at);
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) fail(msg.notASkill(ref));
  if (!own && !/^([\w.-]+\/[\w.-]+|(https|ssh|file):\/\/\S+)$/.test(source)) fail(msg.notASource(ref));
  if (source) checkSource(source);
  return { ref, own, name, source };
}

const rowOf = name => config.projects[name]?.use ?? [];
export const rows = () => [config.global, ...Object.keys(config.projects).map(rowOf)];

// Everything skills.json says must make sense before anything is written.
export function validate() {
  const { projects, packs } = config;
  const bad = (en, ru) => fail(L(`skills.json: ${en}`, `skills.json: ${ru}`));
  for (const [name, project] of Object.entries(projects)) {
    if (!/^[\p{L}\p{N}][\p{L}\p{N}._ -]*$/u.test(name) || name === 'global')
      bad(`"${name}" cannot be a project name`, `«${name}» не подходит как имя проекта`);
    if (project.in && (!projects[project.in] || !project.folder || !isInner(project.folder)))
      bad(`${name}: "in" and "folder" must lead inside another project`, `${name}: in и folder должны вести внутрь другого проекта`);
    if (project.own !== undefined && (!Array.isArray(project.own) || !project.own.every(n => typeof n === 'string')))
      bad(`${name}: "own" must be a list of skill names`, `${name}: own должен быть списком имён скиллов`);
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
  }
  rows().forEach(expand);
  Object.keys(lock.sources).forEach(checkSource);
  const refs = [...Object.keys(lock.skills), ...Object.entries(config.needs ?? {}).flatMap(([k, v]) => [k, ...v])];
  refs.push(...Object.keys(config.only ?? {}));
  refs.forEach(parse);
  for (const [ref, list] of Object.entries(config.only ?? {}))
    if (!Array.isArray(list) || !list.length || !list.every(id => typeof id === 'string'))
      bad(`only: ${ref} needs a list of agents`, `only: у ${ref} должен быть список агентов`);
  // A minus names a skill or its reference; a retired source must not remain even there.
  for (const item of rows().flat()) if (isMinus(item) && item.includes('@')) parse(item.slice(1));
}
const isInner = folder => !path.isAbsolute(folder) && !folder.split(/[\\/]/).includes('..');

// --- A target's row: packs, skills and minuses

// Expands packs and adds the skills that the chosen ones cannot work without.
// "-name" or "-reference" removes a skill: the project has its own variant or two packs compete for a name.
//   skills – what to install, rivals – different skills with one name,
//   needed – removed by a minus but needed by another skill, idle – minuses that removed nothing.
export function expand(items) {
  const skills = new Map();
  const needed = new Map();
  const minuses = new Map(items.filter(isMinus).map(item => [item.slice(1), { used: false }]));

  const add = (ref, pack, by) => {
    const skill = parse(ref);
    const minus = minuses.get(ref) ?? minuses.get(skill.name);
    if (minus) {
      minus.used = true;
      if (by) needed.set(skill.name, parse(by).name);
      return;
    }
    if (skills.has(ref)) {
      if (pack) skills.get(ref).packs.add(pack);
      return;
    }
    skills.set(ref, { ...skill, packs: new Set(pack ? [pack] : []), by: by ?? null });
    for (const need of config.needs?.[ref] ?? []) add(need, pack, ref);
  };

  for (const item of items.filter(i => !isMinus(i))) {
    if (isRef(item)) add(item, null);
    else for (const ref of (config.packs[item] ?? fail(msg.noPack(item))).skills) add(ref, item);
  }

  // The pack that names the skill directly goes first, before one that brings it as a need.
  const direct = (pack, ref) => config.packs[pack].skills.includes(ref);
  for (const s of skills.values()) {
    s.packs = new Set([...s.packs].sort((a, b) => direct(b, s.ref) - direct(a, s.ref)));
  }

  const rivals = separateRivals(skills);
  const idle = [...minuses].filter(([, minus]) => !minus.used).map(([key]) => key);
  return { skills, rivals, needed, idle };
}

// Two different skills with one name are not installed: the person decides.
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

// A skill from above is not repeated below, and another one with its name would be a second for the agent.
function withoutAbove(want, rivals, above) {
  for (const s of above.values()) {
    want.delete(s.ref);
    const other = [...want.values()].find(w => w.name === s.name);
    if (!other) continue;
    rivals.set(s.name, [{ ...s, packs: new Set([GLOBAL]) }, other]);
    want.delete(other.ref);
  }
}
