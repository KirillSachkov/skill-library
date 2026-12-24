// A skill in lists: its card, its row and what can be done with it.
import type { ReactNode } from 'react';
import { day, L, loads, projects } from './i18n';
import { authorOf, isGlobal, newsOf, places, projectsOf, versionsOf } from './model';
import { Pick, Rename, usePlacing } from './dialogs';
import { useStore } from './store';
import type { Loads, Skill } from './types';
import { Check, Confirm, Dot, Key, Menu, type MenuItem } from './ui';

export function useSkillMenu() {
  const { s, act, open, go, path } = useStore();
  const { place, toPack } = usePlacing();
  const variant = useVariant();
  return (x: Skill): MenuItem[] => {
    const at = places(s, x.id);
    const here = path[0] === 'skill';
    return [
      here ? { icon: 'edit', text: L('Open the folder', 'Открыть папку'), run: () => act('open', { skill: x.id }) } : { icon: 'skill', text: L('Open', 'Открыть'), run: () => go('skill', x.id) },
      { icon: 'plus', text: L('Install', 'Поставить'), run: () => place([x.id]) },
      { icon: 'pack', text: L('Add to a pack', 'Добавить в пак'), run: () => toPack([x.id]) },
      { icon: 'folder', text: L('A version for a project', 'Своя версия для проекта'), run: () => variant(x) },
      { icon: 'name', text: x.byName ? L('Let the agent start it', 'Разрешить агенту запускать') : L('Forbid the agent to start it', 'Запретить агенту запускать'), run: () => act('mode', { ids: [x.id], byName: !x.byName }, L('Written', 'Записано')) },
      { icon: 'edit', text: L('Rename', 'Переименовать'), run: () => open(<Rename id={x.id} name={x.name} />) },
      null,
      ...(at.length ? [{ icon: 'x' as const, text: L('Take away everywhere', 'Убрать отовсюду'), run: () => act('dropAll', { id: x.id }, L(`${x.id} – taken away everywhere`, `${x.id} – убран отовсюду`)) }] : []),
      {
        icon: 'trash', danger: true, text: L('Delete', 'Удалить'),
        run: () => open(
          <Confirm title={L(`Delete ${x.id}?`, `Удалить ${x.id}?`)} ok={L('Delete', 'Удалить')} danger onOk={async () => (await act('remove', { id: x.id }, L(`${x.id} – in the trash`, `${x.id} – в корзине`))) && here && go('skills')}>
            {at.length > 0 && <p>{L('It will leave: ', 'Уйдёт из: ')}{at.map(t => t.title).join(', ')}.</p>}
            {x.neededBy.length > 0 && <p>{L('Needed by: ', 'Без него не работают: ')}{x.neededBy.join(', ')}.</p>}
            <p>{L(`It can be restored from the trash for ${s.trashDays} days.`, `Из корзины его можно вернуть ${s.trashDays} дней.`)}</p>
          </Confirm>,
        ),
      },
    ];
  };
}

// One project gets its own text of a skill, the others keep the common one.
export function useVariant() {
  const { s, act, open, go } = useStore();
  return (x: Skill) => {
    if (isGlobal(s, x.id))
      return open(
        <Confirm title={L(`${x.name} is global`, `${x.name} стоит глобально`)} ok={L('Clear', 'Понятно')} onOk={() => {}}>
          <p>{L('A global skill is one for everybody: agents take it even when a project has its own.', 'Глобальный скилл один для всех: агенты берут его, даже если у проекта есть свой.')}</p>
          <p>{L('For a version of one project switch it off globally and on in the projects that need it.', 'Чтобы у проекта была своя версия, выключи глобальный и включи скилл в тех проектах, где он нужен.')}</p>
        </Confirm>,
      );
    const mine = new Set(versionsOf(s, x).concat(x).filter(y => y.label).map(y => y.id));
    const options = projectsOf(s).filter(t => !t.want.some(w => mine.has(w.ref))).map(t => ({ id: t.id, title: t.title, about: t.want.some(w => w.ref === x.id) ? L('has the common one now', 'сейчас стоит общий') : (t.path ?? '') }));
    return open(<Pick one title={L(`A version of ${x.name} for a project`, `Своя версия ${x.name} для проекта`)} ok={L('Create', 'Создать')} options={options}
      onOk={async ([to]) => {
        const answer = await act<{ id: string }>('variant', { id: x.id, target: to }, L('Created: edit its text, the common skill stays as it is', 'Создана: правь её текст, общий скилл не изменится'));
        if (answer) go('skill', answer.id);
      }} />);
  };
}

export function Where({ x }: { x: Skill }) {
  const { s } = useStore();
  const at = places(s, x.id);
  if (isGlobal(s, x.id)) return <span>{L('global', 'глобально')}</span>;
  if (!at.length) return <span className="dim">{L('nowhere', 'нигде')}</span>;
  if (at.length === 1) return <span className="clip">{at[0].title}</span>;
  return <span className="clip" title={at.map(t => t.title).join(', ')}>{projects(at.length)}</span>;
}

// The version taken from an author and the way back to the former one.
export function SourceSide({ source, full }: { source: string; full?: boolean }) {
  const { s, go, act } = useStore();
  const x = s.sources.find(y => y.id === source);
  if (!x) return null;
  if (s.updates.some(u => u.id === source && u.skills.length)) return <button className="tag wait" onClick={() => go('skills', 'updates')}>{L('new version', 'есть новая')}</button>;
  return <><span className={`mono ${full ? '' : 'dim wide-only'}`}>{x.commit}</span>{x.before && <Menu label={L('Version', 'Версия')} items={[{ icon: 'back', text: L(`Back to ${x.before}`, `Вернуть ${x.before}`), run: () => act('updates', { source, back: true }).then(ok => ok && go('skills', 'updates')) }]} />}</>;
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
      {onSelect ? <span className="pick"><Dot skill={x} /><Check on={Boolean(selected)} label={L(`Choose ${x.id}`, `Выбрать ${x.id}`)} onChange={onSelect} /></span> : <Dot skill={x} />}
      <button className="grow cover" onClick={() => go('skill', x.id)}><b><Key id={x.id} /></b><span className="dim clip">{x.caption}</span></button>
      {x.byName && <span className="tag wide-only">{L('you start it', 'запускаешь ты')}</span>}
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
        <span className="pick"><Dot skill={x} /><Check on={selected} label={L(`Choose ${x.id}`, `Выбрать ${x.id}`)} onChange={onSelect} /></span>
        <button className="cover" onClick={() => go('skill', x.id)}><Key id={x.id} /></button>
        <Menu label={L(`Actions: ${x.id}`, `Действия: ${x.id}`)} items={menu(x)} />
      </header>
      <p>{x.caption || L('No description', 'Без описания')}</p>
      <footer><i>{L('Author', 'Автор')}</i><span className="clip">{authorOf(x)}</span><i>{L('Installed', 'Стоит')}</i><div><Where x={x} />{x.byName && <span className="tag">{L('you start it', 'запускаешь ты')}</span>}{newsOf(s, x.id) && <span className="tag wait">{L('news', 'есть новое')}</span>}{x.findings.length > 0 && <span className="tag wait">{L('look', 'проверить')}</span>}</div></footer>
    </article>
  );
}
