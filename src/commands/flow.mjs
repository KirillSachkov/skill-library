// pack flow: how the skills of a pack work together, in words or as a picture.
import fs from 'node:fs';
import path from 'node:path';
import { config, short } from '../config.mjs';
import { fail } from '../errors.mjs';
import { flowFile, flowOf, problemText } from '../flow.mjs';
import { drawFlow, flowWords, routesOf } from '../flow-picture.mjs';
import { L, lang } from '../lang.mjs';
import { unshown } from '../pack-files.mjs';
import { msg } from '../texts.mjs';

export function flow(name, on) {
  if (!config.packs[name]) fail(msg.noPack(name));
  const found = flowOf(name);
  const { problems, routes } = found;
  const file = short(flowFile(name));
  if (on.route && !problems.length && !routes.some(r => r.id === on.route)) fail(L(`No route ${on.route}. There are: ${routes.map(r => r.id).join(', ') || 'none'}`, `Нет маршрута ${on.route}. Есть: ${routes.map(r => r.id).join(', ') || 'ни одного'}`));
  const unseen = found.order && !problems.length ? unshown(name) : null;
  const saved = on.svg && !problems.length ? save(path.resolve(on.svg), drawFlow(found, { lang: lang(), theme: on.dark ? 'dark' : 'light', route: on.route ?? null })) : null;
  return {
    code: problems.length ? 1 : 0,
    data: { pack: name, file, ...found, ...(saved && { svg: saved }) },
    say() {
      if (problems.length) {
        console.log(L(`The order of the pack ${name} is not drawn until this is corrected in ${file}:`, `Порядок пака ${name} не нарисовать, пока это не исправлено в ${file}:`));
        for (const p of problems) console.log(`  ${problemText(p)}`);
        return;
      }
      if (saved) return console.log(short(saved));
      (found.order ? sayOrder : sayLinks)(name, found, file, on.route);
      if (unseen) console.log(`\n${unseen}`);
    },
  };
}

// The file is named by the person, so it is written at once; it takes the place of an earlier scheme only.
function save(at, svg) {
  if (fs.existsSync(at) && (!fs.statSync(at).isFile() || !/^<svg [^>]*data-skl="flow"/.test(fs.readFileSync(at, 'utf8')))) fail(L(`${short(at)} exists and is not a scheme drawn by this program. Name another file`, `${short(at)} уже есть, и это не схема этой программы. Назови другой файл`));
  if (!fs.existsSync(path.dirname(at))) fail(L(`No folder ${short(path.dirname(at))}`, `Нет папки ${short(path.dirname(at))}`));
  fs.writeFileSync(at, svg);
  return at;
}

function sayOrder(name, found, file, route) {
  const { steps, routes, loose } = found;
  const w = flowWords(lang());
  console.log(L(`Pack ${name}: the order of work`, `Пак ${name}: порядок работы`));
  for (const r of routes) console.log(`  ${r.name[lang()]} (${r.id})${r.about ? ` – ${r.about[lang()]}` : ''}`);
  steps.forEach((s, i) => {
    if (route && s.routes && !s.routes.includes(route)) return;
    console.log(`\n${i + 1}. ${s.name[lang()]} – ${w.who[s.who].toLowerCase()}`);
    if (s.if) console.log(`   ${w.if} ${s.if[lang()]}`);
    if (s.skills.length) console.log(`   ${s.skills.join(', ')}`);
    for (const kind of ['next', 'back']) if (s[kind]) console.log(`   ${w[kind](s[kind].to + 1)}: ${s[kind].when[lang()]}`);
    if (s.routes) console.log(`   ${routesOf(found, s, lang())}`);
  });
  if (loose.length) console.log(`\n${w.loose}: ${loose.join(', ')}`);
  console.log(`\n${file}`);
}

function sayLinks(name, { links, alone }, file) {
  const w = flowWords(lang());
  console.log(`${L(`Pack ${name}`, `Пак ${name}`)}: ${links.length ? `${w.links}. ${w.about}` : `${w.none}`}\n`);
  for (const [from, to] of links) console.log(`  ${from} → ${to.join(', ')}`);
  if (alone.length) console.log(`  ${w.alone}: ${alone.join(', ')}`);
  console.log(L(`\nThe order of work is not described. Say to your agent “draw a scheme of the pack ${name}”: it writes ${file}`, `\nПорядок работы не описан. Скажи агенту «нарисуй схему пака ${name}»: он напишет ${file}`));
}
