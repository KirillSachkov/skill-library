import type { ReactNode } from 'react';
import { AddProject, Pick } from '../dialogs';
import { Clashes, Decide } from '../decide';
import { L, num, skills as skillsText } from '../i18n';
import { agentTitle, globalOf, isOver, pendingAt, problems, skillOf, target } from '../model';
import { SkillRow } from '../skill-parts';
import { useStore } from '../store';
import type { Row, Target } from '../types';
import { Btn, Confirm, Empty, Icon, Key, Link, Mark, Menu, Meter, noLimit, Page, Section, Segment, Status, Switch } from '../ui';

export function Projects() {
  const { s, path, go, open } = useStore();
  const one = target(s, path[1]);
  if (one) return <ProjectPage t={one} />;
  const row = (t: Target) => (
    <button className="row hover" key={t.id} onClick={() => go('projects', t.id)}>
      <Mark icon={t.id === 'global' ? 'globe' : 'folder'} />
      <span className="grow"><b className="clip">{t.title}</b><span className="mono dim clip">{t.path ?? L('no folder on this computer', 'нет папки на этом компьютере')}</span></span>
      <span className="dim clip packs-of wide-only">{t.packs.join(', ')}</span>
      <span className="number">{t.want.length}</span>
      <Status target={t} />
      <Icon n="next" />
    </button>
  );
  return (
    <Page title={L('Projects', 'Проекты')} actions={<Btn kind="primary" icon="plus" onClick={() => open(<AddProject />)}>{L('Add', 'Добавить')}</Btn>}>
      <div className="box">{s.targets.map(row)}</div>
      {s.targets.length < 2 && <Empty icon="folder" action={<Btn onClick={() => open(<AddProject />)}>{L('Add a project', 'Добавить проект')}</Btn>}>{L('No projects yet', 'Проектов пока нет')}</Empty>}
    </Page>
  );
}

// Rows that need an answer stand in a box of their own above.
const ASIDE = ['needed', 'idle-minus', 'part-absent'];

