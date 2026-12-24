import { useEffect, useState } from 'react';
import { call } from '../api';
import { files, L, num } from '../i18n';
import { isGlobal, isLibrary, places, sourceName, stands, target } from '../model';
import { Markdown } from '../markdown';
import { SourceSide, UsageText, useSkillMenu } from '../skill-parts';
import { useStore } from '../store';
import type { Skill, Target } from '../types';
import { Btn, Empty, FindingRow, Link, Menu, Page, Section, Segment, Switch, Tabs } from '../ui';

type Content = { text: string; files: string[]; path: string };

export function SkillPage() {
  const { s, path, go, act } = useStore();
  const x = s.skills.find(y => y.id === path[1]);
  const menu = useSkillMenu();
  const [tab, setTab] = useState<'text' | 'files' | 'check'>('text');
  const [content, setContent] = useState<Content | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    if (x && !x.absent) call<Content>('skill', { id: x.id }).then(r => live && (setContent(r), setError('')), e => live && setError(e.message));
    return () => void (live = false);
  }, [x]);

  const back = { label: L('Skills', 'Скиллы'), onClick: () => go('skills') };
  if (!x) return <Page title={path[1] ?? ''} back={back}><Empty icon="find">{L('There is no such skill', 'Такого скилла нет')}</Empty></Page>;
  return (
    <Page title={x.name} about={x.caption} back={back} actions={<>{!x.absent && <Btn icon="edit" onClick={() => act('open', { skill: x.id })}>{L('Open the files', 'Открыть файлы')}</Btn>}<Menu label={L('Actions', 'Действия')} items={menu(x)} /></>}>
      {x.flaws && <p className="note">{L('Some agents will skip this skill', 'Часть агентов пропустит этот скилл')}: {x.flaws}</p>}
      <div className="split">
        <div className="stack">
          {x.absent
            ? <Empty icon="load">{L('Not downloaded to this computer: sync will bring it', 'На этот компьютер не скачан: его принесёт синхронизация')}</Empty>
            : <>
              <Tabs value={tab} onChange={setTab} items={[['text', 'SKILL.md'], ['files', L('Files', 'Файлы'), x.files], ['check', L('Check', 'Проверка'), x.findings.length]]} />
              {error && <p className="error">{error}</p>}
              {tab === 'text' && <div className="box paper">{content ? <Markdown text={content.text} /> : <span className="spin" />}</div>}
              {tab === 'files' && <div className="box">{content?.files.map(f => <div key={f} className="row mono"><span className="clip">{f}</span></div>)}</div>}
              {tab === 'check' && (x.findings.length
                ? <div className="box">{x.findings.map(f => <FindingRow key={f.key} f={f} />)}{isLibrary(x) && <div className="row actions"><Btn kind="small" onClick={() => act('accept', { id: x.id }, L('Accepted until the files change', 'Принято, пока файлы не изменятся'))}>{L('I have read it, accept', 'Прочитано, принять')}</Btn></div>}</div>
                : <Empty>{L('Nothing suspicious', 'Подозрительного нет')}</Empty>)}
            </>}
        </div>
        <aside className="stack">
          <Places x={x} />
          <Readers x={x} />
          <Section title={L('Who calls it', 'Кто вызывает')}><Segment label={L('Who calls it', 'Кто вызывает')} value={x.byName ? 'name' : 'auto'} onChange={v => act('mode', { ids: [x.id], byName: v === 'name' }, L('Written', 'Записано'))} items={[['auto', L('The agent itself', 'Агент сам')], ['name', L('Only by name', 'Только по имени')]]} /></Section>
          <Facts x={x} />
        </aside>
      </div>
    </Page>
  );
}

