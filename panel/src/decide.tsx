// What waits for a person: a skill that a project changed, two versions in one place, a text to finish by hand.
import { useState, type ReactNode } from 'react';
import { call } from './api';
import { L, projects } from './i18n';
import { nameOf, places, type Problem } from './model';
import { useStore } from './store';
import type { Clash, Past, Patch, Row, Target } from './types';
import { Btn, Confirm, Diff, Icon, Key, Mark, Section } from './ui';

// The place has a text of its own: it goes to everybody, stays here as a version, or gives way to the library's.
const CHANGED = ['edited', 'clash', 'foreign', 'dropped-edited', 'only-here'];

// A skill the library does not have. Different texts: a button for each folder, the others go to the trash.
export const PAST = ['stranger', 'stranger-differs', 'aside', 'dead-link'];
export function PastSide({ place, x }: { place: string; x: Pick<Past, 'name' | 'code'> & Partial<Past> }) {
  const { s, act } = useStore();
  const inside = L(`${x.name} – in the library`, `${x.name} – в библиотеке`);
  const folders = (x.texts ?? []).length > 1 ? x.texts! : [undefined];
  if (x.code === 'dead-link') return <Btn kind="small" onClick={() => act('away', { target: place, name: x.name }, L('The link is taken away', 'Ссылка убрана'))}>{L('Take the link away', 'Убрать ссылку')}</Btn>;
  return <>
    {folders.map(from => {
      const text = from ? L(`Take from ${from}`, `Взять из ${from}`) : x.other ? L('This text for all', 'Этот текст для всех') : L('To the library', 'В библиотеку');
      return <Btn key={from ?? ''} kind="small" onClick={() => (x.other ? act('settle', { target: place, name: x.name, keep: 'all', from }, inside) : act('adopt', { target: place, name: x.name, from }, inside))}>{text}</Btn>;
    })}
    {x.other && <Btn kind="small" onClick={() => act('settle', { target: place, name: x.name, keep: 'library' }, inside)}>{L('Library text', 'Взять из библиотеки')}</Btn>}
    {place === 'global' && <Btn kind="small" title={L('The library will not ask about it any more', 'Библиотека больше не будет о нём спрашивать')} onClick={() => act('keep', { names: [x.name] }, L(`${x.name} – stays as it is`, `${x.name} – остаётся как есть`))}>{L('Leave', 'Оставить')}</Btn>}
    <Btn kind="small" title={L(`Waits in the trash for ${s.trashDays} days`, `${s.trashDays} дней полежит в корзине`)} onClick={() => act('away', { target: place, name: x.name }, L(`${x.name} – in the trash`, `${x.name} – в корзине`))}>{L('Take away', 'Убрать')}</Btn>
  </>;
}