function ProjectPage({ t }: { t: Target }) {
  const { s, go, act, open } = useStore();
  const all = globalOf(s);
  const isAll = t.id === 'global';
  const shared = !isAll && !t.flat;
  const stuck = problems(s).filter(p => p.target.id === t.id);
  const waiting = pendingAt(t);
  const used = new Set<string>();
  const groups: [string, Row[], boolean][] = [];
  const add = (title: string, test: (r: Row) => boolean, can = false) => {
    const fresh = t.rows.filter(r => !ASIDE.includes(r.code) && !used.has(r.name) && test(r));
    fresh.forEach(r => used.add(r.name));
    if (fresh.length) groups.push([title, fresh, can]);
  };
  add(L('Not from the library', 'Не из библиотеки'), r => r.found && r.code === 'stranger');
  add(L('Will go to the library', 'Войдут в библиотеку'), r => r.code === 'new' || (r.code === 'draft' && !r.ref));
  add(L('Will go on the list', 'Запишутся в список'), r => r.code === 'listed');
  for (const p of s.packs) add(L(`Pack “${p.id}”`, `Пак «${p.id}»`), r => t.want.some(w => w.ref === r.ref && w.packs[0] === p.id), true);
  add(L('One by one', 'Отдельно'), r => t.want.some(w => w.ref === r.ref), true);
  add(L('Will leave', 'Уйдут'), r => r.todo === 'remove');
  add(L('From the projects inside', 'Из проектов внутри'), r => Boolean(r.owners?.length));
  add(L('Already global', 'Уже стоят глобально'), r => shared && all.want.some(w => w.ref === r.id));
  add(L('Only here', 'Только здесь'), () => true);
  const toggle = (item: string, name: string, on: boolean) => act('toggle', { target: t.id, item, on }, L(`${name} – written`, `${name} – записано`));
  const side = (r: Row, can: boolean): ReactNode => <>
    {r.code === 'stranger' && r.found && <><Btn kind="small" onClick={() => act('adopt', { name: r.name }, L(`${r.name} – in the library`, `${r.name} – в библиотеке`))}>{L('To the library', 'В библиотеку')}</Btn><Btn kind="small" onClick={() => act('keep', { names: [r.name] }, L(`${r.name} – stays as it is`, `${r.name} – остаётся как есть`))}>{L('Leave', 'Оставить')}</Btn></>}
    {r.todo && <span className="tag wait wide-only">{r.code === 'listed' ? L('to the list', 'запишется') : r.todo === 'take' ? L('to the library', 'войдёт в библиотеку') : r.todo === 'remove' ? L('will leave', 'уйдёт') : r.code === 'absent' ? L('new', 'новый') : L('will change', 'сменится')}</span>}
    {r.code === 'draft' && <span className="tag wait" title={r.state}>{L('waits for a commit', 'ждёт коммита')}</span>}
    {r.code === 'apart' && <span className="tag" title={r.state}>{L('its own text', 'свой текст')}</span>}
    {can && <Switch on label={r.name} onChange={() => toggle(r.ref!, r.ref!, false)} />}
  </>;
  const have = new Set([...t.want, ...(shared ? all.want : [])].map(w => w.ref));
  const put = () => open(<Pick title={L(`Add to “${t.title}”`, `Добавить в «${t.title}»`)} ok={L('Add', 'Добавить')} options={s.skills.filter(x => !have.has(x.id)).map(x => ({ id: x.id, title: x.id, about: x.caption, mono: true }))} onOk={ids => act('place', { ids, targets: [t.id] }, L('Written', 'Записано'))} />);
  const forget = () => open(<Confirm title={L(`Remove “${t.title}” from the library?`, `Снять «${t.title}» с управления?`)} ok={L('Remove', 'Снять')} onOk={() => act('projectForget', { id: t.id }, L('Removed: its skills stay where they are', 'Снят: его скиллы остались на местах')).then(ok => ok && go('projects'))}>{L('The skills stay in the project and in the library, but the library will not update them here any more.', 'Скиллы останутся и в проекте, и в библиотеке, но обновлять их здесь библиотека перестанет.')}</Confirm>);
  return (
    <Page title={t.title} about={isAll ? L('Agents see these skills in any folder', 'Эти скиллы агенты видят в любой папке') : <span className="mono">{t.path}</span>} back={{ label: L('Projects', 'Проекты'), onClick: () => go('projects') }}
      actions={<><Btn kind="primary" icon="plus" onClick={put}>{L('Add skills', 'Добавить скиллы')}</Btn><Menu label={L('Actions', 'Действия')} items={[...(t.exists ? [{ icon: 'folder' as const, text: L('Open the folder', 'Открыть папку'), run: () => act('open', { target: t.id }) }] : []), ...(isAll ? [] : [{ icon: 'x' as const, text: L('Remove from the library', 'Снять с управления'), run: forget }])]} /></>}>
      {t.flat && <p className="dim">{L('For an agent that lives elsewhere, on a server for example: it reads this folder', 'Для агента, который живёт в другом месте, например на сервере: он читает эту папку')}</p>}
      {waiting > 0 && <div className="note line"><span className="grow">{L(`Waiting for sync: ${waiting}`, `Ждут синхронизации: ${waiting}`)}</span><Btn kind="small" onClick={() => go('sync')}>{L('Look', 'Посмотреть')}</Btn></div>}
      {stuck.length > 0 && <div className="box">{stuck.map(p => <Decide key={p.row.name} p={p} />)}</div>}
      <Clashes place={t.id} />
      <div className="split list-first">
        <div className="stack">
          {groups.map(([title, list, can]) => <Section key={title} title={title} side={list.length}><div className="box">{list.map(r => {
            const x = skillOf(s, r.id);
            return x ? <SkillRow key={r.name} x={x} side={side(r, can)} /> : <div className="row" key={r.name}><div className="grow"><b><Key id={r.ref ?? r.name} /></b><div className="dim clip">{r.owners?.map(o => o.label).join(', ') || r.state}</div></div>{side(r, can)}</div>;
          })}</div></Section>)}
          {!groups.length && <Empty icon="skill">{L('No skills here yet', 'Скиллов пока нет')}</Empty>}
          {t.includes && <p className="dim">{L('It also sees the skills of: ', 'Видит и скиллы проектов: ')}{t.includes.map(id => target(s, id)?.title).join(', ')}</p>}
          {shared && <p className="dim"><Link onClick={() => go('projects', 'global')}>{L(`And global: ${skillsText(all.want.length)}`, `И ещё глобально: ${skillsText(all.want.length)}`)}</Link></p>}
        </div>
        <aside className="stack">
          {s.packs.length > 0 && <Section title={L('Packs', 'Паки')}><div className="box tight">{s.packs.map(p => {
            const above = shared && all.packs.includes(p.id);
            return <label className="row" key={p.id}><span className="grow"><b className="clip">{p.id}</b>{above && <span className="dim clip">{L('already global', 'уже стоит глобально')}</span>}</span><Switch on={above || t.packs.includes(p.id)} disabled={above && !t.packs.includes(p.id)} label={p.id} onChange={on => toggle(`pack:${p.id}`, `«${p.id}»`, on)} /></label>;
          })}</div></Section>}
          {t.byAgent.length > 0 && <Section title={L('Descriptions', 'Описания')} side={isOver(t) ? <span className="tag wait">{L('do not fit', 'не помещаются')}</span> : undefined}>
            <div className="meters">{t.byAgent.map(u => <div key={u.agent}><span>{agentTitle(s, u.agent)}</span><span className="dim nowrap">{num(u.chars)}{u.limit ? L(` of ${num(u.limit)}`, ` из ${num(u.limit)}`) : noLimit(u)}</span><Meter use={u} /></div>)}</div>
          </Section>}
          {!t.flat && <Options t={t} />}
        </aside>
      </div>
    </Page>
  );
}

