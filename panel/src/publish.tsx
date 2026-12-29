// A pack for everybody: how its public copy stands, the plan before anything becomes public, and the saving that sends packs too.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { files as filesText, L, skills as skillsText } from './i18n';
import { behind, sourceName } from './model';
import { useStore } from './store';
import type { Job, Pack, Plan, PublicFinding, Saving, Sending } from './types';
import { Address, Btn, Check, Dialog, Icon, Link, Segment } from './ui';

const openPage = (page: string) => (/^https?:/.test(page) ? { label: L('Open', 'Открыть'), run: () => void window.open(page, '_blank', 'noreferrer') } : {});
const SIGN = { added: '+', changed: '~', removed: '–' } as const;

// Tells a published pack from a private one, and one that is behind from a fresh one.
export function PublicTag({ p }: { p: Pack }) {
  if (!p.publish) return null;
  const { sent, behind: late } = p.publish;
  return <span className={`tag ${late ? 'wait' : 'ok'}`}><Icon n="globe" />{!sent ? L('not sent', 'не отправлен') : late ? L('behind', 'отстаёт') : L('published', 'опубликован')}</span>;
}

const firstLine = (job: Job | null) => job?.message?.split('\n')[0] ?? '';

// --- What stops a pack

export const StopRow = ({ s }: { s: Job['stops'][number] }) => (
  <div className="row top"><span className="tag bad">{L('Stop', 'Стоп')}</span><div className="grow breaks"><b>{s.text}</b>{s.fix && <div className="dim after">{L('How to solve it', 'Как решить')}: {s.fix.startsWith('skl ') ? <code>{s.fix}</code> : s.fix}</div>}</div></div>
);
// Somebody has written to the repository past the library.
const Foreign = ({ foreign }: { foreign: NonNullable<Job['foreign']> }) => (
  <div className="row top"><div className="grow breaks">
    {foreign.files.map(f => <div key={f.file}><span className="mono">{SIGN[f.change]} {f.file}</span> <span className="dim">→ {f.at ? <span className="mono">{f.at}</span> : L('the program writes this file itself', 'этот файл программа собирает сама')}</span></div>)}
    <div className="dim after">{L('Needed – take the text into the library, to the place on the right. Not needed – revert the commit in the repository. If you sent it from another computer, fetch the library first', 'Правка нужна – возьми текст в библиотеку, в место справа. Не нужна – отмени коммит в самом репозитории. Если это отправил ты с другого компьютера, сначала забери библиотеку')}</div>
    <div className="dim after">{L('Its files', 'Его файлы')}: <span className="mono">{foreign.folder}</span></div>
  </div></div>
);
const FindingLine = ({ f, on, onChange }: { f: PublicFinding; on?: boolean; onChange?: () => void }) => {
  const at = `${f.at}${f.line ? `:${f.line}` : ''}`;
  const Row = onChange ? 'label' : 'div';
  return (
    <Row className="row top">
      {onChange ? <Check on={Boolean(on)} label={L(`Let out: ${f.title}, ${at}`, `Выпустить: ${f.title}, ${at}`)} onChange={onChange} /> : <span className="tag wait">{L('Look', 'Посмотри')}</span>}
      <div className="grow breaks"><b>{f.title}</b>{f.what && !f.text.includes(f.what) && <span className="dim"> ({f.what})</span>}<pre className="code">{f.text}</pre><span className="mono dim">{at}</span></div>
    </Row>
  );
};

// --- The plan and the consent

const flipped = (old: Set<string>, key: string) => {
  const next = new Set(old);
  if (!next.delete(key)) next.add(key);
  return next;
};