export function Decide({ p }: { p: Problem }) {
  const { s, act, open, go } = useStore();
  const { target: t, row } = p;
  const settle = (keep: string) => act<{ clash?: Clash }>('settle', { target: t.id, name: row.name, keep }, r => (r.clash ? L('The same lines were changed on both sides: finish the text by hand', 'С двух сторон изменены одни и те же строки: закончи текст вручную') : L(`${row.name} – done`, `${row.name} – готово`)));
  const toggle = (item: string, on: boolean) => act('toggle', { target: t.id, item, on }, L('Written', 'Записано'));
  const changed = CHANGED.includes(row.code);
  // The skill is off the list here, so the choice of the library takes the copy away.
  const leaves = row.code === 'dropped-edited' || (row.code === 'only-here' && !row.ref);
  const waits = s.clashes.some(c => c.place === t.id && nameOf(c.key) === row.name);
  const isAll = t.id === 'global';
  const others = row.ref ? places(s, row.ref).filter(x => x.id !== t.id).length : 0;
  const back = (text: string) => <Btn kind="small" onClick={() => open(<Confirm title={L(`Replace ${row.name}?`, `Заменить ${row.name}?`)} ok={L('Replace', 'Заменить')} onOk={() => settle('library')}>{L(`The text from “${t.title}” will wait in the trash for ${s.trashDays} days.`, `Текст из «${t.title}» ${s.trashDays} дней полежит в корзине.`)}</Confirm>)}>{text}</Btn>;
  const away = <Btn kind="small" onClick={() => settle('library')}>{L('Take away from here', 'Убрать отсюда')}</Btn>;

  const about: ReactNode = changed && !waits
    ? <ul className="ways">
        <li><b>{L('For all', 'Для всех')}</b> – {others ? L(`goes to the library and to ${projects(others)} more`, `уйдёт в библиотеку и ещё в ${others} ${others === 1 ? 'место' : 'места'}`) : L('goes to the library', 'уйдёт в библиотеку')}</li>
        {!isAll && <li><b>{L('Only here', 'Только здесь')}</b> – {L('the project gets a version of its own, the common skill stays', 'у проекта будет своя версия, общий скилл не изменится')}</li>}
        <li><b>{leaves ? L('Take away', 'Убрать') : L('Library text', 'Вернуть из библиотеки')}</b> – {L('this text goes to the trash', 'этот текст уйдёт в корзину')}</li>
      </ul>
    : waits ? <div className="dim">{L('For all: both texts wait to be finished by hand. Or choose another way', 'Для всех: оба текста ждут, когда их закончат вручную. Или выбери другое')}</div>
    : row.rivals?.some(r => r.above) ? <div className="dim">{L('Agents take the global one. For a version of its own, switch the skill off globally and on in the projects that need it.', 'Агенты берут глобальный. Чтобы работала своя версия, выключи глобальный и включи скилл в нужных проектах.')}</div>
    : ['conflict', 'gone', 'missing', 'unlisted', 'needed', 'idle-minus', 'twin-differs', 'client-differs', 'doubled'].includes(row.code) ? null
    : row.advice && <div className="dim">{row.advice}</div>;

  return (
    <div className="decide">
      <div className="row top wrap">
        <Mark icon="alert" />
        <div className="grow"><b><Key id={row.ref ?? row.name} /></b> <span className="dim">{t.title}</span><div>{row.rivals ? L('Two versions of one skill', 'Две версии одного скилла') : row.state}</div>{about}</div>
        <div className="actions">
          {row.rivals?.filter(r => r.above || !row.rivals!.some(x => x.above)).map(r => <Btn key={r.ref} kind="small" onClick={() => settle(r.ref)}>{r.above ? L('Keep the global one', 'Оставить глобальный') : L(`Keep ${r.ref}`, `Оставить ${r.ref}`)}</Btn>)}
          {changed && <>
            {!waits && <Btn kind="small primary" onClick={() => settle('all')}>{L('For all', 'Для всех')}</Btn>}
            {!isAll && <Btn kind="small" onClick={() => settle('here')}>{L('Only here', 'Только здесь')}</Btn>}
            {back(leaves ? L('Take away', 'Убрать') : L('Library text', 'Вернуть из библиотеки'))}
          </>}
          {row.code === 'client-differs' && row.texts?.map(from => <Btn key={from} kind="small" onClick={() => (row.ref ? act('settle', { target: t.id, name: row.name, keep: 'all', from }, L('Written', 'Записано')) : act('adopt', { target: t.id, name: row.name, from }, L('Written', 'Записано')))}>{L(`Take from ${from}`, `Взять из ${from}`)}</Btn>)}
          {row.code === 'doubled' && <Btn kind="small" onClick={() => settle('library')}>{L('Take the copy away', 'Убрать копию')}</Btn>}
          {row.code === 'client-differs' && row.ref && back(L('Library text', 'Вернуть из библиотеки'))}
          {row.code === 'twin-differs' && away}
          {row.code === 'unlisted' && <><Btn kind="small" onClick={() => toggle(row.name, true)}>{L('Keep here', 'Оставить здесь')}</Btn>{away}</>}
          {row.code === 'gone' && <><Btn kind="small" onClick={() => toggle(row.ref!, false)}>{L('Not needed here', 'Здесь не нужен')}</Btn><Btn kind="small" onClick={() => settle('library')}>{L('Bring back', 'Вернуть')}</Btn></>}
          {row.code === 'missing' && <Btn kind="small" onClick={() => toggle(row.ref!, false)}>{L('Take off the list', 'Убрать из списка')}</Btn>}
          {row.code === 'flawed' && row.id && <Btn kind="small" onClick={() => go('skill', row.id!)}>{L('Open', 'Открыть')}</Btn>}
          {row.code === 'needed' && <>
            <Btn kind="small" onClick={() => toggle(`-${row.name}`, false)}>{L(`Bring ${row.name} back`, `Вернуть ${row.name}`)}</Btn>
            <Btn kind="small" onClick={() => toggle(row.by!, false)}>{L(`Remove ${row.by}`, `Убрать ${row.by}`)}</Btn>
          </>}
          {row.code === 'idle-minus' && <Btn kind="small" onClick={() => toggle(`-${row.name}`, false)}>{L('Clear', 'Убрать')}</Btn>}
        </div>
      </div>
      {(changed || ['client-differs', 'twin-differs'].includes(row.code)) && <Changes t={t} row={row} />}
    </div>
  );
}