function Places({ x }: { x: Skill }) {
  const { s, act, go } = useStore();
  if (!isLibrary(x)) {
    const home = target(s, x.project!);
    const given = s.skills.find(y => y.id === x.same);
    const others = given ? stands(s, given).filter(t => t.id !== x.project) : [];
    return (
      <Section title={L('Where it stands', 'Где стоит')}>
        <div className="box">
          <button className="row" onClick={() => go('projects', x.project!)}><b className="grow clip">{home?.title}</b><span className="dim">{x.found ? L('not decided yet', 'не разобран') : L('the original', 'оригинал')}</span></button>
          {others.map(t => <button className="row" key={t.id} onClick={() => go('projects', t.id)}><b className="grow clip">{t.title}</b><span className="dim">{L('from the library', 'через библиотеку')}</span></button>)}
        </div>
      </Section>
    );
  }
  const everywhere = isGlobal(s, x.id);
  const about = (t: Target) => {
    const w = t.want.find(y => y.ref === x.id);
    if (!w) return everywhere && t.id !== 'global' && !t.flat ? L('global', 'стоит глобально') : '';
    if (w.packs.length) return L(`pack ${w.packs[0]}`, `пак «${w.packs[0]}»`);
    return w.by ? L(`needed by ${w.by.split(/[@/]/).pop()}`, `нужен для ${w.by.split(/[@/]/).pop()}`) : '';
  };
  return (
    <Section title={L('Where it stands', 'Где стоит')}>
      <div className="box tight">
        {s.targets.map(t => {
          const on = t.want.some(w => w.ref === x.id);
          const above = everywhere && t.id !== 'global' && !t.flat;
          if (t.id === x.home && !on) return <button className="row" key={t.id} onClick={() => go('projects', t.id)}><b className="grow clip">{t.title}</b><span className="dim">{L('the original', 'оригинал')}</span></button>;
          return <label className="row" key={t.id}><span className="grow"><b className="clip">{t.title}</b>{about(t) && <span className="dim clip">{about(t)}</span>}</span><Switch on={on || above} disabled={above} label={`${x.name} – ${t.title}`} onChange={v => act('toggle', { target: t.id, item: x.id, on: v }, L(`${x.name} – written`, `${x.name} – записано`))} /></label>;
        })}
      </div>
    </Section>
  );
}

// Agents that read one folder are one line: they get the skill together.
function Readers({ x }: { x: Skill }) {
  const { s, act } = useStore();
  if (!isLibrary(x) || s.readers.length < 2) return null;
  const has = (id: string) => !x.only || x.only.includes(id);
  const flip = (id: string, on: boolean) => {
    const next = [...new Set(x.only ?? s.readers.map(r => r.id))].filter(y => y !== id).concat(on ? [id] : []);
    act('only', { id: x.id, readers: s.readers.every(r => next.includes(r.id)) ? [] : next }, L(`${x.name} – written`, `${x.name} – записано`));
  };
  const last = s.readers.filter(r => has(r.id)).length === 1;
  return (
    <Section title={L('Which agents see it', 'Кому виден')}>
      <div className="box tight">
        {s.readers.map(r => <label className="row" key={r.id}><span className="grow"><b className="two-lines">{r.title}</b>{r.id === 'shared' && r.title.includes(',') && <span className="dim">{L('one folder for all of them', 'папка у них общая')}</span>}</span><Switch on={has(r.id)} disabled={last && has(r.id)} label={`${x.name} – ${r.title}`} onChange={on => flip(r.id, on)} /></label>)}
      </div>
    </Section>
  );
}

function Facts({ x }: { x: Skill }) {
  const { s, go } = useStore();
  const source = s.sources.find(y => y.id === x.source);
  const rows: [string, React.ReactNode][] = [
    [L('Original', 'Оригинал'), x.home === 'library' ? L('in the library', 'в библиотеке') : x.home ? <Link onClick={() => go('projects', x.home!)}>{target(s, x.home)?.title ?? x.home}</Link> : <span className="mono">{sourceName(x.source)}</span>],
    ...(source ? [[L('Version', 'Версия'), <SourceSide source={source.id} full />] as [string, React.ReactNode]] : []),
    [L('Size', 'Размер'), `${files(x.files)}, ${num(x.size)} ${L('characters', 'знаков')}`],
    [L('In context', 'В контексте'), x.byName ? L('nothing until called', 'ничего, пока не позвали') : L(`${num(x.name.length + x.description.length)} characters`, `${num(x.name.length + x.description.length)} знаков`)],
    ...(x.usage ? [[L(`In ${s.days} days`, `За ${s.days} дней`), <UsageText u={x.usage} full />] as [string, React.ReactNode]] : []),
    ...(x.needs?.length ? [[L('Needs', 'Нужны'), x.needs.map(n => <Link key={n} onClick={() => go('skill', n)}>{n.split(/[@/]/).pop()}</Link>)] as [string, React.ReactNode]] : []),
    ...(x.neededBy?.length ? [[L('Needed by', 'Нужен для'), x.neededBy.map(n => n.split(/[@/]/).pop()).join(', ')] as [string, React.ReactNode]] : []),
  ];
  return <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}{places(s, x.id).length === 0 && isLibrary(x) && <div><dt>{L('State', 'Состояние')}</dt><dd>{L('not installed', 'нигде не стоит')}</dd></div>}</dl>;
}