export function PublishDialog({ p }: { p: Pack }) {
  const { close, ask, say, busy } = useStore();
  const known = p.publish?.to;
  const [to, setTo] = useState(known ?? '');
  const [hidden, setHidden] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<{ text: string; reason?: string } | null>(null);
  const [grown, setGrown] = useState(false);
  const [chosen, setChosen] = useState(new Set<string>());
  const [step, setStep] = useState<'form' | 'plan'>(known ? 'plan' : 'form');
  const field = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    field.current?.focus();
    return () => void (alive.current = false);
  }, []);
  const where = { id: p.id, ...(known ? {} : { to: to.trim(), hidden }) };

  const fail = (e: unknown) => setError({ text: (e as Error).message, reason: (e as { reason?: string }).reason });
  const look = async () => {
    setStep('plan');
    setPlan(null);
    setError(null);
    setGrown(false);
    try {
      const next = await ask<Plan>('packPlan', where);
      if (alive.current) setPlan(next);
    } catch (e) {
      if (alive.current) fail(e);
    }
  };
  useEffect(() => {
    if (known) void look();
  }, []);
  const send = async () => {
    setError(null);
    try {
      const next = await ask<Plan>('packSend', { ...where, print: plan!.print, accept: [...chosen] }, true);
      // Nothing to send and nothing in the way: the address is written down, that was the whole step.
      if (next.sent || (!next.stale && !next.blocked)) {
        say({ text: next.sent ? L(`“${p.id}” – sent to ${sourceName(next.to)}`, `«${p.id}» – отправлен в ${sourceName(next.to)}`) : known ? L('The repository already holds this', 'В репозитории уже лежит то же самое') : L(`“${p.id}” – published`, `«${p.id}» – опубликован`), ...openPage(next.page) });
        if (alive.current) close();
      } else if (alive.current) (setPlan(next), setGrown(true));
      else say({ text: L(`“${p.id}” was not sent: look at the plan again`, `«${p.id}» не отправлен: посмотри план ещё раз`), bad: true });
    } catch (e) {
      if (alive.current) fail(e);
      else say({ text: (e as Error).message, bad: true });
    }
  };
  const flip = (key: string) => setChosen(old => flipped(old, key));

  const title = known ? L(`Update “${p.id}”`, `Обновить «${p.id}»`) : L(`Publish “${p.id}”`, `Опубликовать «${p.id}»`);
  const cancel = <Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn>;
  const refusal = error && <p className="error" role="alert">{error.reason === 'not-private' ? L('This repository exists and is not private. Make it private on its page, or go back and choose “Everybody”', 'Такой репозиторий уже есть, и он не закрытый. Закрой его на его странице или вернись и выбери «Все»') : error.reason === 'unknown-private' ? L('This repository exists, and the program cannot find out who can read it. Look at its page. If it is closed, go back and choose “Everybody”: the repository stays as it is', 'Такой репозиторий уже есть, но кто его видит, программа узнать не может. Посмотри на его странице. Если он закрытый, вернись и выбери «Все»: репозиторий останется как есть') : error.text}</p>;
  if (step === 'form')
    return (
      <Dialog title={title} foot={<>{cancel}<Btn kind="primary" disabled={!to.trim()} onClick={look}>{L('Show the plan', 'Показать план')}</Btn></>}>
        <p>{L('The pack gets a repository of its own. Others install it whole and see its news', 'У пака появится свой репозиторий. Другие поставят его целиком и увидят обновления')}</p>
        <label className="label">{L('Repository on GitHub', 'Репозиторий на GitHub')}<span className="field"><input ref={field} value={to} onChange={e => setTo(e.target.value)} onKeyDown={e => e.key === 'Enter' && to.trim() && look()} placeholder={L(`owner/${p.id}`, `владелец/${p.id}`)} spellCheck={false} /></span></label>
        <div className="label">{L('Who reads it', 'Кто его видит')}
          <Segment label={L('Who reads it', 'Кто его видит')} value={hidden ? 'some' : 'all'} onChange={v => setHidden(v === 'some')} items={[['all', L('Everybody', 'Все')], ['some', L('Those I invite', 'Кого позову')]]} />
          <span className="dim plain">{L('For a repository the program creates. One that exists stays as it is', 'Для репозитория, который создаст программа. Существующий останется как есть')}</span>
        </div>
      </Dialog>
    );

  if (!plan)
    return (
      <Dialog title={title} wide foot={error && <>{cancel}{!known && <Btn onClick={() => (setStep('form'), setError(null))}>{L('Back', 'Назад')}</Btn>}<Btn kind="primary" onClick={look}>{L('Try again', 'Попробовать снова')}</Btn></>}>
        {refusal || <Wait>{L('Building the pack and looking at the repository…', 'Собираю пак и смотрю репозиторий…')}</Wait>}
      </Dialog>
    );

  // What was ticked stays in sight in a plan that came back, and can be unticked.
  const open = plan.findings.filter(f => !f.accepted || chosen.has(f.key));
  const left = open.filter(f => !chosen.has(f.key)).length;
  const sending = busy === 'packSend';
  const nothing = !plan.changes.length && !plan.blocked;
  // The address of a pack that is not marked yet, or a sending that broke off, is still to be written down.
  const settle = nothing && (!known || p.publish!.behind);
  const verb = settle ? L('Write it down', 'Записать') : plan.create ? L('Create and publish', 'Создать и опубликовать') : plan.empty ? L('Publish', 'Опубликовать') : L('Send', 'Отправить');
  return (
    <Dialog title={title} wide foot={<>
      <span className="grow dim">{sending ? L('Sending…', 'Отправляю…') : plan.stops.length ? L('Settle what stops it first', 'Сначала реши то, что мешает') : left ? L(`Look at the places below: ${left}`, `Осталось посмотреть мест: ${left}`) : ''}</span>
      {cancel}
      {!known && <Btn disabled={sending} onClick={() => setStep('form')}>{L('Back', 'Назад')}</Btn>}
      {plan.blocked && <Btn disabled={sending} busy={busy === 'packPlan'} onClick={look}>{L('Check again', 'Проверить снова')}</Btn>}
      {(!nothing || settle) && <Btn kind="primary" disabled={plan.stops.length > 0 || left > 0} busy={sending} onClick={send}>{verb}</Btn>}
    </>}>
      {grown && <p className="note" role="alert">{plan.stale ? L('Something has changed since you looked, so nothing was sent. This is the new plan', 'Пока ты смотрел, что-то изменилось, поэтому ничего не ушло. Это новый план') : L('Nothing was sent, something still stands in the way', 'Ничего не ушло: кое-что ещё мешает')}</p>}
      {refusal}
      <dl className="facts">
        <div><dt>{L('Repository', 'Репозиторий')}</dt><dd>{plan.create ? <span className="mono breaks">{sourceName(plan.page)}</span> : <Address page={plan.page} />}<div className="reader">{plan.readers}</div></dd></div>
        <div><dt>{L('Signed by', 'Подпись')}</dt><dd className="breaks">{plan.author.name} &lt;{plan.author.email}&gt;<div className="dim plain">{plan.signed}</div></dd></div>
        {plan.created.length > 0 && <div><dt>{L('New files', 'Новые файлы')}</dt><dd><span className="mono breaks">{plan.created.join(', ')}</span><div className="dim plain">{L('The program writes them to the library, edit them there', 'Программа положит их в библиотеку, правь их там')}</div></dd></div>}
      </dl>
      {nothing && <p>{L('The repository already holds this, nothing to send', 'В репозитории уже лежит то же самое, отправлять нечего')}</p>}
      {plan.stops.length > 0 && <Part title={L('What stops it', 'Что мешает')}>{plan.stops.map(x => <StopRow key={x.code + x.text} s={x} />)}{plan.foreign && <Foreign foreign={plan.foreign} />}</Part>}
      {open.length > 0 && <Part title={L('Look at these places', 'Посмотри эти места')} about={L('Correct the text in the library, or tick what may go out. The tick holds until the line changes, and the word whose a skill is – for good', 'Исправь текст в библиотеке или отметь то, что можно выпустить. Отметка действует, пока строка не изменится, а ответ, чей скилл, – насовсем')}>{open.map(f => <FindingLine key={f.key} f={f} on={chosen.has(f.key)} onChange={() => flip(f.key)} />)}</Part>}
      <Part title={skillsText(plan.skills.length)}>{plan.skills.map(x => <div className="row" key={x.name}><span className="grow"><b className="mono clip">{x.name}</b>{x.key !== x.name && <span className="dim clip">{L(`text of ${x.key}`, `текст ${x.key}`)}</span>}</span><span className="dim clip">{x.source ? sourceName(x.source) : x.doubt ? L(`yours or by ${sourceName(x.doubt)}`, `твой или от ${sourceName(x.doubt)}`) : x.unknown ? L('whose is unknown', 'чей, неизвестно') : L('yours', 'твой')}</span><span className="tag">{x.license === 'custom' ? L('own license', 'своя лицензия') : x.license ?? L('no license', 'без лицензии')}</span></div>)}</Part>
      <Files plan={plan} />
      {plan.notes.map(n => <p key={n} className="dim breaks">{n}</p>)}
    </Dialog>
  );
}