// The difference is read only when a person opens it.
export function Changes({ t, row }: { t: Target; row: Row }) {
  const { say } = useStore();
  const [patch, setPatch] = useState<Patch[] | null>(null);
  const load = () => patch || call<{ patch: Patch[] }>('diff', { target: t.id, name: row.name }).then(r => setPatch(r.patch), e => say({ text: e.message, bad: true }));
  return (
    <details className="fold" onToggle={e => e.currentTarget.open && load()}>
      <summary className="row"><Icon n="next" /><span className="grow">{L('What has changed', 'Что изменено')}</span><span className="dim wide-only">{L('minus – library, plus – here', 'минус – библиотека, плюс – здесь')}</span></summary>
      <div className="inside">{!patch ? <span className="spin" /> : patch.length ? <Diff patch={patch} /> : <span className="dim">{L('The texts are the same', 'Тексты одинаковые')}</span>}</div>
    </details>
  );
}

// Both texts stand in one file between marks. A person or an agent finishes it, then the library takes it.
export function Clashes({ only, place }: { only?: string; place?: string | null }) {
  const { s, act, say, busy } = useStore();
  const list = s.clashes.filter(c => (!only || c.key === only) && (place === undefined || c.place === place));
  if (!list.length) return null;
  const ask = (c: Clash) => L(`Finish merging the skill ${c.key}: in ${c.path} (${c.files.join(', ')}) both texts stand between the marks <<<<<<< and >>>>>>>. Keep the sense of both, remove the marks, show me the result, then run: skl resolve ${c.key} --apply`, `Закончи слияние скилла ${c.key}: в ${c.path} (${c.files.join(', ')}) оба текста стоят между метками <<<<<<< и >>>>>>>. Сохрани смысл обоих, убери метки, покажи мне результат, затем выполни: skl resolve ${c.key} --apply`);
  return (
    <Section title={L('Finish by hand', 'Закончить вручную')}>
      <div className="box">
        {list.map(c => (
          <div className="row top wrap" key={c.key}>
            <Mark icon="edit" />
            <div className="grow"><b><Key id={c.key} /></b><div>{L('The same lines were changed in two texts. Both are in the file, between marks: keep what is needed and remove the marks.', 'Одни и те же строки изменены в двух текстах. Оба лежат в файле, между метками: оставь нужное и убери метки.')}</div><div className="mono dim breaks">{c.path}/{c.files.join(', ')}</div></div>
            <div className="actions">
              <Btn kind="small" onClick={() => navigator.clipboard.writeText(ask(c)).then(() => say({ text: L('Copied: paste it to your agent', 'Скопировано: вставь агенту') }))}>{L('Ask the agent', 'Просьба агенту')}</Btn>
              <Btn kind="small" onClick={() => act('open', { clash: c.key })}>{L('Open', 'Открыть')}</Btn>
              <Btn kind="small primary" busy={busy === 'resolve'} onClick={() => act('resolve', { key: c.key }, L(`${c.key} – in the library`, `${c.key} – в библиотеке`))}>{L('Done', 'Готово')}</Btn>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
