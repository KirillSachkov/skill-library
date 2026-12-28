// How the skills of a pack make up the order of work. The person or an agent writes it in packs/<pack>/flow.json of the library:
//   { "format": 1,
//     "routes": [{ "id", "name", "about"? }],
//     "steps": [{ "id", "name", "who": "agent"|"subagent"|"person", "skills"?: [names], "if"?, "routes"?: [ids],
//                 "next"?: { "to": id of a later step, "when" }, "back"?: { "to": id of an earlier one, "when" } }] }
// Every text is { "en", "ru" }. Steps go one after another; a step without "routes" belongs to all of them.
// The picture is made from it by src/flow-picture.mjs, the same for every place.
import fs from 'node:fs';
import path from 'node:path';
import { config, LIB } from './config.mjs';
import { L } from './lang.mjs';
import { visible } from './safe.mjs';
import { draft, nameOf, packDir, PACKS, stagePack } from './store.mjs';

export const FLOW = 'flow.json';
export const WHO = ['agent', 'subagent', 'person'];
const FORMAT = 1;
const LIMITS = { file: 1 << 18, steps: 40, routes: 6, id: 40, name: 60, text: 140 };
const FIELDS = { flow: ['format', 'routes', 'steps'], route: ['id', 'name', 'about'], step: ['id', 'name', 'who', 'skills', 'if', 'routes', 'next', 'back'], jump: ['to', 'when'], text: ['en', 'ru'] };

export const flowFile = pack => path.join(LIB, PACKS, pack, FLOW);
const textIn = pack => {
  const at = packDir(pack) && path.join(packDir(pack), FLOW);
  return at && fs.existsSync(at) ? fs.readFileSync(at, 'utf8').replace(/^\uFEFF/, '') : null;
};

// { order: whether the pack has a description, steps, routes, problems, loose, links }
// problems – what is wrong, each with its line, and the skill when the pack does not have it; with any of them there are no steps to draw.
// loose – skills of the pack that no step names. links – who calls whom, from "needs": all there is to show without a description.
export function flowOf(pack) {
  const { skills } = config.packs[pack];
  const names = [...new Set(skills.map(nameOf))];
  const links = names.map(name => [name, [...new Set(skills.filter(k => nameOf(k) === name).flatMap(k => config.needs?.[k] ?? []).map(nameOf))]]).filter(([, to]) => to.length);
  const text = textIn(pack);
  if (text === null) return { order: false, steps: [], routes: [], problems: [], loose: [], links, skills: names };
  const { steps, routes, problems } = read(text, new Set(names));
  const used = new Set(steps.flatMap(s => s?.skills ?? []));
  return { order: true, steps: problems.length ? [] : steps, routes: problems.length ? [] : routes, problems, loose: names.filter(n => !used.has(n)), links, skills: names };
}

// "flow.json:12, step 3 “Review”: …"
export const problemText = ({ line, step, text }) => `${FLOW}:${line}${step ? `, ${step}` : ''}: ${text}`;

