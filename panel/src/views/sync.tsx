import { useState } from 'react';
import { ago, changes, L } from '../i18n';
import { globalOf, pending, problems, type Pending, type Problem } from '../model';
import { useStore } from '../store';
import { Btn, Check, Confirm, Empty, Mark, Page, Section } from '../ui';

const why = (p: Pending) => p.kind === 'new' ? L('new', 'новый') : p.kind === 'gone' ? (p.row.code.startsWith('twin') ? L('now stands in all projects', 'теперь стоит во всех проектах') : L('not needed any more', 'больше не нужен')) : p.row.state;

export function Sync() {
  const { s, go, act, busy, say } = useStore();
  const [off, setOff] = useState(new Set<string>());
  const list = pending(s);
  const chosen = list.filter(p => !off.has(p.key));
  const stuck = problems(s);
  const byTarget = Map.groupBy(list, p => p.target);
  const flip = (keys: string[]) => {
    const next = new Set(off);
    const all = keys.every(k => !off.has(k));
    keys.forEach(k => (all ? next.add(k) : next.delete(k)));
    setOff(next);
  };
  const run = async () => {
    const answer = await act<{ done?: number; stale?: string[]; projects?: string[] }>('sync', { rows: chosen.map(p => ({ target: p.target.id, name: p.row.name, fp: p.row.fp })) });
    if (!answer) return;
    if (answer.stale) return say({ text: L(`Something changed meanwhile: ${answer.stale.join(', ')}. The list is fresh now`, `Пока окно было открыто, изменилось: ${answer.stale.join(', ')}. Список обновлён`), bad: true });
    setOff(new Set());
    say({ text: L(`Done: ${changes(answer.done!)}. The agents see it in a new chat`, `Готово: ${changes(answer.done!)}. Агенты увидят их в новом чате`) });
  };
  const last = s.log.find(e => e.canUndo);
  const unsaved = s.targets.filter(t => t.manage && t.git?.dirty);
  const request = L(`Check and save the changes of skills in ${unsaved.map(t => t.path).join(', ')} by the rules of each project.`, `Проверь и сохрани изменения скиллов в ${unsaved.map(t => t.path).join(', ')} по правилам каждого проекта.`);
  return (
    <Page title={L('Sync', 'Синхронизация')} about={L('Folders change only here', 'Папки меняются только здесь')}
      actions={list.length > 0 && <Btn kind="primary" icon="sync" busy={busy === 'sync'} disabled={!chosen.length} onClick={run}>{L('Sync', 'Синхронизировать')} {chosen.length || ''}</Btn>}>
      {stuck.length > 0 && <Section title={L('Decide', 'Реши')}><div className="box">{stuck.map(p => <Decide key={p.target.id + p.row.name} p={p} />)}</div></Section>}
      {!list.length && !stuck.length && <Empty>{L('Folders match the library', 'Папки совпадают с библиотекой')}</Empty>}
      {[...byTarget].map(([t, rows]) => {
        const keys = rows.map(p => p.key);
        const on = keys.filter(k => !off.has(k)).length;
        return (
          <div className="box" key={t.id}>
            <label className="row group"><Check on={on === keys.length} some={on > 0} label={t.title} onChange={() => flip(keys)} /><b className="grow clip">{t.title}</b><span className="dim nowrap">{changes(rows.length)}</span></label>
            {rows.map(p => (
              <label className="row" key={p.key}><Check on={!off.has(p.key)} label={p.row.name} onChange={() => flip([p.key])} />
                <span className={`sign ${p.kind}`}>{p.kind === 'new' ? '+' : p.kind === 'gone' ? '–' : '↑'}</span><b className="mono grow clip">{p.row.name}</b><span className="dim right two-lines">{why(p)}</span></label>
            ))}
          </div>
        );
      })}
      {last && !list.length && <div className="line dim"><span>{L('Last decision', 'Последнее решение')}: {last.what} {last.detail}, {ago(last.at)}</span><button className="link" onClick={() => act('undo', { id: last.id }, L('Undone', 'Возвращено'))}>{L('Undo', 'Вернуть')}</button></div>}
      {unsaved.length > 0 && <Section title={L('Not saved in the projects’ Git', 'Не сохранено в Git проектов')} side={<button className="link" onClick={() => navigator.clipboard.writeText(request).then(() => say({ text: L('Copied: paste it to your agent', 'Скопировано: вставь агенту') }))}>{L('Ask the agent', 'Просьба агенту')}</button>}>
        <div className="box">{unsaved.map(t => <button className="row" key={t.id} onClick={() => go('projects', t.id)}><Mark icon="folder" /><span className="grow"><b className="clip">{t.title}</b><span className="mono dim clip">{t.path}</span></span></button>)}</div>
      </Section>}
    </Page>
  );
}

