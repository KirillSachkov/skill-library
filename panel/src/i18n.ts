// Both languages stand side by side, as in the program.
let current: 'en' | 'ru' = navigator.language.startsWith('ru') ? 'ru' : 'en';
export const setLang = (lang: 'en' | 'ru') => {
  current = lang;
  document.documentElement.lang = lang;
};
export const L = (en: string, ru: string) => (current === 'ru' ? ru : en);
export const num = (n: number) => n.toLocaleString(current === 'ru' ? 'ru-RU' : 'en-US');

type Forms = [one: string, many: string, ru1: string, ru2: string, ru5: string];
export function word(n: number, [one, many, ru1, ru2, ru5]: Forms) {
  if (current !== 'ru') return n === 1 ? one : many;
  const d = n % 10;
  if (n % 100 > 10 && n % 100 < 20) return ru5;
  return d === 1 ? ru1 : d > 1 && d < 5 ? ru2 : ru5;
}
const count = (n: number, forms: Forms) => `${num(n)} ${word(n, forms)}`;
export const SKILLS: Forms = ['skill', 'skills', 'скилл', 'скилла', 'скиллов'];
export const PACKS: Forms = ['pack', 'packs', 'пак', 'пака', 'паков'];
export const PROJECTS: Forms = ['project', 'projects', 'проект', 'проекта', 'проектов'];
export const TAKEN: Forms = ['from authors', 'from authors', 'от авторов', 'от авторов', 'от авторов'];
export const skills = (n: number) => count(n, SKILLS);
export const projects = (n: number) => count(n, PROJECTS);
export const changes = (n: number) => count(n, ['change', 'changes', 'изменение', 'изменения', 'изменений']);
export const loads = (n: number) => count(n, ['load', 'loads', 'загрузка', 'загрузки', 'загрузок']);
export const files = (n: number) => count(n, ['file', 'files', 'файл', 'файла', 'файлов']);

const DAY = 86400000;
export function ago(time: string | number) {
  const at = new Date(time);
  const minutes = Math.round((Date.now() - +at) / 60000);
  if (minutes < 1) return L('just now', 'только что');
  if (minutes < 60) return L(`${minutes} min ago`, `${minutes} мин назад`);
  const clock = at.toLocaleTimeString(current === 'ru' ? 'ru-RU' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  if (at.toDateString() === new Date().toDateString()) return clock;
  if (at.toDateString() === new Date(Date.now() - DAY).toDateString()) return L(`yesterday, ${clock}`, `вчера, ${clock}`);
  return at.toLocaleDateString(current === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'short' });
}
export function day(time: number) {
  const days = Math.floor((Date.now() - time) / DAY);
  return days < 1 ? L('today', 'сегодня') : count(days, ['day ago', 'days ago', 'день назад', 'дня назад', 'дней назад']);
}