function read(text, names) {
  const problems = [];
  const none = { steps: [], routes: [], problems };
  if (text.length > LIMITS.file) return problems.push({ line: 1, step: null, text: L('too big for a description', 'слишком большой для описания') }), none;
  let flow;
  try {
    flow = JSON.parse(text);
  } catch (e) {
    const at = Number(e.message.match(/position (\d+)/)?.[1] ?? text.trimEnd().length);
    problems.push({ line: lineOf(text, at), step: null, text: L(`not JSON: ${visible(e.message)}`, `это не JSON: ${visible(e.message)}`) });
    return none;
  }
  const at = places(text);
  const lines = where => lineOf(text, (at.get(where) ?? at.get(where.replace(/\.[^.]*$/, '')) ?? { start: 0 }).start);
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  // Everything about one step is said with its number and name.
  let step = null;
  const bad = (where, said, more) => problems.push({ line: lines(where), step, text: said, ...more });
  const known = (value, kind, where) => {
    if (!record(value)) return bad(where, L('an object in braces is expected here', 'здесь нужен объект в фигурных скобках')), false;
    for (const key of Object.keys(value)) if (!FIELDS[kind].includes(key)) bad(`${where ? `${where}.` : ''}${key}`, L(`unknown field "${visible(key)}". Known: ${FIELDS[kind].join(', ')}`, `незнакомое поле "${visible(key)}". Есть: ${FIELDS[kind].join(', ')}`));
    return true;
  };
  const words = (value, where, limit = LIMITS.text) => {
    if (!known(value, 'text', where)) return null;
    const said = {};
    for (const lang of FIELDS.text) {
      said[lang] = typeof value[lang] === 'string' ? value[lang].replace(/[\p{C}\s]+/gu, ' ').trim() : '';
      if (!said[lang]) bad(where, L(`no text in "${lang}"`, `нет текста "${lang}"`));
      if (said[lang].length > limit) bad(`${where}.${lang}`, L(`longer than ${limit} characters, it will not fit the picture`, `длиннее ${limit} знаков, на рисунок не поместится`));
    }
    return said;
  };
  const idOf = (value, where, taken) => {
    if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(value) || value.length > LIMITS.id) bad(where, L('"id" is a short name of Latin letters, digits and hyphens', '"id" – короткое имя из латинских букв, цифр и дефисов'));
    else if (taken.has(value)) bad(where, L(`"id" ${value} is taken already`, `"id" ${value} уже занят`));
    else taken.add(value);
    return value;
  };
  const list = (value, where, limit) => {
    if (!Array.isArray(value)) return bad(where, L('a list in square brackets is expected here', 'здесь нужен список в квадратных скобках')), [];
    if (value.length > limit) bad(where, L(`more than ${limit}, the picture will not be readable`, `больше ${limit}, рисунок будет не прочесть`));
    return value;
  };

  if (!known(flow, 'flow', '')) return none;
  if (flow.format > FORMAT) return bad('format', L('written for a newer version of the program. Update it: skl upgrade --apply', 'записано для более новой программы. Обнови свою: skl upgrade --apply')), none;
  if (flow.format !== FORMAT) bad('format', L(`"format": ${FORMAT} is missing`, `нет "format": ${FORMAT}`));
  const routeIds = new Set();
  const routes = (flow.routes === undefined ? [] : list(flow.routes, 'routes', LIMITS.routes)).map((r, i) => {
    const where = `routes.${i}`;
    if (!known(r, 'route', where)) return null;
    return { id: idOf(r.id, `${where}.id`, routeIds), name: words(r.name, `${where}.name`, LIMITS.name), about: r.about === undefined ? null : words(r.about, `${where}.about`) };
  });
  const raw = list(flow.steps, 'steps', LIMITS.steps);
  if (Array.isArray(flow.steps) && !raw.length) bad('steps', L('no steps', 'нет шагов'));
  const ids = raw.map(s => s?.id);
  const goes = (s, route) => !Array.isArray(s?.routes) || s.routes.includes(route);
  const taken = new Set();
  const steps = raw.map((s, i) => {
    const where = `steps.${i}`;
    const called = s?.name?.[L('en', 'ru')];
    step = `${L('step', 'шаг')} ${i + 1}${typeof called === 'string' ? L(` “${visible(called)}”`, ` «${visible(called)}»`) : ''}`;
    if (!known(s, 'step', where)) return null;
    const jump = (value, field, fits, wrong) => {
      if (value === undefined) return null;
      const here = `${where}.${field}`;
      if (!known(value, 'jump', here)) return null;
      const to = ids.indexOf(value.to);
      if (value.to === undefined || to < 0) bad(`${here}.to`, L(`there is no step with "id" ${visible(value.to)}`, `нет шага с "id" ${visible(value.to)}`));
      else if (!fits(to)) bad(`${here}.to`, wrong);
      else {
        // On such a route the arrow would lead past it.
        const past = [...routeIds].filter(id => goes(s, id) && !goes(raw[to], id));
        if (past.length) bad(`${here}.to`, L(`step ${to + 1} is not on the route ${past.join(', ')}, and this step is`, `шаг ${to + 1} не на маршруте ${past.join(', ')}, а этот шаг на нём`));
      }
      return { to, when: words(value.when, `${here}.when`) };
    };
    if (!WHO.includes(s.who)) bad(`${where}.who`, L(`"who" says who does it: ${WHO.join(', ')}`, `"who" говорит, кто делает: ${WHO.join(', ')}`));
    const skills = [...new Set(s.skills === undefined ? [] : list(s.skills, `${where}.skills`, Infinity))];
    for (const name of skills) if (!names.has(name)) bad(`${where}.skills`, L(`the pack has no skill ${visible(name)}`, `в паке нет скилла ${visible(name)}`), { skill: String(name) });
    const on = s.routes === undefined ? null : list(s.routes, `${where}.routes`, Infinity);
    for (const id of on ?? []) if (!routeIds.has(id)) bad(`${where}.routes`, L(`there is no route with "id" ${visible(id)}`, `нет маршрута с "id" ${visible(id)}`));
    if (on && !on.length) bad(`${where}.routes`, L('no route goes through this step. For all routes leave the field out', 'через шаг не идёт ни один маршрут. Для всех маршрутов убери это поле'));
    return {
      id: idOf(s.id, `${where}.id`, taken),
      name: words(s.name, `${where}.name`, LIMITS.name),
      who: s.who,
      skills,
      if: s.if === undefined ? null : words(s.if, `${where}.if`),
      routes: on && on.length < routeIds.size ? on : null,
      next: jump(s.next, 'next', to => to > i, L('"next" leads to a later step. The way back is "back"', '"next" ведёт к одному из следующих шагов. Возврат – это "back"')),
      back: jump(s.back, 'back', to => to < i, L('"back" leads to an earlier step. The way forward is "next"', '"back" ведёт к одному из прежних шагов. Переход вперёд – это "next"')),
    };
  });
  return { steps, routes, problems };
}