const Wait = ({ children }: { children: ReactNode }) => <p className="line wait-line" role="status"><span className="spin" />{children}</p>;
const Part = ({ title, about, children }: { title: string; about?: string; children: ReactNode }) => (
  <section><div className="section-head"><h2>{title}</h2></div>{about && <p className="dim part-about">{about}</p>}<div className="box">{children}</div></section>
);
// The first time every file is new. Later only what changes is worth reading, the rest is a click away.
function Files({ plan }: { plan: Plan }) {
  const [all, setAll] = useState(false);
  const change = new Map(plan.changes.map(c => [c.file, c.change]));
  const list = plan.empty || all ? [...new Set([...plan.files, ...change.keys()])].sort() : [...change.keys()];
  return (
    <section>
      <div className="section-head"><h2>{filesText(plan.files.length)}</h2>{!plan.empty && <><span className="dim">{L(`change: ${plan.changes.length}`, `меняется: ${plan.changes.length}`)}</span><span className="grow" /><Link onClick={() => setAll(!all)}>{all ? L('Only the changes', 'Только изменения') : L('Show all', 'Показать все')}</Link></>}</div>
      {list.length > 0 && <ul className="box paths">{list.map(f => <li key={f} className={change.has(f) ? '' : 'dim'}><i>{change.has(f) ? SIGN[change.get(f)!] : ''}</i>{f}</li>)}</ul>}
    </section>
  );
}

