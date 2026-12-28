// Small parts every page is made of.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { L, num } from './i18n';
import { LOGOS } from './logos';
import { pendingAt } from './model';
import { useStore } from './store';
import type { Finding, Patch, Skill, Target, Usage } from './types';

const PATHS = {
  home: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  sync: 'M20 11a8 8 0 0 0-14-5L3 9M3 4v5h5M4 13a8 8 0 0 0 14 5l3-3M21 20v-5h-5',
  git: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M18 9a9 9 0 0 1-9 9',
  skill: 'M10 4a2 2 0 1 1 4 0v2h4v4h1.500a2 2 0 1 1 0 4H18v5h-5v-1.500a2 2 0 1 0-4 0V19H5v-5H3.500a2 2 0 1 1 0-4H5V6h5z',
  pack: 'M21 8l-9-5-9 5 9 5zM3 8v8l9 5 9-5V8M12 13v8',
  up: 'M12 19V5M5 12l7-7 7 7',
  bot: 'M5 9h14v10H5zM12 9V5M9 13v2M15 13v2M2 13v3M22 13v3',
  folder: 'M3 6h6l2 2h10v11H3z',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4',
  gauge: 'M4 18a9 9 0 1 1 16 0M12 14l4-5',
  cog: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  plus: 'M12 5v14M5 12h14',
  load: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  x: 'M6 6l12 12M18 6L6 18',
  next: 'M9 6l6 6-6 6',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  table: 'M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14',
  ok: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12l3 3 5-6',
  alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  edit: 'M4 20h4L20 8l-4-4L4 16z',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  source: 'M4 5h16v5H4zM4 14h16v5H4zM8 7.500h.01M8 16.500h.01',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  back: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  name: 'M4 7V5h16v2M12 5v14M9 19h6',
  menu: 'M4 7h16M4 12h16M4 17h16',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ n }: { n: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[n]} /></svg>
);

export function Btn({ children, onClick, icon, kind = '', disabled, busy, title }: { children?: ReactNode; onClick: () => void; icon?: IconName; kind?: string; disabled?: boolean; busy?: boolean; title?: string }) {
  return (
    <button className={`btn ${kind}`} onClick={onClick} disabled={disabled || busy} aria-busy={busy} title={title}>
      {busy ? <span className="spin" /> : icon && <Icon n={icon} />}
      {children}
    </button>
  );
}
export const IconBtn = ({ icon, label, onClick, active }: { icon: IconName; label: string; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; active?: boolean }) => (
  <button className="icon-btn" aria-label={label} title={label} aria-pressed={active} onClick={onClick}><Icon n={icon} /></button>
);
export const Link = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => <button className="link" onClick={onClick}>{children}</button>;
// A repository on the web is a link; one in a folder or behind ssh is only named.
export const Address = ({ page }: { page: string }) => /^https?:/.test(page)
  ? <a className="mono breaks" href={page} target="_blank" rel="noreferrer">{page.replace(/^https?:\/\/(github\.com\/)?/, '')}</a>
  : <span className="mono breaks">{page}</span>;
export const Switch = ({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (on: boolean) => void; disabled?: boolean }) => (
  <input type="checkbox" role="switch" className="switch" aria-label={label} checked={on} disabled={disabled} onChange={e => onChange(e.target.checked)} />
);
export const Check = ({ on, some, label, onChange }: { on: boolean; some?: boolean; label: string; onChange: () => void }) => (
  <input type="checkbox" className="check" aria-label={label} checked={on} ref={el => { if (el) el.indeterminate = Boolean(some && !on); }} onChange={onChange} onClick={e => e.stopPropagation()} />
);

