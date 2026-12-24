import { useEffect, useState } from 'react';
import { call } from '../api';
import { files, L, num } from '../i18n';
import { isGlobal, labelOf, nameOf, newsOf, places, problems, sourceName, versionsOf } from '../model';
import { Markdown } from '../markdown';
import { Clashes, Decide } from '../decide';
import { SourceSide, UsageText, useSkillMenu, useVariant, Where } from '../skill-parts';
import { useStore } from '../store';
import type { Skill, Target } from '../types';
import { Btn, Dot, Empty, FindingRow, Key, Link, Menu, Page, Section, Segment, Switch, Tabs } from '../ui';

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
    if (x) call<Content>('skill', { id: x.id }).then(r => live && (setContent(r), setError('')), e => live && setError(e.message));
    return () => void (live = false);
  }, [x]);

  const back = { label: L('Skills', 'Скиллы'), onClick: () => go('skills') };
  if (!x) return <Page title={path[1] ?? ''} back={back}><Empty icon="find">{L('There is no such skill', 'Такого скилла нет')}</Empty></Page>;
  const fresh = newsOf(s, x.id);
  const stuck = problems(s).filter(p => p.row.ref === x.id && p.row.code !== 'flawed');
  return (
    <Page title={x.id} about={x.caption} back={back} actions={<><Btn icon="edit" onClick={() => act('open', { skill: x.id })}>{L('Open the files', 'Открыть файлы')}</Btn><Menu label={L('Actions', 'Действия')} items={menu(x)} /></>}>
      {x.flaws && <p className="note">{L('Some agents will skip this skill', 'Часть агентов пропустит этот скилл')}: {x.flaws}</p>}
      {fresh && <div className="note line"><span className="grow">{fresh.common ? L(`The common ${fresh.common} has changed. The news can be taken here, your text stays`, `Общий ${fresh.common} изменился. Новое можно взять сюда, твой текст сохранится`) : L('The author has a new version', 'У автора новая версия')}</span><Btn kind="small" onClick={() => go('skills', 'updates')}>{L('Look', 'Посмотреть')}</Btn></div>}
      {stuck.length > 0 && <div className="box">{stuck.map(p => <Decide key={p.target.id} p={p} />)}</div>}
      <Clashes only={x.id} />
      <div className="split">
        <div className="stack">
              <Tabs value={tab} onChange={setTab} items={[['text', 'SKILL.md'], ['files', L('Files', 'Файлы'), x.files], ['check', L('Check', 'Проверка'), x.findings.length]]} />
              {error && <p className="error">{error}</p>}
              {tab === 'text' && <div className="box paper">{content ? <Markdown text={content.text} /> : <span className="spin" />}</div>}
              {tab === 'files' && <div className="box">{content?.files.map(f => <div key={f} className="row mono"><span className="clip">{f}</span></div>)}</div>}
              {tab === 'check' && (x.findings.length
                ? <div className="box">{x.findings.map(f => <FindingRow key={f.key} f={f} />)}{<div className="row actions"><Btn kind="small" onClick={() => act('accept', { id: x.id }, L('Accepted until the files change', 'Принято, пока файлы не изменятся'))}>{L('I have read it, accept', 'Прочитано, принять')}</Btn></div>}</div>
                : <Empty>{L('Nothing suspicious', 'Подозрительного нет')}</Empty>)}
        </div>
        <aside className="stack">
          <Places x={x} />
          <Versions x={x} />
          <Readers x={x} />
          <Section title={L('Who starts it', 'Кто запускает')}><div className="options"><div>
            <Segment label={L('Who starts it', 'Кто запускает')} value={x.byName ? 'name' : 'auto'} onChange={v => act('mode', { ids: [x.id], byName: v === 'name' }, L('Written', 'Записано'))} items={[['auto', L('The agent and you', 'Агент и ты')], ['name', L('Only you', 'Только ты')]]} />
            <span className="dim">{x.byName ? L(`The agent does not see the skill until you name it: /${x.name} in Claude Code, $${x.name} in Codex`, `Агент не видит скилл, пока ты его не назовёшь: /${x.name} в Claude Code, $${x.name} в Codex`) : L('The agent takes the skill when it fits the task. You can call it by name too', 'Агент берёт скилл, когда тот подходит к задаче. Можешь позвать и по имени')}</span>
            {x.byName && x.neededBy.length > 0 && <span className="dim">{L(`${x.neededBy.join(', ')} may not find it`, `Его может не найти ${x.neededBy.join(', ')}`)}</span>}
          </div></div></Section>
          <Facts x={x} />
        </aside>
      </div>
    </Page>
  );
}