// Sends what is behind at once: the plan was agreed to with the publication. Whatever stops it opens the plan.
export function useSend() {
  const { ask, say, open } = useStore();
  return async (p: Pack) => {
    try {
      const { result, page, error } = await ask<Sending>('packUpdate', { id: p.id }, true);
      if (result === 'stopped') open(<PublishDialog p={p} />);
      else if (result === 'failed') say({ text: error!, bad: true });
      else say({ text: result === 'sent' ? L(`“${p.id}” – sent`, `«${p.id}» – отправлен`) : L('The repository already holds this', 'В репозитории уже лежит то же самое'), ...openPage(page) });
    } catch (e) {
      say({ text: (e as Error).message, bad: true });
    }
  };
}

// --- Saving the library

// What the person does about a pack that did not go.
function SendingRow({ x, done }: { x: Sending; done?: boolean }) {
  const { close, go } = useStore();
  const late = x.held;
  const open = x.job?.findings.filter(f => !f.accepted) ?? [];
  return <>
    <div className="row"><Icon n={late ? 'alert' : 'globe'} />
      <div className="grow breaks"><b className="mono">{x.pack}</b> <span className="dim">→ {sourceName(x.page)}</span><div className="dim">{x.result === 'same' ? L('the repository already holds this', 'в репозитории уже лежит то же самое') : x.lag.text || firstLine(x.job)}</div></div>
      {late ? <span className="tag wait">{done ? L('not sent', 'не ушёл') : L('stays', 'останется')}</span> : <span className="tag ok">{x.result === 'sent' ? L('sent', 'отправлен') : x.result === 'same' ? L('fresh', 'свежий') : L('will go', 'уйдёт')}</span>}</div>
    {late && <div className="inside">
      {x.error && <p className="error">{x.error}</p>}
      {x.job?.stops.map(s => <StopRow key={s.code + s.text} s={s} />)}
      {open.slice(0, 3).map(f => <FindingLine key={f.key} f={f} />)}
      {open.length > 3 && <p className="dim">{L(`and ${open.length - 3} more`, `и ещё ${open.length - 3}`)}</p>}
      <div><Btn kind="small" onClick={() => (close(), go('packs', x.pack, 'publish'))}>{L('Open the plan', 'Открыть план')}</Btn></div>
    </div>}
  </>;
}