const lineOf = (text, at) => text.slice(0, at).split('\n').length;

// Where each value of a JSON text stands: "steps.2.skills" → { start, end }. The text has been parsed already, so it is right.
function places(text) {
  const at = new Map();
  let i = 0;
  const space = () => {
    while (i < text.length && /\s/.test(text[i])) i += 1;
  };
  const string = () => {
    const from = i++;
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    return JSON.parse(text.slice(from, (i += 1)));
  };
  const value = where => {
    space();
    const start = i;
    if (text[i] === '"') string();
    else if (text[i] === '{' || text[i] === '[') {
      const named = text[i] === '{';
      i += 1;
      for (let n = 0; ; n += 1) {
        space();
        if (text[i] === ',') (i += 1), space();
        if (text[i] === '}' || text[i] === ']') break;
        const key = named ? string() : n;
        if (named) space(), (i += 1);
        value(where ? `${where}.${key}` : String(key));
      }
      i += 1;
    } else while (i < text.length && !/[\s,}\]]/.test(text[i])) i += 1;
    at.set(where, { start, end: i });
  };
  value('');
  return at;
}

// The list of the pack has changed: what the order says about its skills follows. called: old name → new one, for a rename.
// Only the lists of skills are written anew, the rest of the text stays as the person has it. Returns whether anything has changed.
export function follow(pack, before, called = new Map()) {
  const text = textIn(pack);
  const now = new Set((config.packs[pack]?.skills ?? []).map(nameOf));
  const gone = new Set(before.map(nameOf).filter(name => !now.has(name)));
  if (text === null || !gone.size) return false;
  let steps;
  try {
    ({ steps } = JSON.parse(text));
  } catch {
    return false;
  }
  if (!Array.isArray(steps)) return false;
  const at = places(text);
  let next = text;
  for (const [i, step] of [...steps.entries()].reverse()) {
    const skills = step?.skills;
    if (!Array.isArray(skills) || !skills.some(s => gone.has(s))) continue;
    const { start, end } = at.get(`steps.${i}.skills`);
    const left = [...new Set(skills.flatMap(s => (!gone.has(s) ? [s] : called.has(s) ? [called.get(s)] : [])))];
    next = `${next.slice(0, start)}[${left.map(s => JSON.stringify(s)).join(', ')}]${next.slice(end)}`;
  }
  if (next === text) return false;
  const dir = draft(pack, packDir(pack));
  fs.writeFileSync(path.join(dir, FLOW), next);
  stagePack(pack, dir);
  return true;
}
