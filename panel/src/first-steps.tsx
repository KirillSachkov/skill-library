// A library without projects: what to say to the agent next. The agent does the work, the panel shows the result.
import { L } from './i18n';
import { useStore } from './store';
import { Btn, Section } from './ui';

export function FirstSteps() {
  const { say } = useStore();
  const phrases: [string, string][] = [
    [L('Set up my skill library', 'Настрой библиотеку скиллов'), L('It connects your projects, sorts the skills you have and offers packs', 'Подключит проекты, разберёт скиллы, которые уже есть, и предложит паки')],
    [L('Add this project to the library', 'Подключи этот проект к библиотеке'), L('Say it in the project folder', 'Скажи это в папке проекта')],
    [L('Find a skill for release notes', 'Найди скилл для заметок о релизах'), L('It shows what it found and asks where to put it', 'Покажет находки и спросит, куда поставить')],
    [L('Create a skill for our releases', 'Создай скилл для наших релизов'), L('For one project, several or all of them', 'Для одного проекта, нескольких или всех')],
  ];
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => say({ text: L('Copied: paste it to your agent', 'Скопировано: вставь агенту') }));
  return (
    <Section title={L('Next: say it to your agent', 'Дальше: скажи агенту')}>
      <div className="box">
        {phrases.map(([text, about]) => <div className="row" key={text}><div className="grow"><b>{L(`“${text}”`, `«${text}»`)}</b><div className="dim two-lines">{about}</div></div><Btn kind="small" onClick={() => copy(text)}>{L('Copy', 'Скопировать')}</Btn></div>)}
      </div>
    </Section>
  );
}
