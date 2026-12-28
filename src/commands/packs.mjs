// pack new, add, drop, rename, delete, edit, flow, publish
import * as act from '../actions.mjs';
import { titleOf } from '../apply.mjs';
import { config } from '../config.mjs';
import { fail } from '../errors.mjs';
import { L } from '../lang.mjs';
import { table } from '../print.mjs';
import { cures, standing } from '../publish.mjs';
import { flow } from './flow.mjs';
import { publish, sayCures, sayFixes, stays } from './publish.mjs';
import { change } from './targets.mjs';

export function pack([action, name, ...rest], on) {
  if (!action || action === 'list') {
    const far = standing();
    const list = Object.entries(config.packs).map(([id, p]) => ({ id, ...p, places: act.packPlaces(id), published: far.find(f => f.pack === id) ?? null }));
    const repository = ({ published: p, from }) => (p ? `${p.to}${!p.sent ? L(', not sent yet', ', ещё не отправлен') : p.behind ? L(', behind', ', отстаёт') : ''}` : from ? L(`from ${from}`, `из ${from}`) : '');
    const shared = far.length || list.some(p => p.from);
    return { data: list, say: () => (table(list.map(p => [p.id, p.skills.length, p.places.map(titleOf).join(', ') || '–', ...(shared ? [repository(p) || '–'] : []), p.when ?? '']), ''), sayFixes(far), sayCures(cures())) };
  }
  if (!name) fail(L(`Name a pack: skl pack ${action} <pack>`, `Назови пак: skl pack ${action} <пак>`));
  const what = L(`Pack ${name}`, `Пак ${name}`);
  const run = (detail, mutate) => change({ on, what, detail }, mutate);
  const list = L(rest.join(', '), rest.join(', '));
  switch (action) {
    case 'new':
      return run(L('created', 'создан'), () => act.newPack(name, { when: on.when, skills: rest }, on.accept));
    case 'add':
      if (!rest.length) fail(L('Name the skills', 'Назови скиллы'));
      return run(`+ ${list}`, () => act.packAdd(name, rest, on.accept));
    case 'drop':
      if (!rest.length) fail(L('Name the skills', 'Назови скиллы'));
      return run(`– ${list}`, () => act.packDrop(name, rest));
    case 'edit':
      return run(L('described', 'описание'), () => act.packEdit(name, on));
    case 'rename':
      if (!rest[0]) fail(L('Name the new pack name', 'Назови новое имя пака'));
      return stays(name, rest[0], () => run(`→ ${rest[0]}`, () => act.packRename(name, rest[0])));
    case 'delete': {
      const places = config.packs[name] ? act.packPlaces(name) : [];
      if (places.length && !on.remove && !on.unpack)
        fail(
          L(
            `The pack stands in: ${places.map(titleOf).join(', ')}. Add --remove to take its skills away or --unpack to leave them one by one`,
            `Пак стоит: ${places.map(titleOf).join(', ')}. Добавь --remove, чтобы убрать его скиллы, или --unpack, чтобы оставить их по одному`,
          ),
        );
      return stays(name, null, () => run(L('deleted', 'удалён'), () => act.packDelete(name, on.unpack)));
    }
    case 'flow':
      return flow(name, on);
    case 'publish':
      return publish(name, on);
    default:
      return fail(L(`No action ${action}: new, add, drop, edit, rename, delete, flow, publish`, `Нет действия ${action}: new, add, drop, edit, rename, delete, flow, publish`));
  }
}
