// A skill in lists: its card, its row and what can be done with it.
import type { ReactNode } from 'react';
import { day, L, loads, projects } from './i18n';
import { isGlobal, isLibrary, originOf, places, stands, target } from './model';
import { Pick, Rename, usePlacing } from './dialogs';
import { useStore } from './store';
import type { Loads, Skill } from './types';
import { Check, Confirm, Dot, Menu, type MenuItem } from './ui';

export function useSkillMenu() {
  const { s, act, open, go, path } = useStore();
  const { place, toPack } = usePlacing();
  return (x: Skill): MenuItem[] => {
    const at = places(s, x.id);
    const here = path[0] === 'skill';
    if (!isLibrary(x)) {
      const home = target(s, x.project!);
      const first: MenuItem = here ? { icon: 'edit', text: L('Open the folder', 'Открыть папку'), run: () => act('open', { skill: x.id }) } : { icon: 'skill', text: L('Open', 'Открыть'), run: () => go('skill', x.id) };
      if (!home) return [first, { icon: 'folder', text: L('Its project', 'Проект скилла'), run: () => go('projects', x.project!) }];
      return [
        first,
        ...(x.found ? [{ icon: 'ok' as const, text: L('Leave it here', 'Оставить здесь'), run: () => act('keep', { target: x.project, names: [x.name] }, L(`${x.name} – stays`, `${x.name} – остаётся`)) }] : []),
        { icon: 'up', text: L('Move to the library', 'Перенести в библиотеку'), run: () => adopt(x) },
        { icon: 'folder', text: L('Move to another project', 'Перенести в другой проект'), run: () => moveAway(x) },
        { icon: 'name', text: x.byName ? L('Let the agent choose it', 'Пусть агент выбирает сам') : L('By name only', 'Только по имени'), run: () => act('mode', { ids: [x.id], byName: !x.byName }, L('Written', 'Записано')) },
        { icon: 'edit', text: L('Rename', 'Переименовать'), run: () => open(<Rename id={x.id} name={x.name} />) },
        null,
        {
          icon: 'trash', danger: true, text: L('Delete', 'Удалить'),
          run: () => open(
            <Confirm title={L(`Delete ${x.name}?`, `Удалить ${x.name}?`)} ok={L('Delete', 'Удалить')} danger onOk={async () => (await act('remove', { id: x.id }, L(`${x.name} – in the trash`, `${x.name} – в корзине`))) && here && go('skills')}>
              <p>{L(`It will leave “${home.title}”. It can be restored from the trash for ${s.trashDays} days.`, `Уйдёт из «${home.title}». Из корзины его можно вернуть ${s.trashDays} дней.`)}</p>
            </Confirm>,
          ),
        },
      ];
    }
    return [
      here ? { icon: 'edit', text: L('Open the folder', 'Открыть папку'), run: () => act('open', { skill: x.id }) } : { icon: 'skill', text: L('Open', 'Открыть'), run: () => go('skill', x.id) },
      { icon: 'plus', text: L('Install', 'Поставить'), run: () => place([x.id]) },
      { icon: 'pack', text: L('Add to a pack', 'Добавить в пак'), run: () => toPack([x.id]) },
      { icon: 'name', text: x.byName ? L('Let the agent choose it', 'Пусть агент выбирает сам') : L('By name only', 'Только по имени'), run: () => act('mode', { ids: [x.id], byName: !x.byName }, L('Written', 'Записано')) },
      ...(x.source === 'own' ? [{ icon: 'edit' as const, text: L('Rename', 'Переименовать'), run: () => open(<Rename id={x.name} name={x.name} />) }] : []),
      null,
      ...(at.length ? [{ icon: 'x' as const, text: L('Take away everywhere', 'Убрать отовсюду'), run: () => act('dropAll', { id: x.id }, L(`${x.name} – taken away everywhere`, `${x.name} – убран отовсюду`)) }] : []),
      {
        icon: 'trash', danger: true, text: L('Delete', 'Удалить'),
        run: () => open(
          <Confirm title={L(`Delete ${x.name}?`, `Удалить ${x.name}?`)} ok={L('Delete', 'Удалить')} danger onOk={async () => (await act('remove', { id: x.id }, L(`${x.name} – in the trash`, `${x.name} – в корзине`))) && here && go('skills')}>
            {at.length > 0 && <p>{L('It will leave: ', 'Уйдёт из: ')}{at.map(t => t.title).join(', ')}.</p>}
            {x.neededBy?.length ? <p>{L('Needed by: ', 'Без него не работают: ')}{x.neededBy.join(', ')}.</p> : null}
            <p>{L(`It can be restored from the trash for ${s.trashDays} days.`, `Из корзины его можно вернуть ${s.trashDays} дней.`)}</p>
          </Confirm>,
        ),
      },
    ];
  };

  function moveAway(x: Skill) {
    const options = s.targets.filter(t => t.id !== 'global' && t.id !== x.project && t.exists).map(t => ({ id: t.id, title: t.title, about: t.path ?? '' }));
    open(<Pick one title={L(`Where will ${x.name} live?`, `Где будет жить ${x.name}?`)} ok={L('Move', 'Перенести')} options={options}
      onOk={async ([to]) => {
        const answer = await act<{ id: string }>('move', { id: x.id, to }, L(`${x.name} – moved, commit both projects`, `${x.name} – перенесён, закоммить оба проекта`));
        if (answer && path[0] === 'skill') go('skill', answer.id);
      }} />);
  }
  async function adopt(x: Skill) {
    const answer = await act<{ id: string; outward?: unknown[] }>('adopt', { target: x.project, name: x.name }, r => (r.outward?.length ? L(`${x.name} – in the library, but it refers to files outside its folder`, `${x.name} – в библиотеке, но ссылается на файлы вне своей папки`) : L(`${x.name} – in the library`, `${x.name} – в библиотеке`)));
    if (answer) go('skill', answer.id);
  }
}

