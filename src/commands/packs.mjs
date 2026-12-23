// pack new, add, drop, rename, delete, edit
import * as act from '../actions.mjs';
import { titleOf } from '../apply.mjs';
import { config } from '../config.mjs';
import { fail } from '../errors.mjs';
import { L } from '../lang.mjs';
import { table } from '../print.mjs';
import { change } from './targets.mjs';

export function pack([action, name, ...rest], on) {
  if (!action || action === 'list') {
    const list = Object.entries(config.packs).map(([id, p]) => ({ id, ...p, places: act.packPlaces(id) }));
    return { data: list, say: () => table(list.map(p => [p.id, p.title ?? '', p.skills.length, p.places.map(titleOf).join(', ') || '–', p.when ?? '']), '') };
  }
  if (!name) fail(L(`Name a pack: skl pack ${action} <pack>`, `Назови пак: skl pack ${action} <пак>`));
  const what = L(`Pack ${config.packs[name]?.title ?? name}`, `Пак ${config.packs[name]?.title ?? name}`);
  const run = (detail, mutate) => change({ on, what, detail }, mutate);
  const list = L(rest.join(', '), rest.join(', '));
  switch (action) {
    case 'new':
      return run(L('created', 'создан'), () => act.newPack(name, { title: on.title, when: on.when, skills: rest }));
    case 'add':
      if (!rest.length) fail(L('Name the skills', 'Назови скиллы'));
      return run(`+ ${list}`, () => act.packAdd(name, rest));
    case 'drop':
      if (!rest.length) fail(L('Name the skills', 'Назови скиллы'));
      return run(`– ${list}`, () => act.packDrop(name, rest));
    case 'edit':
      return run(L('described', 'описание'), () => act.packEdit(name, on));
    case 'rename':
      if (!rest[0]) fail(L('Name the new pack name', 'Назови новое имя пака'));
      return run(`→ ${rest[0]}`, () => act.packRename(name, rest[0]));
    case 'delete': {
      const places = config.packs[name] ? act.packPlaces(name) : [];
      if (places.length && !on.remove && !on.unpack)
        fail(
          L(
            `The pack stands in: ${places.map(titleOf).join(', ')}. Add --remove to take its skills away or --unpack to leave them one by one`,
            `Пак стоит: ${places.map(titleOf).join(', ')}. Добавь --remove, чтобы убрать его скиллы, или --unpack, чтобы оставить их по одному`,
          ),
        );
      return run(L('deleted', 'удалён'), () => act.packDelete(name, on.unpack));
    }
    default:
      return fail(L(`No action ${action}: new, add, drop, edit, rename, delete`, `Нет действия ${action}: new, add, drop, edit, rename, delete`));
  }
}
