import { useEffect } from 'react';
import { PackDialog, Pick } from '../dialogs';
import { FlowSection, useFlow } from '../flow';
import { L, projects, skills as skillsText } from '../i18n';
import { isGlobal, news, packPlaces, sourceName } from '../model';
import { PublicTag, PublishDialog, useSend } from '../publish';
import { SkillRow } from '../skill-parts';
import { useStore } from '../store';
import type { Pack } from '../types';
import { Address, Btn, Confirm, Empty, IconBtn, Mark, Menu, Page, Section, Switch } from '../ui';

export function Packs() {
  const { s, path, go, open } = useStore();
  const pack = s.packs.find(p => p.id === path[1]);
  if (pack) return <PackPage p={pack} />;
  const fresh = (p: Pack) => Boolean(p.from) && news(s).some(u => u.id === p.from);
  const make = <Btn kind="primary" icon="plus" onClick={() => open(<PackDialog />)}>{L('New pack', 'Новый пак')}</Btn>;
  return (
    <Page title={L('Packs', 'Паки')} about={L('A set of skills installed with one switch', 'Набор скиллов, который ставится одним переключателем')} actions={make}>
      {!s.packs.length && <Empty icon="pack">{L('No packs yet', 'Паков пока нет')}</Empty>}
      <div className="cards">
        {s.packs.map(p => {
          const at = packPlaces(s, p.id);
          return (
            <article className="card" key={p.id}>
              <header><button className="cover title" onClick={() => go('packs', p.id)}>{p.id}</button><PublicTag p={p} />{fresh(p) && <span className="tag wait">{L('news', 'есть новое')}</span>}<span className="dim">{p.skills.length}</span></header>
              <p>{p.when}</p>
              <span className="mono dim two-lines">{p.skills.join(', ')}</span>
              <footer>{p.from && <><i>{L('Author', 'Автор')}</i><span className="clip">{sourceName(p.from)}</span></>}<i>{L('Installed', 'Стоит')}</i><span className={at.length ? 'clip' : 'dim'}>{at.some(t => t.id === 'global') ? L('global', 'глобально') : at.length === 1 ? at[0].title : at.length ? projects(at.length) : L('nowhere', 'нигде')}</span></footer>
            </article>
          );
        })}
      </div>
    </Page>
  );
}

function PackPage({ p }: { p: Pack }) {
  const { s, path, go, act, open } = useStore();
  const at = packPlaces(s, p.id);
  const { flow, error } = useFlow(p);
  const publish = () => open(<PublishDialog p={p} />);
  // The address …/publish comes from the tab in Herdr and from a saving that was stopped: it opens the plan at once.
  useEffect(() => {
    if (path[2] !== 'publish') return;
    history.replaceState(null, '', `#/packs/${encodeURIComponent(p.id)}`);
    publish();
  }, [path]);
  const everywhere = at.some(t => t.id === 'global');
  const add = () => open(<Pick title={L(`Add to “${p.id}”`, `Добавить в «${p.id}»`)} ok={L('Add', 'Добавить')} options={s.skills.filter(x => !p.skills.includes(x.id)).map(x => ({ id: x.id, title: x.id, about: x.caption, mono: true }))} onOk={ids => act('packSkills', { id: p.id, add: ids }, L('Written', 'Записано'))} />);
  const drop = (unpack: boolean) => act('packDelete', { id: p.id, unpack }, L(`Pack “${p.id}” deleted`, `Пак «${p.id}» удалён`)).then(ok => ok && go('packs'));
  // What was sent does not go with the pack.
  const stays = p.publish?.sent && <p>{L('What was sent stays in the repository for everybody who can open it. Not needed – delete it yourself on its page:', 'Отправленное останется в репозитории, его увидит каждый, кому он открыт. Не нужен – удали его сам на его странице:')} <Address page={p.publish.page} /></p>;
  const remove = () => open(at.length
    ? <Confirm title={L(`Delete the pack “${p.id}”?`, `Удалить пак «${p.id}»?`)} danger ok={L('Delete with its skills', 'Удалить со скиллами')} other={[L('Keep the skills', 'Оставить скиллы'), () => drop(true)]} onOk={() => drop(false)}>{L('It stands in: ', 'Стоит: ')}{at.map(t => t.title).join(', ')}.{stays}</Confirm>
    : <Confirm title={L(`Delete the pack “${p.id}”?`, `Удалить пак «${p.id}»?`)} danger ok={L('Delete', 'Удалить')} onOk={() => drop(false)}>{L('The skills stay in the library.', 'Скиллы останутся в библиотеке.')}{stays}</Confirm>);
  const stop = () => open(
    <Confirm title={L(`Stop publishing “${p.id}”?`, `Снять «${p.id}» с публикации?`)} danger ok={L('Stop publishing', 'Снять с публикации')} onOk={() => act('packOff', { id: p.id }, L(`“${p.id}” is no longer published`, `«${p.id}» больше не публикуется`))}>
      <p>{L('The program stops sending the pack. The repository stays with everything that was sent, and those who can open it still see it:', 'Программа перестанет отправлять пак. Репозиторий останется со всем, что в него ушло, и открыт он будет тем же людям:')} <Address page={p.publish!.page} /></p>
      <p>{L('Not needed – delete it yourself on its page.', 'Не нужен – удали его сам на его странице.')}</p>
    </Confirm>);
  const linked = flow?.order === false;
  const scheme = <FlowSection p={p} flow={flow} error={error} />;
  const skillList = (
    <Section title={skillsText(p.skills.length)}>
      <div className="box">
        {p.skills.map(ref => {
          const x = s.skills.find(y => y.id === ref);
          const out = <IconBtn icon="x" label={L(`Take ${ref} out of the pack`, `Убрать ${ref} из пака`)} onClick={() => act('packSkills', { id: p.id, drop: [ref] }, L('Written', 'Записано'))} />;
          return x ? <SkillRow key={ref} x={x} side={<>{isGlobal(s, ref) && !everywhere && <span className="dim wide-only">{L('already global', 'уже глобально')}</span>}{out}</>} /> : <div className="row" key={ref}><b className="mono grow">{ref}</b>{out}</div>;
        })}
      </div>
    </Section>
  );
  return (
    <Page title={p.id} about={p.when} back={{ label: L('Packs', 'Паки'), onClick: () => go('packs') }}
      actions={<><Btn kind="primary" icon="plus" onClick={add}>{L('Add skills', 'Добавить скиллы')}</Btn><Menu label={L('Actions', 'Действия')} items={[{ icon: 'edit', text: L('Name and purpose', 'Имя и назначение'), run: () => open(<PackDialog pack={p} />) }, p.publish ? { icon: 'globe', text: L('Stop publishing', 'Снять с публикации'), run: stop } : { icon: 'globe', text: L('Publish', 'Опубликовать'), run: publish }, null, { icon: 'trash', text: L('Delete', 'Удалить'), danger: true, run: remove }]} /></>}>
      <Origin p={p} publish={publish} />
      <div className="split list-first">
        <div className="stack">
          {/* An order is what the pack is about, links only add to the list. */}
          {!linked && scheme}
          {skillList}
          {linked && scheme}
        </div>
        <aside className="stack">
          <Section title={L('Where it stands', 'Где стоит')}>
            <div className="box tight">
              {s.targets.map(t => {
                const above = everywhere && t.id !== 'global' && !t.flat;
                return <label className="row" key={t.id}><b className="grow clip">{t.title}</b><Switch on={above || t.packs.includes(p.id)} disabled={above && !t.packs.includes(p.id)} label={`${p.id} – ${t.title}`} onChange={on => act('toggle', { target: t.id, item: `pack:${p.id}`, on }, L(`“${p.id}” – written`, `«${p.id}» – записано`))} /></label>;
              })}
            </div>
          </Section>
        </aside>
      </div>
    </Page>
  );
}