export function Where({ x }: { x: Skill }) {
  const { s } = useStore();
  const at = stands(s, x);
  if (x.absent && !at.length) return <span className="dim">{L('not downloaded', 'не скачан')}</span>;
  if (isGlobal(s, x.id)) return <span>{L('global', 'глобально')}</span>;
  if (!at.length) return <span className="dim">{L('nowhere', 'нигде')}</span>;
  if (at.length === 1) return <span className="clip">{at[0].id === x.home ? L('only there', 'только там') : at[0].title}</span>;
  return <span className="clip" title={at.map(t => t.title).join(', ')}>{projects(at.length)}</span>;
}

// The version taken from an author, the way back to the former one, or a sign that there is a newer.
export function SourceSide({ source, full }: { source: string; full?: boolean }) {
  const { s, go, act } = useStore();
  const x = s.sources.find(y => y.id === source);
  if (!x) return null;
  return x.update?.skills.length
    ? <button className="tag wait" onClick={() => go('skills', 'updates')}>{L('new version', 'есть новая')}</button>
    : <><span className={`mono ${full ? '' : 'dim wide-only'}`}>{x.commit}</span>{x.before && <Menu label={L('Version', 'Версия')} items={[{ icon: 'back', text: L(`Back to ${x.before}`, `Вернуть ${x.before}`), run: () => act('updates', { source, back: true }).then(ok => ok && go('skills', 'updates')) }]} />}</>;
}

// How often a skill was loaded; full adds who called it and when.
export function UsageText({ u, full }: { u: Loads; full?: boolean }) {
  if (u.state !== 'used') return <>{u.state === 'unused' ? L('not used', 'не использовался') : L('no data', 'нет данных')}</>;
  const who = [u.byAgent && L(`the agent ${u.byAgent}`, `агент ${u.byAgent}`), u.byPerson && L(`you ${u.byPerson}`, `ты ${u.byPerson}`)].filter(Boolean).join(', ');
  return <>{loads(u.count)}{full ? `: ${who}. ${L('Last', 'Последняя')} – ${day(u.last!)}` : <span className="wide-only"> · {who}</span>}</>;
}

export function SkillRow({ x, side, selected, onSelect }: { x: Skill; side?: ReactNode; selected?: boolean; onSelect?: () => void }) {
  const { go } = useStore();
  return (
    <div className={`row hover ${selected ? 'on' : ''}`}>
      {onSelect ? <span className="pick"><Dot skill={x} /><Check on={Boolean(selected)} label={L(`Choose ${x.name}`, `Выбрать ${x.name}`)} onChange={onSelect} /></span> : <Dot skill={x} />}
      <button className="grow cover" onClick={() => go('skill', x.id)}><b className="mono clip">{x.name}</b><span className="dim clip">{x.caption}</span></button>
      {x.byName && <span className="tag wide-only">{L('by name', 'по имени')}</span>}
      {side}
    </div>
  );
}

export function SkillCard({ x, selected, onSelect }: { x: Skill; selected: boolean; onSelect: () => void }) {
  const { s, go } = useStore();
  const menu = useSkillMenu();
  return (
    <article className={`card ${selected ? 'on' : ''}`}>
      <header>
        <span className="pick"><Dot skill={x} /><Check on={selected} label={L(`Choose ${x.name}`, `Выбрать ${x.name}`)} onChange={onSelect} /></span>
        <button className="cover" onClick={() => go('skill', x.id)}>{x.name}</button>
        <Menu label={L(`Actions: ${x.name}`, `Действия: ${x.name}`)} items={menu(x)} />
      </header>
      <p>{x.caption || L('No description', 'Без описания')}</p>
      <footer><i>{L('Original', 'Оригинал')}</i><span className="clip">{originOf(s, x)}</span><i>{L('Installed', 'Стоит')}</i><div><Where x={x} />{x.byName && <span className="tag">{L('by name', 'по имени')}</span>}{x.findings.length > 0 && <span className="tag wait">{L('look', 'проверить')}</span>}</div></footer>
    </article>
  );
}