export const Page = ({ title, about, actions, back, children }: { title: string; about?: ReactNode; actions?: ReactNode; back?: { label: string; onClick: () => void }; children: ReactNode }) => (
  <div className="page">
    <header className="head">
      <div className="grow">
        {back && <button className="crumb" onClick={back.onClick}><Icon n="back" />{back.label}</button>}
        <h1>{title}</h1>
        {about && <p>{about}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
    {children}
  </div>
);
export const Section = ({ title, side, children }: { title: string; side?: ReactNode; children: ReactNode }) => (
  <section><div className="section-head"><h2>{title}</h2>{side && <span className="dim">{side}</span>}</div>{children}</section>
);
export const Tabs = <K extends string>({ items, value, onChange }: { items: [K, string, (number | null)?][]; value: K; onChange: (k: K) => void }) => (
  <div className="tabs" role="tablist">
    {items.map(([k, text, n]) => <button key={k} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{text}{n ? <i>{n}</i> : null}</button>)}
  </div>
);
export const Segment = <K extends string>({ items, value, onChange, label }: { items: [K, ReactNode, string?][]; value: K; onChange: (k: K) => void; label: string }) => (
  <div className="segment" role="group" aria-label={label}>
    {items.map(([k, text, title]) => <button key={k} aria-pressed={k === value} title={title} aria-label={title} onClick={() => k !== value && onChange(k)}>{text}</button>)}
  </div>
);
export const Chips = <K extends string>({ items, value, onChange }: { items: [K, string, number?][]; value: K; onChange: (k: K) => void }) => (
  <div className="chips">
    {items.map(([k, text, n]) => <button key={k} className="chip" aria-pressed={k === value} onClick={() => onChange(k)}>{text}{n !== undefined && <i>{n}</i>}</button>)}
  </div>
);
export const Empty = ({ icon = 'ok', children, action }: { icon?: IconName; children: ReactNode; action?: ReactNode }) => (
  <div className="box empty"><Icon n={icon} /><b>{children}</b>{action}</div>
);
export const Search = ({ value, onChange, placeholder, focus, hint }: { value: string; onChange: (v: string) => void; placeholder: string; focus?: boolean; hint?: string }) => (
  <label className="field"><Icon n="find" /><input type="search" value={value} autoFocus={focus} placeholder={placeholder} aria-label={placeholder} onChange={e => onChange(e.target.value)} />{hint && !value && <kbd>{hint}</kbd>}</label>
);

export const Logo = ({ id, title }: { id: string; title: string }) => LOGOS[id]
  ? <span className="logo-mark" dangerouslySetInnerHTML={{ __html: LOGOS[id] }} />
  : <span className="logo-mark letter">{title[0]}</span>;
export const Mark = ({ icon }: { icon: IconName }) => <span className="mark"><Icon n={icon} /></span>;
// The colour says whose it is: mine or an author's.
export const Dot = ({ skill }: { skill: Pick<Skill, 'author'> }) => <span className={`dot ${skill.author ? 'foreign' : 'own'}`} />;
// The name of a skill and, when the library keeps several versions, which one it is.
export const Key = ({ id }: { id: string }) => {
  const [name, label] = id.split('@');
  return <span className="mono clip key" title={id}>{name}{label && <i>@{label}</i>}</span>;
};
export const Diff = ({ patch }: { patch: Patch[] }) => <>{patch.map(p => <div key={p.file}><div className="mono dim">{p.file}</div><div className="diff">{p.lines.map((l, i) => <div key={i} className={l[0] === '+' ? 'plus' : l[0] === '-' ? 'minus' : l === '@' ? 'gap' : ''}>{l === '@' ? '…' : l}</div>)}{!p.lines.length && <div>{L('not a text file', 'не текстовый файл')}</div>}</div></div>)}</>;

export function Status({ target }: { target: Target }) {
  const n = pendingAt(target);
  const stuck = target.rows.some(r => r.stop);
  if (!target.exists) return <span className="status off">{L('not here', 'нет здесь')}</span>;
  if (stuck) return <span className="status bad">{L('decide', 'реши')}</span>;
  return n ? <span className="status wait">{L(`${n} waiting`, `ждёт ${n}`)}</span> : <span className="status">{L('ready', 'готово')}</span>;
}
export const noLimit = (use: Usage) => (use.free ? L(', no limit', ', предела нет') : L(', limit unknown', ', предел неизвестен'));
export const Meter = ({ use }: { use: Usage }) => {
  if (!use.limit) return <span className="meter free" role="img" aria-label={`${num(use.chars)}${noLimit(use)}`} />;
  const part = Math.min(100, (use.chars / use.limit) * 100);
  return <span className={`meter ${use.chars > use.limit ? 'over' : ''}`} role="img" aria-label={L(`${num(use.chars)} of ${num(use.limit)} characters`, `${num(use.chars)} из ${num(use.limit)} знаков`)}><i style={{ width: `${part}%` }} /></span>;
};
export const FindingRow = ({ f, action }: { f: Finding; action?: ReactNode }) => (
  <div className="row top">
    <span className={`tag ${f.level === 'stop' ? 'bad' : 'wait'}`}>{f.level === 'stop' ? L('Stop', 'Стоп') : L('Look', 'Посмотри')}</span>
    <div className="grow"><b>{f.title}</b><pre className="code">{f.text}</pre><span className="mono dim">{f.file}{f.line ? `:${f.line}` : ''}</span></div>
    {action}
  </div>
);

// --- Windows

export function Dialog({ title, children, foot, wide }: { title: string; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const { close } = useStore();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-label={title} onCancel={e => (e.preventDefault(), close())} onMouseDown={e => e.target === ref.current && close()}>
      <div className="dialog">
        <div className="dialog-head"><h2>{title}</h2><IconBtn icon="x" label={L('Close', 'Закрыть')} onClick={close} /></div>
        <div className="dialog-body">{children}</div>
        {foot && <div className="dialog-foot">{foot}</div>}
      </div>
    </dialog>
  );
}
export function Confirm({ title, children, ok, danger, other, onOk }: { title: string; children?: ReactNode; ok: string; danger?: boolean; other?: [string, () => void]; onOk: () => void }) {
  const { close } = useStore();
  const run = (f: () => void) => () => (close(), f());
  return (
    <Dialog title={title} foot={<><Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn>{other && <Btn onClick={run(other[1])}>{other[0]}</Btn>}<Btn kind={danger ? 'danger' : 'primary'} onClick={run(onOk)}>{ok}</Btn></>}>
      {children}
    </Dialog>
  );
}

export type MenuItem = { icon: IconName; text: string; run: () => void; danger?: boolean } | null;
export function Menu({ items, label }: { items: MenuItem[]; label: string }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const el = ref.current!;
    const box = el.getBoundingClientRect();
    // The menu always fits into the window.
    el.style.left = `${Math.max(8, Math.min(at.x - box.width, innerWidth - box.width - 8))}px`;
    el.style.top = `${at.y + box.height > innerHeight - 8 ? Math.max(8, at.y - box.height - 44) : at.y}px`;
    el.querySelector('button')?.focus();
    const hide = (e: Event) => !el.contains(e.target as Node) && setAt(null);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAt(null);
      const all = [...el.querySelectorAll('button')];
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') (e.preventDefault(), all[(i + 1) % all.length].focus());
      if (e.key === 'ArrowUp') (e.preventDefault(), all[(i - 1 + all.length) % all.length].focus());
    };
    addEventListener('pointerdown', hide, true);
    addEventListener('scroll', hide, true);
    addEventListener('keydown', key);
    return () => {
      removeEventListener('pointerdown', hide, true);
      removeEventListener('scroll', hide, true);
      removeEventListener('keydown', key);
    };
  }, [at]);
  return (
    <>
      <IconBtn icon="more" label={label} active={Boolean(at)} onClick={e => {
        e.stopPropagation();
        const box = e.currentTarget.getBoundingClientRect();
        setAt(at ? null : { x: box.right, y: box.bottom + 4 });
      }} />
      {at && createPortal(
        <div className="menu" role="menu" ref={ref} onClick={e => e.stopPropagation()}>
          {items.map((x, i) => x ? <button role="menuitem" key={i} className={x.danger ? 'danger' : ''} onClick={() => (setAt(null), x.run())}><Icon n={x.icon} />{x.text}</button> : <hr key={i} />)}
        </div>,
        document.body,
      )}
    </>
  );
}
