import { PackDialog, Pick } from '../dialogs';
import { L, projects, skills as skillsText } from '../i18n';
import { isGlobal, isLibrary, managed, nameOf, packPlaces } from '../model';
import { SkillRow } from '../skill-parts';
import { useStore } from '../store';
import type { Pack } from '../types';
import { Btn, Confirm, Empty, IconBtn, Menu, Page, Section, Switch } from '../ui';

export function Packs() {
  const { s, path, go, open } = useStore();
  const pack = s.packs.find(p => p.id === path[1]);
  if (pack) return <PackPage p={pack} />;
  const make = <Btn kind="primary" icon="plus" onClick={() => open(<PackDialog />)}>{L('New pack', 'Новый пак')}</Btn>;
  return (
    <Page title={L('Packs', 'Паки')} about={L('A set of skills installed with one switch', 'Набор скиллов, который ставится одним переключателем')} actions={make}>
      {!s.packs.length && <Empty icon="pack">{L('No packs yet', 'Паков пока нет')}</Empty>}
      <div className="cards">
        {s.packs.map(p => {
          const at = packPlaces(s, p.id);
          return (
            <article className="card" key={p.id}>
              <header><button className="cover title" onClick={() => go('packs', p.id)}>{p.title}</button><span className="dim">{p.skills.length}</span></header>
              <p>{p.when}</p>
              <span className="mono dim two-lines">{p.skills.map(nameOf).join(', ')}</span>
              <footer><span className={at.length ? 'clip' : 'dim'}>{at.some(t => t.id === 'global') ? L('Everywhere', 'Везде') : at.length === 1 ? at[0].title : at.length ? projects(at.length) : L('Not installed', 'Не стоит')}</span></footer>
            </article>
          );
        })}
      </div>
    </Page>
  );
}

function PackPage({ p }: { p: Pack }) {
  const { s, go, act, open } = useStore();
  const at = packPlaces(s, p.id);
  const everywhere = at.some(t => t.id === 'global');
  const add = () => open(<Pick title={L(`Add to “${p.title}”`, `Добавить в «${p.title}»`)} ok={L('Add', 'Добавить')} options={s.skills.filter(x => isLibrary(x) && !p.skills.includes(x.id)).map(x => ({ id: x.id, title: x.name, about: x.caption, mono: true }))} onOk={ids => act('packSkills', { id: p.id, add: ids }, L('Written', 'Записано'))} />);
  const drop = (unpack: boolean) => act('packDelete', { id: p.id, unpack }, L(`Pack “${p.title}” deleted`, `Пак «${p.title}» удалён`)).then(ok => ok && go('packs'));
  const remove = () => open(at.length
    ? <Confirm title={L(`Delete the pack “${p.title}”?`, `Удалить пак «${p.title}»?`)} danger ok={L('Delete with its skills', 'Удалить со скиллами')} other={[L('Keep the skills', 'Оставить скиллы'), () => drop(true)]} onOk={() => drop(false)}>{L('It stands in: ', 'Стоит: ')}{at.map(t => t.title).join(', ')}.</Confirm>
    : <Confirm title={L(`Delete the pack “${p.title}”?`, `Удалить пак «${p.title}»?`)} danger ok={L('Delete', 'Удалить')} onOk={() => drop(false)}>{L('The skills stay in the library.', 'Скиллы останутся в библиотеке.')}</Confirm>);
  return (
    <Page title={p.title} about={p.when} back={{ label: L('Packs', 'Паки'), onClick: () => go('packs') }}
      actions={<><Btn kind="primary" icon="plus" onClick={add}>{L('Add skills', 'Добавить скиллы')}</Btn><Menu label={L('Actions', 'Действия')} items={[{ icon: 'edit', text: L('Name and purpose', 'Название и назначение'), run: () => open(<PackDialog pack={p} />) }, { icon: 'trash', text: L('Delete', 'Удалить'), danger: true, run: remove }]} /></>}>
      <div className="split">
        <Section title={skillsText(p.skills.length)}>
          <div className="box">
            {p.skills.map(ref => {
              const x = s.skills.find(y => y.id === ref);
              const out = <IconBtn icon="x" label={L(`Take ${nameOf(ref)} out of the pack`, `Убрать ${nameOf(ref)} из пака`)} onClick={() => act('packSkills', { id: p.id, drop: [ref] }, L('Written', 'Записано'))} />;
              return x ? <SkillRow key={ref} x={x} side={<>{isGlobal(s, ref) && !everywhere && <span className="dim wide-only">{L('already everywhere', 'уже везде')}</span>}{out}</>} /> : <div className="row" key={ref}><b className="mono grow">{nameOf(ref)}</b>{out}</div>;
            })}
          </div>
        </Section>
        <Section title={L('Where it stands', 'Где стоит')}>
          <div className="box tight">
            {managed(s).map(t => {
              const above = everywhere && t.id !== 'global';
              return <label className="row" key={t.id}><b className="grow clip">{t.title}</b><Switch on={above || t.use.includes(p.id)} disabled={above && !t.use.includes(p.id)} label={`${p.title} – ${t.title}`} onChange={on => act('toggle', { target: t.id, item: p.id, on }, L(`“${p.title}” – written`, `«${p.title}» – записано`))} /></label>;
            })}
          </div>
        </Section>
      </div>
    </Page>
  );
}