const TWO = new Set(['edited', 'client-differs', 'dropped-edited', 'foreign']);
export function Decide({ p }: { p: Problem }) {
  const { s, act, open, go } = useStore();
  const { target: t, row } = p;
  const settle = (keep: string) => act('settle', { target: t.id, name: row.name, keep }, L(`${row.name} – settled`, `${row.name} – решено`));
  const own = row.ref?.startsWith('own/');
  return (
    <div className="row top wrap">
      <Mark icon="alert" />
      <div className="grow"><b className="mono">{row.name}</b> <span className="dim">{t.title}</span><div>{row.rivals ? L('Two different skills with one name', 'Два разных скилла с одним именем') : row.state}</div>{!TWO.has(row.code) && !row.rivals && row.advice && <div className="dim">{row.advice}</div>}</div>
      <div className="actions">
        {row.rivals?.map(r => <Btn key={r.ref} kind="small" onClick={() => settle(r.ref)}>{r.ref.startsWith('own/') ? L('Keep mine', 'Оставить свой') : L(`Keep ${r.ref.split('@')[0]}`, `Оставить ${r.ref.split('@')[0]}`)}{r.above ? L(' (from above)', ' (общий)') : ''}</Btn>)}
        {TWO.has(row.code) && <>
          <Btn kind="small" onClick={() => settle('mine')}>{row.code === 'foreign' ? L('Keep the project’s', 'Оставить свой') : own && t.id !== globalOf(s).id ? L('Take the edit into the library', 'Забрать правку в библиотеку') : L('Keep the edited one', 'Оставить с правкой')}</Btn>
          <Btn kind="small" onClick={() => open(<Confirm title={L(`Replace ${row.name}?`, `Заменить ${row.name}?`)} ok={L('Replace', 'Заменить')} onOk={() => settle('library')}>{L('The present copy will wait in the trash for 30 days.', 'Нынешняя копия 30 дней полежит в корзине.')}</Confirm>)}>{row.code === 'dropped-edited' ? L('Remove', 'Убрать') : L('Take from the library', 'Взять из библиотеки')}</Btn>
        </>}
        {row.id && !row.rivals && !TWO.has(row.code) && s.skills.some(x => x.id === row.id) && <Btn kind="small" onClick={() => go('skill', row.id!)}>{L('Open', 'Открыть')}</Btn>}
        {row.code === 'needed' && <>
          <Btn kind="small" onClick={() => act('toggle', { target: t.id, item: `-${row.name}`, on: false }, L('Written', 'Записано'))}>{L(`Bring ${row.name} back`, `Вернуть ${row.name}`)}</Btn>
          <Btn kind="small" onClick={() => act('toggle', { target: t.id, item: row.by, on: false }, L('Written', 'Записано'))}>{L(`Remove ${row.by}`, `Убрать ${row.by}`)}</Btn>
        </>}
        {['unlisted', 'twin-differs'].includes(row.code) && <Btn kind="small" onClick={() => settle('library')}>{L('To the trash', 'Убрать в корзину')}</Btn>}
        {row.code === 'idle-minus' && <Btn kind="small" onClick={() => act('toggle', { target: t.id, item: `-${row.name}`, on: false }, L('Written', 'Записано'))}>{L('Clear', 'Убрать')}</Btn>}
      </div>
    </div>
  );
}
