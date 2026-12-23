import type { ReactNode } from 'react';
import { AddProject, Pick } from '../dialogs';
import { L, num, skills as skillsText } from '../i18n';
import { agentTitle, globalOf, isLibrary, isOver, pendingAt, problems, target } from '../model';
import { SkillRow, useSkillMenu } from '../skill-parts';
import { useStore } from '../store';
import type { Row, Target } from '../types';
import { Btn, Confirm, Empty, Icon, Link, Mark, Menu, Meter, Page, Section, Status, Switch } from '../ui';
import { Decide } from './sync';

export function Projects() {
  const { s, path, go, open } = useStore();
  const one = target(s, path[1]);
  if (one) return <ProjectPage t={one} />;
  const packs = (t: Target) => t.use.map(id => s.packs.find(p => p.id === id)?.title).filter(Boolean).join(', ');
  const row = (t: Target) => (
    <button className="row hover" key={t.id} onClick={() => go('projects', t.id)}>
      <Mark icon={t.id === 'global' ? 'globe' : 'folder'} />
      <span className="grow"><b className="clip">{t.title}</b><span className="mono dim clip">{t.path ?? L('no folder on this computer', 'нет папки на этом компьютере')}</span></span>
      <span className="dim clip packs-of wide-only">{packs(t)}</span>
      <span className="number">{t.count}</span>
      <Status target={t} />
      <Icon n="next" />
    </button>
  );
  const mine = s.targets.filter(t => t.manage && !t.shown);
  const others = s.targets.filter(t => !t.manage || t.shown);
  return (
    <Page title={L('Projects', 'Проекты')} actions={<Btn kind="primary" icon="plus" onClick={() => open(<AddProject />)}>{L('Add', 'Добавить')}</Btn>}>
      <div className="box">{mine.map(row)}</div>
      {mine.length < 2 && !others.length && <Empty icon="folder" action={<Btn onClick={() => open(<AddProject />)}>{L('Add a project', 'Добавить проект')}</Btn>}>{L('No projects yet', 'Проектов пока нет')}</Empty>}
      {others.length > 0 && <Section title={L('View only', 'Только показ')}><div className="box">{others.map(row)}</div></Section>}
    </Page>
  );
}

