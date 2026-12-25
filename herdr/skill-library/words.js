// Both languages stand side by side, as in the program itself.
import place from './place.js';

let now = place.lang;
// Tells whether the language is another one now.
export const speak = lang => {
  const before = now;
  now = lang === 'ru' ? 'ru' : 'en';
  return now !== before;
};
export const L = (en, ru) => (now === 'ru' ? ru : en);
// 1 skill, 2 skills; 1 скилл, 2 скилла, 5 скиллов.
export const count = (n, [one, many], [ru1, ru2, ru5]) => {
  const d = n % 10;
  const teen = n % 100 > 10 && n % 100 < 20;
  return `${n} ${now === 'ru' ? (teen || d === 0 || d > 4 ? ru5 : d === 1 ? ru1 : ru2) : n === 1 ? one : many}`;
};
