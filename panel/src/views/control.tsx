import { L, num, skills as skillsText } from '../i18n';
import { agentTitle, isLibrary, isOld, isOver, places, strays } from '../model';
import { SkillRow } from '../skill-parts';
import { useStore } from '../store';
import { FoundPage } from './found';
import { Btn, Empty, FindingRow, Link, Meter, Page, Section, Segment, Tabs } from '../ui';

export const Window = () => {
  const { s, act } = useStore();
  return <Segment label={L('Model window', 'Окно модели')} value={String(s.window ?? 1000000)} onChange={w => act('settings', { window: Number(w) })} items={[['200000', '200K'], ['1000000', '1M']]} />;
};

export function Control() {
  const { s, path, go } = useStore();
  const found = s.skills.filter(x => x.findings.length);
  const tab = path[1] === 'check' || path[1] === 'found' ? path[1] : 'context';
  return (
    <Page title={L('Control', 'Контроль')}>
      <Tabs value={tab} onChange={t => go(...(t === 'context' ? ['control'] : ['control', t]))} items={[['context', L('Context', 'Контекст'), s.targets.filter(t => t.manage && isOver(t)).length], ['check', L('Check', 'Проверка'), found.length], ['found', L('Found', 'Найдено'), strays(s).length]]} />
      {tab === 'context' ? <Context /> : tab === 'check' ? <Findings /> : <FoundPage />}
    </Page>
  );
}

function Context() {
  const { s, go, act } = useStore();
  const old = s.skills.filter(x => isOld(s, x) && places(s, x.id).length);
  const long = s.skills.filter(x => isLibrary(x) && !x.byName && !x.absent).sort((a, b) => b.description.length - a.description.length).slice(0, 5);
  return (
    <>
      <div className="line wrap"><p className="grow dim">{L('How much place skill descriptions take before the work starts', 'Сколько места занимают описания скиллов до начала работы')}</p><Window /></div>
      <div className="box">
        {s.targets.filter(t => t.exists && !t.shown && t.id !== 'global').map(t => (
          <button className="row hover" key={t.id} onClick={() => go('projects', t.id)}><b className="grow clip">{t.title}</b><span className="dim wide-only">{agentTitle(s, t.chars.agent)}</span><span className={`dim nowrap number-wide ${isOver(t) ? 'over' : ''}`}>{num(t.chars.chars)}{t.chars.limit ? ` / ${num(t.chars.limit)}` : ''}</span><span className="bar-cell"><Meter use={t.chars} /></span></button>
        ))}
      </div>
      <div className="columns even">
        {s.opened && <Section title={L(`Not opened for ${s.days} days`, `Не открывали ${s.days} дней`)} side={old.length || undefined}>
          <div className="box">
            {old.map(x => <SkillRow key={x.id} x={x} side={!x.byName && <Btn kind="small" title={L('Its description will not take place', 'Описание перестанет занимать место')} onClick={() => act('mode', { ids: [x.id], byName: true }, L('Written', 'Записано'))}>{L('By name', 'По имени')}</Btn>} />)}
            {!old.length && <div className="row dim">{L('Everything is in use', 'Все в работе')}</div>}
          </div>
        </Section>}
        <Section title={L('Longest descriptions', 'Самые длинные описания')}><div className="box">{long.map(x => <SkillRow key={x.id} x={x} side={<span className="dim nowrap">{num(x.description.length)}</span>} />)}</div></Section>
      </div>
    </>
  );
}

function Findings() {
  const { s, go, act } = useStore();
  const found = s.skills.filter(x => x.findings.length);
  return (
    <>
      {found.map(x => (
        <Section key={x.id} title={x.name} side={<Link onClick={() => go('skill', x.id)}>{x.project ? s.targets.find(t => t.id === x.project)?.title : L('Open', 'Открыть')}</Link>}>
          <div className="box">{x.findings.map((f, i) => <FindingRow key={f.key} f={f} action={i === 0 && isLibrary(x) && <Btn kind="small" onClick={() => act('accept', { id: x.id }, L('Accepted until the files change', 'Принято, пока файлы не изменятся'))}>{L('Accept', 'Принять')}</Btn>} />)}</div>
        </Section>
      ))}
      {!found.length && <Empty>{L(`${skillsText(s.skills.length)} checked, nothing suspicious`, `Проверено: ${skillsText(s.skills.length)}. Подозрительного нет`)}</Empty>}
      <Section title={L('What it looks for', 'Что ищет')}><div className="box">{s.rules.map(r => <div className="row" key={r.title}><span className="grow">{r.title}</span><span className={`tag ${r.level === 'stop' ? 'bad' : 'wait'}`}>{r.level === 'stop' ? L('Stop', 'Стоп') : L('Look', 'Посмотри')}</span></div>)}</div></Section>
      <p className="dim">{L('The check knows only common tricks. Read someone’s skill before installing it.', 'Проверка знает только частые приёмы. Чужой скилл прочитай до установки.')}</p>
    </>
  );
}