// Where the pack lives besides this library: its own public repository, or the one of its author.
function Origin({ p, publish }: { p: Pack; publish: () => void }) {
  const { s, go, busy } = useStore();
  const send = useSend();
  if (p.publish) {
    const { page, sent, behind, broken, text } = p.publish;
    return (
      <div className="box"><div className="row wrap public"><Mark icon="globe" />
        <div className="grow"><div className="names"><Address page={page} /><PublicTag p={p} /></div>
          <div className="dim breaks">{!behind ? L('The repository holds the same as the library', 'В репозитории то же, что в библиотеке') : broken && sent ? L('The last sending broke off. Repeat it, that is safe', 'Прошлая отправка оборвалась. Повтори, это безопасно') : <>{L('Not sent yet', 'Ещё не отправлено')}: {text}</>}</div></div>
        {behind && <div className="actions"><Btn kind="small" onClick={publish}>{L('What will go', 'Что уйдёт')}</Btn><Btn kind="small primary" busy={busy === 'packUpdate'} onClick={() => (sent ? send(p) : publish())}>{sent ? L('Update', 'Обновить') : L('Publish', 'Опубликовать')}</Btn></div>}
      </div></div>
    );
  }
  if (p.from) {
    const source = s.sources.find(x => x.id === p.from);
    const fresh = news(s).some(u => u.id === p.from);
    return (
      <div className="box"><div className="row wrap public"><Mark icon="source" />
        <div className="grow"><div className="names"><Address page={p.page ?? p.from} />{fresh && <span className="tag wait">{L('news', 'есть новое')}</span>}</div>
          <div className="dim">{L('The author keeps this pack. Its updates change nothing until you accept them', 'Пак ведёт автор. Его обновления ничего не меняют, пока не примешь')}{source && <> · <span className="mono">{source.commit}</span></>}</div></div>
        {fresh && <div className="actions"><Btn kind="small primary" onClick={() => go('skills', 'updates')}>{L('Look', 'Посмотреть')}</Btn></div>}
      </div></div>
    );
  }
  return (
    <div className="box"><div className="row wrap public"><Mark icon="pack" />
      <div className="grow"><b>{L('Only in your library', 'Только в твоей библиотеке')}</b><div className="dim">{L('Publish it, and others install the whole pack from its own repository', 'Опубликуй, и другие поставят пак целиком из его репозитория')}</div></div>
      <div className="actions"><Btn kind="small" icon="globe" onClick={publish}>{L('Publish', 'Опубликовать')}</Btn></div>
    </div></div>
  );
}