function Places({ x }: { x: Skill }) {
  const { s, act } = useStore();
  const everywhere = isGlobal(s, x.id);
  const about = (t: Target) => {
    const w = t.want.find(y => y.ref === x.id);
    if (!w) {
      if (everywhere && t.id !== 'global' && !t.flat) return L('global', 'стоит глобально');
      const other = t.want.find(y => nameOf(y.ref) === x.name);
      return other ? L(`${versionText(other.ref)} stands here`, `стоит ${versionText(other.ref)}`) : '';
    }
    if (w.packs.length) return L(`pack ${w.packs[0]}`, `пак «${w.packs[0]}»`);
    return w.by ? L(`needed by ${w.by}`, `нужен для ${w.by}`) : '';
  };
  return (
    <Section title={L('Where it stands', 'Где стоит')}>
      <div className="box tight">
        {s.targets.map(t => {
          const on = t.want.some(w => w.ref === x.id);
          const above = everywhere && t.id !== 'global' && !t.flat;
          return <label className="row" key={t.id}><span className="grow"><b className="clip">{t.title}</b>{about(t) && <span className="dim clip">{about(t)}</span>}</span><Switch on={on || above} disabled={above} label={`${x.id} – ${t.title}`} onChange={v => act('toggle', { target: t.id, item: x.id, on: v }, L(`${x.id} – written`, `${x.id} – записано`))} /></label>;
        })}
      </div>
    </Section>
  );
}

const versionText = (key: string) => (labelOf(key) ? L(`the version ${labelOf(key)}`, `версия ${labelOf(key)}`) : L('the common one', 'общий'));

// One skill may have several texts: the common one and those of single projects.
function Versions({ x }: { x: Skill }) {
  const { s, go } = useStore();
  const variant = useVariant();
  const others = versionsOf(s, x);
  return (
    <Section title={L('Versions', 'Версии')} side={<Link onClick={() => variant(x)}>{L('For a project', 'Для проекта')}</Link>}>
      <div className="box tight">
        {others.map(y => <button className="row" key={y.id} onClick={() => go('skill', y.id)}><Dot skill={y} /><b className="grow name-cell"><Key id={y.id} /></b><span className="dim clip"><Where x={y} /></span></button>)}
        {!others.length && <div className="row dim">{L('One text for all projects', 'Один текст для всех проектов')}</div>}
      </div>
    </Section>
  );
}

// Agents that read one folder are one line: they get the skill together.
function Readers({ x }: { x: Skill }) {
  const { s, act } = useStore();
  if (s.readers.length < 2) return null;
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
  const names = (list: string[]) => list.map((n, i) => <span key={n}>{i > 0 && ', '}<Link onClick={() => go('skill', n)}>{n}</Link></span>);
  const rows: [string, React.ReactNode][] = [
    [L('Author', 'Автор'), x.author ? <span className="mono">{sourceName(x.author)}</span> : L('me', 'я')],
    ...(x.base ? [[L('Made from', 'Сделан из'), names([x.base])] as [string, React.ReactNode]] : []),
    ...(x.author && !x.base ? [[L('Version', 'Версия'), <div className="line"><SourceSide source={x.author} full /></div>] as [string, React.ReactNode]] : []),
    [L('Size', 'Размер'), `${files(x.files)}, ${num(x.size)} ${L('characters', 'знаков')}`],
    [L('In context', 'В контексте'), x.byName ? L('nothing until called', 'ничего, пока не позвали') : L(`${num(x.name.length + x.description.length)} characters`, `${num(x.name.length + x.description.length)} знаков`)],
    ...(x.usage ? [[L(`In ${s.days} days`, `За ${s.days} дней`), <UsageText u={x.usage} full />] as [string, React.ReactNode]] : []),
    ...(x.needs.length ? [[L('Needs', 'Нужны'), names(x.needs)] as [string, React.ReactNode]] : []),
    ...(x.neededBy.length ? [[L('Needed by', 'Нужен для'), names(x.neededBy)] as [string, React.ReactNode]] : []),
    ...(places(s, x.id).length ? [] : [[L('State', 'Состояние'), L('not installed', 'нигде не стоит')] as [string, React.ReactNode]]),
  ];
  return <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