// Every option has a value that suits most people, so nobody has to open this.
function Options({ t }: { t: Target }) {
  const { act } = useStore();
  const isAll = t.id === 'global';
  const set = (option: string) => (value: string) => act('set', { target: t.id, option, value }, L('Written', 'Записано'));
  const filesAbout = isAll
    ? { links: L('A link to the library: an edit is seen at once', 'Ссылка на библиотеку: правка видна сразу'), copies: L('Files, for a computer without links', 'Файлы, для компьютера без ссылок') }
    : { links: L('One folder in the project, agents have links to it', 'Одна папка в проекте, у агентов ссылки на неё'), copies: L('Files in every agent’s folder, for Git without links', 'Файлы в папке каждого агента, для Git без ссылок') };
  const editsAbout = {
    ask: L('Asks when other projects have the skill too', 'Спросит, если скилл стоит и в других проектах'),
    take: L('Goes to the library and to all projects', 'Правка сразу уйдёт в библиотеку и во все проекты'),
    leave: L('The edit stays here, the library does not touch it', 'Правка останется здесь, библиотека её не трогает'),
  };
  return (
    <Section title={L('How it works here', 'Как здесь устроено')}>
      <div className="options">
        <div><b>{L('Folders of agents', 'Папки агентов')}</b><Segment label={L('Skill folders', 'Папки скиллов')} value={t.files} onChange={set('files')} items={[['links', L('Links', 'Ссылки')], ['copies', L('Copies', 'Копии')]]} /><span className="dim">{filesAbout[t.files]}</span></div>
        {!isAll && <div><b>{L('A skill edited in the project', 'Скилл поправили в проекте')}</b><Segment label={L('A skill edited in the project', 'Скилл поправили в проекте')} value={t.edits} onChange={set('edits')} items={[['ask', L('Ask', 'Спросить')], ['take', L('For all', 'Для всех')], ['leave', L('Leave', 'Не трогать')]]} /><span className="dim">{editsAbout[t.edits]}</span></div>}
        {!isAll && <div><b>{L('The project’s own skills', 'Свои скиллы проекта')}</b><Segment label={L('The project’s own skills', 'Свои скиллы проекта')} value={t.store} onChange={set('store')} items={[['yes', L('Keep in the library', 'Хранить в библиотеке')], ['no', L('Only here', 'Только здесь')]]} /></div>}
      </div>
    </Section>
  );
}