function SaveDialog({ start }: { start?: Saving }) {
  const { ask, say, close, busy } = useStore();
  const [plan, setPlan] = useState<Saving | null>(start ?? null);
  const [done, setDone] = useState<Saving | null>(null);
  const [error, setError] = useState('');
  const [allowed, setAllowed] = useState(new Set<string>());
  const alive = useRef(true);
  const look = useCallback(() => {
    setError('');
    ask<Saving>('savePlan').then(r => alive.current && setPlan(r), e => alive.current && setError(e.message));
  }, [ask]);
  useEffect(() => {
    alive.current = true;
    if (!start) look();
    return () => void (alive.current = false);
  }, [look, start]);
  const save = async () => {
    setError('');
    try {
      const r = await ask<Saving>('save', { accept: [...allowed] }, true);
      const bad = r.unrecorded || r.packs.some(x => x.held);
      if (bad && alive.current) return setDone(r);
      say({ text: savedText(r), bad: Boolean(bad) });
      if (alive.current) close();
    } catch (e) {
      if (alive.current) setError((e as Error).message);
      else say({ text: (e as Error).message, bad: true });
    }
  };
  const saving = busy === 'save';
  const dirty = [...new Set((plan?.dirty ?? []).map(f => f.split('/').slice(0, 2).join('/')))];
  if (done)
    return (
      <Dialog title={L('The library is saved', 'Библиотека сохранена')} foot={<Btn kind="primary" onClick={close}>{L('Close', 'Закрыть')}</Btn>}>
        <p className="note">{done.unrecorded ?? L('Not every pack was sent. The next saving tries again', 'Ушли не все паки. Следующее сохранение попробует снова')}</p>
        <div className="box">{[...done.packs].sort((a, b) => +b.held - +a.held).map(x => <SendingRow key={x.pack} x={x} done />)}</div>
      </Dialog>
    );
  return (
    <Dialog title={L('Save the library', 'Сохранить библиотеку')} foot={<><span className="grow dim">{saving ? L('Saving and sending…', 'Сохраняю и отправляю…') : ''}</span><Btn kind="plain" onClick={close}>{L('Cancel', 'Отмена')}</Btn><Btn kind="primary" disabled={!plan} busy={saving} onClick={save}>{L('Save', 'Сохранить')}</Btn></>}>
      {error && <p className="error" role="alert">{error}</p>}
      {!plan && !error && <Wait>{L('Looking at what will be sent…', 'Смотрю, что уйдёт…')}</Wait>}
      {plan && <>
        <Part title={L('To the Git of the library', 'В Git библиотеки')}>
          {dirty.slice(0, 8).map(f => <div className="row mono" key={f}><span className="clip">{f}</span></div>)}
          {dirty.length > 8 && <div className="row dim">{L(`and ${dirty.length - 8} more`, `и ещё ${dirty.length - 8}`)}</div>}
          {!dirty.length && <div className="row dim">{plan.ahead ? L('What was saved goes to GitHub', 'Сохранённое уйдёт на GitHub') : L('Nothing new', 'Нового нет')}</div>}
        </Part>
        {plan.asks.length > 0 && <Part title={L('Not without your word', 'Без твоего слова не уйдут')} about={L('These files may hold keys. Ticked ones go to the repository of the library and to your other computers. To keep one here for good, add its line to .gitignore in the library', 'В этих файлах могут быть ключи. Отмеченные уйдут в репозиторий библиотеки и на другие твои компьютеры. Чтобы файл насовсем остался только здесь, добавь его строку в .gitignore библиотеки')}>
          {plan.asks.map(a => (
            <label className="row top" key={a.key}>
              <Check on={allowed.has(a.key)} label={L(`Save ${a.file}`, `Сохранить ${a.file}`)} onChange={() => setAllowed(old => flipped(old, a.key))} />
              <div className="grow breaks"><b className="mono">{a.file}</b><div className="dim">.gitignore: <span className="mono">{a.ignore}</span></div>{a.held && <div className="dim">{L('The repository has its earlier text, without a key. To take it out too: skl save in a terminal', 'В репозитории есть прежний текст, без ключа. Убрать и его: skl save в терминале')}</div>}</div>
            </label>
          ))}
        </Part>}
        {(plan.kept ?? []).length > 0 && <Part title={L('Files with keys that are already there', 'Файлы с ключами, которые уже там')} about={L('The repository of the library holds them since an earlier saving. How to take one out: skl save in a terminal', 'Репозиторий библиотеки хранит их с прежних сохранений. Как убрать: skl save в терминале')}>
          {plan.kept!.map(f => <div className="row mono" key={f}><span className="clip">{f}</span></div>)}
        </Part>}
        {plan.packs.length > 0 && <Part title={L('To the repositories of packs', 'В репозитории паков')}>{[...plan.packs].sort((a, b) => +a.held - +b.held).map(x => <SendingRow key={x.pack} x={x} />)}</Part>}
      </>}
    </Dialog>
  );
}
const savedText = (r: Saving) => {
  const sent = r.packs.filter(x => x.result === 'sent').map(x => x.pack);
  const late = r.packs.filter(x => x.held).map(x => x.pack);
  return [L('Saved', 'Сохранено'), r.asks.length && L(`waits for your word: ${r.asks.map(a => a.file).join(', ')}`, `ждёт твоего слова: ${r.asks.map(a => a.file).join(', ')}`), sent.length && L(`sent: ${sent.join(', ')}`, `ушли: ${sent.join(', ')}`), late.length && L(`not sent: ${late.join(', ')}`, `не ушли: ${late.join(', ')}`), r.unrecorded].filter(Boolean).join('. ');
};