function ProjectPage({ t }: { t: Target }) {
  const { s, go, act, open } = useStore();
  const menu = useSkillMenu();
  const all = globalOf(s);
  const isAll = t.id === 'global';
  const edit = t.manage && !t.shown;
  const stuck = problems(s).filter(p => p.target.id === t.id);
  const waiting = pendingAt(t);
  const rows = (test: (r: Row) => boolean) => t.rows.filter(r => r.id && test(r));
  const used = new Set<string>();
  const groups: [string, Row[], boolean][] = [];
  const add = (title: string, list: Row[], can = false) => {
    const fresh = list.filter(r => !used.has(r.name));
    fresh.forEach(r => used.add(r.name));
    if (fresh.length) groups.push([title, fresh, can]);
  };
  add(L('Live in the project', 'Живут в проекте'), rows(r => r.id!.startsWith(`${t.id}:`) && r.todo !== 'remove'));
  for (const p of s.packs) add(L(`Pack “${p.title}”`, `Пак «${p.title}»`), rows(r => r.todo !== 'remove' && r.packs.includes(p.title) || t.want.some(w => w.ref === r.id && w.packs[0] === p.id)), true);
  add(L('One by one', 'Отдельно'), rows(r => t.want.some(w => w.ref === r.id)), true);
  add(L('Will leave', 'Уйдут'), rows(r => r.todo === 'remove'));
  add(L('Already in all projects', 'Уже во всех проектах'), rows(r => !isAll && all.want.some(w => w.ref === r.id)));
  add(L('Other', 'Остальные'), rows(() => true));
  const toggle = (item: string, name: string, on: boolean) => act('toggle', { target: t.id, item, on }, L(`${name} – written`, `${name} – записано`));
  const side = (r: Row, can: boolean): ReactNode => {
    const x = s.skills.find(y => y.id === r.id)!;
    const local = !isLibrary(x);
    return <>{r.found && edit && <Btn kind="small" onClick={() => act('keep', { target: t.id, names: [r.name] }, L(`${r.name} – stays`, `${r.name} – остаётся`))}>{L('Leave', 'Оставить')}</Btn>}{r.todo === 'install' && <span className="tag wait wide-only">{r.code === 'absent' ? L('new', 'новый') : L('will change', 'сменится')}</span>}{can && edit ? <Switch on label={r.name} onChange={() => toggle(r.id!, r.name, false)} /> : local && edit ? <Menu label={L(`Actions: ${r.name}`, `Действия: ${r.name}`)} items={menu(x)} /> : null}</>;
  };
  const put = () => open(<Pick title={L(`Add to “${t.title}”`, `Добавить в «${t.title}»`)} ok={L('Add', 'Добавить')} options={s.skills.filter(x => isLibrary(x) && !t.want.some(w => w.ref === x.id) && !(all.want.some(w => w.ref === x.id))).map(x => ({ id: x.id, title: x.name, about: x.caption, mono: true }))} onOk={ids => act('place', { ids, targets: [t.id] }, L('Written', 'Записано'))} />);
  const forget = () => open(<Confirm title={L(`Remove “${t.title}” from the library?`, `Снять «${t.title}» с управления?`)} ok={L('Remove', 'Снять')} onOk={() => act('projectForget', { id: t.id }, L('Removed: its skills stay where they are', 'Снят: его скиллы остались на местах')).then(ok => ok && go('projects'))}>{L('The skills stay in the project, and the library will not update them any more.', 'Скиллы останутся в проекте, библиотека перестанет их обновлять.')}</Confirm>);
  return (
    <Page title={t.title} about={isAll ? L('Agents see these skills in any folder', 'Эти скиллы агенты видят в любой папке') : <span className="mono">{t.path}</span>} back={{ label: L('Projects', 'Проекты'), onClick: () => go('projects') }}
      actions={<>{edit && <Btn kind="primary" icon="plus" onClick={put}>{L('Add skills', 'Добавить скиллы')}</Btn>}{!t.shown && <Menu label={L('Actions', 'Действия')} items={[...(t.exists ? [{ icon: 'folder' as const, text: L('Open the folder', 'Открыть папку'), run: () => act('open', { target: t.id }) }] : []), ...(edit && !isAll ? [{ icon: 'source' as const, text: t.copies ? L('Links instead of copies', 'Ссылки вместо копий') : L('Copies instead of links', 'Копии вместо ссылок'), run: () => act('files', { target: t.id, copies: !t.copies }, t.copies ? L('Every agent will get links', 'Агенты получат ссылки') : L('Every agent will get files: a clone works without links', 'Агенты получат файлы: клон работает без ссылок')) }] : []), ...(isAll ? [] : [{ icon: 'x' as const, text: L('Remove from the library', 'Снять с управления'), run: forget }])]} />}</>}>
      {waiting > 0 && <div className="note line"><span className="grow">{L(`Waiting for sync: ${waiting}`, `Ждут синхронизации: ${waiting}`)}</span><Btn kind="small" onClick={() => go('sync')}>{L('Look', 'Посмотреть')}</Btn></div>}
      {stuck.length > 0 && <div className="box">{stuck.map(p => <Decide key={p.row.name} p={p} />)}</div>}
      <div className="split">
        <div className="stack">
          {groups.map(([title, list, can]) => <Section key={title} title={title} side={list.length}><div className="box">{list.map(r => {
            const x = s.skills.find(y => y.id === r.id);
            return x ? <SkillRow key={r.name} x={x} side={side(r, can)} /> : <div className="row" key={r.name}><b className="mono grow clip">{r.name}</b><span className="dim">{r.state}</span>{r.code === 'lost' && <Btn kind="small" onClick={() => act('remove', { id: r.id }, L('Forgotten', 'Забыт'))}>{L('Forget', 'Забыть')}</Btn>}</div>;
          })}</div></Section>)}
          {!groups.length && <Empty icon="skill">{L('No skills of its own', 'Своих скиллов нет')}</Empty>}
          {t.includes && <p className="dim">{L('It also sees the skills of: ', 'Видит и скиллы проектов: ')}{t.includes.map(id => target(s, id)?.title).join(', ')}</p>}
          {!isAll && !t.shown && <p className="dim"><Link onClick={() => go('projects', 'global')}>{L(`And ${skillsText(all.count)} from all projects`, `И ещё ${skillsText(all.count)} из «Все проекты»`)}</Link></p>}
        </div>
        <aside className="stack">
          {edit && s.packs.length > 0 && <Section title={L('Packs', 'Паки')}><div className="box tight">{s.packs.map(p => {
            const above = !isAll && all.use.includes(p.id);
            return <label className="row" key={p.id}><span className="grow"><b className="clip">{p.title}</b>{above && <span className="dim clip">{L('already in all projects', 'уже во всех проектах')}</span>}</span><Switch on={above || t.use.includes(p.id)} disabled={above && !t.use.includes(p.id)} label={p.title} onChange={on => toggle(p.id, `«${p.title}»`, on)} /></label>;
          })}</div></Section>}
          <Section title={L('Descriptions', 'Описания')} side={isOver(t) ? <span className="tag wait">{L('do not fit', 'не помещаются')}</span> : undefined}>
            <div className="meters">{t.byAgent.map(u => <div key={u.agent}><span>{agentTitle(s, u.agent)}</span><span className="dim nowrap">{num(u.chars)}{u.limit ? L(` of ${num(u.limit)}`, ` из ${num(u.limit)}`) : ''}</span>{u.limit && <Meter use={u} />}</div>)}</div>
          </Section>
        </aside>
      </div>
    </Page>
  );
}
