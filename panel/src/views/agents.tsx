import { useState } from 'react';
import { call } from '../api';
import { AddAgent } from '../dialogs';
import { L, num, skills as skillsText } from '../i18n';
import { pending, projectsOf, target } from '../model';
import { useStore } from '../store';
import type { Agent } from '../types';
import { Btn, Confirm, Empty, Icon, Logo, Menu, Meter, Page, Section } from '../ui';

type Answer = { agent: string; place: string; absent?: boolean; error?: string; seen: number; missing: string[]; twice: string[]; extra: string[] };
// What the agents answered stays until the page is loaded again.
let answers: Answer[] | null = null;
const summary = (id: string) => {
  const mine = answers?.filter(a => a.agent === id) ?? [];
  if (!mine.length) return null;
  if (mine.every(a => a.absent)) return <span className="status off">{L('no program', 'программы нет')}</span>;
  const bad = mine.filter(a => a.error || a.missing?.length || a.twice?.length).length;
  return bad ? <span className="status wait">{L(`differs: ${bad}`, `расходится: ${bad}`)}</span> : <span className="status">{L('sees everything', 'видит всё')}</span>;
};

export function Agents() {
  const { s, path, go, open, act, say } = useStore();
  const [wait, setWait] = useState(false);
  const one = s.agents.find(a => a.id === path[1]);
  const ask = async () => {
    setWait(true);
    try {
      answers = (await call<{ rows: Answer[] }>('agents')).rows;
    } catch (e) {
      say({ text: (e as Error).message, bad: true });
    }
    setWait(false);
  };
  if (one) return <AgentPage a={one} />;
  const row = (a: Agent, side: React.ReactNode, onClick?: () => void) => {
    const inside = <><Logo id={a.id} title={a.title} /><span className="grow"><b className="clip">{a.title}</b><span className="mono dim clip">{a.global}</span></span>{side}</>;
    return onClick ? <button className="row hover" key={a.id} onClick={onClick}>{inside}<Icon n="next" /></button> : <div className="row" key={a.id}>{inside}</div>;
  };
  return (
    <Page title={L('Agents', 'Агенты')} about={L('Programs that read the skills of the library', 'Программы, которые читают скиллы библиотеки')}
      actions={<><Btn icon="sync" busy={wait} onClick={ask}>{L('What do they see?', 'Что они видят?')}</Btn><Btn kind="primary" icon="plus" onClick={() => open(<AddAgent />)}>{L('Connect', 'Подключить')}</Btn></>}>
      <div className="box">{s.agents.map(a => row(a, summary(a.id), () => go('agents', a.id)))}</div>
      {s.others.length > 0 && <Section title={L('Found on this computer', 'Есть на этом компьютере')}><div className="box">{s.others.map(a => row(a, <Btn kind="small" onClick={() => act('agent', { id: a.id, on: true }, L(`${a.title} – connected`, `${a.title} – подключён`))}>{L('Connect', 'Подключить')}</Btn>))}</div></Section>}
    </Page>
  );
}

function AgentPage({ a }: { a: Agent }) {
  const { s, go, act, open } = useStore();
  const off = () => open(<Confirm title={L(`Disconnect ${a.title}?`, `Отключить ${a.title}?`)} ok={L('Disconnect', 'Отключить')} onOk={() => act('agent', { id: a.id, on: false }, L(`${a.title} – disconnected`, `${a.title} – отключён`)).then(ok => ok && go('agents'))}>{L('The library will not update its folder any more. The skills stay in place.', 'Библиотека перестанет обновлять его папку. Скиллы останутся на месте.')}</Confirm>);
  const wrong = answers?.filter(x => x.agent === a.id && !x.absent && (x.error || x.missing?.length || x.twice?.length)) ?? [];
  const extra = [...new Set(answers?.filter(x => x.agent === a.id).flatMap(x => x.extra ?? []))].sort();
  const facts: [string, React.ReactNode][] = [
    [L('For all projects', 'Для всех проектов'), <span className="mono">{a.global}</span>],
    [L('In a project', 'В проекте'), <span className="mono">{a.project}</span>],
    [L('How skills stand', 'Как стоят скиллы'), a.links ? L('links to the shared folder', 'ссылками на общую папку') : L('in the shared folder', 'в общей папке')],
    [L('Limit of descriptions', 'Лимит описаний'), a.limit ? L(`${num(a.limit)} characters`, `${num(a.limit)} знаков`) : L('not published', 'не опубликован')],
    [L('Checked by', 'Проверяется'), a.asked ? L('its own command', 'его собственной командой') : L('its folders', 'по папкам')],
  ];
  return (
    <Page title={a.title} back={{ label: L('Agents', 'Агенты'), onClick: () => go('agents') }} actions={<Menu label={L('Actions', 'Действия')} items={[{ icon: 'x', text: L('Disconnect', 'Отключить'), run: off }]} />}>
      {pending(s).length > 0 && <div className="note line"><span className="grow">{L('Some changes wait for sync', 'Часть изменений ждёт синхронизации')}</span><Btn kind="small" onClick={() => go('sync')}>{L('Look', 'Посмотреть')}</Btn></div>}
      {wrong.length > 0 && <div className="box">{wrong.map(x => <div className="row top" key={x.place}><b>{target(s, x.place)?.title ?? x.place}</b><span className="dim grow">{x.error ?? [x.missing?.length && `${L('does not see', 'не видит')}: ${x.missing.join(', ')}`, x.twice?.length && `${L('sees twice', 'видит дважды')}: ${x.twice.join(', ')}`].filter(Boolean).join('; ')}</span></div>)}</div>}
      <div className="split">
        <div className="stack">
        <Section title={L('What it sees', 'Что видит')}>
          <div className="box">
            {projectsOf(s).filter(t => t.exists && !t.flat).map(t => {
              const use = t.byAgent.find(u => u.agent === a.id);
              return <button className="row hover" key={t.id} onClick={() => go('projects', t.id)}><b className="grow clip">{t.title}</b><span className="dim nowrap">{skillsText(t.count)}</span>{use?.limit && <span className="bar-cell wide-only"><Meter use={use} /></span>}<Icon n="next" /></button>;
            })}
            {!projectsOf(s).length && <Empty icon="folder">{L('No projects yet', 'Проектов пока нет')}</Empty>}
          </div>
        </Section>
        {extra.length > 0 && <Section title={L('Its own and from plugins', 'Свои и из плагинов')} side={extra.length}>
          <div className="box"><div className="row top"><span className="mono names">{extra.map(n => <span key={n}>{n}</span>)}</span></div></div>
          <p className="dim after">{L('The agent brings them itself, the library does not change them', 'Их приносит сам агент, библиотека их не меняет')}</p>
        </Section>}
        </div>
        <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
    </Page>
  );
}