// In its own repository the library is saved from here; inside a project that project's agent does it.
export function SaveLibrary() {
  const { s, act, ask, say, open, busy } = useStore();
  const git = s.library.git;
  if (!git) return null;
  // What becomes public is seen before the press. Without published packs there is nothing to ask about.
  const save = async () => {
    if (behind(s).length || git.asks.length) return open(<SaveDialog />);
    if (s.packs.some(p => p.publish)) {
      const plan = await ask<Saving>('savePlan').catch(() => null);
      if (!plan || plan.packs.length) return open(<SaveDialog start={plan ?? undefined} />);
    }
    act<Saving>('save', {}, savedText);
  };
  if (git.own) return <Btn kind="small" busy={busy === 'save'} onClick={save}>{L('Save', 'Сохранить')}</Btn>;
  const request = L(`Check and save the changes of the skill library in ${s.library.path} by the rules of the project ${git.project}.`, `Проверь и сохрани изменения библиотеки скиллов в ${s.library.path} по правилам проекта ${git.project}.`);
  return <Btn kind="small" onClick={() => navigator.clipboard.writeText(request).then(() => say({ text: L('Copied: paste it to your agent', 'Скопировано: вставь агенту') }))}>{L('Ask the agent', 'Просьба агенту')}</Btn>;
}
