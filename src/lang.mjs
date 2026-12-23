// Message language: SKL_LANG, then lang on this device, then lang in skills.json, then the system.
// English and Russian are complete; every other system language gets English.
const known = value => ['en', 'ru'].includes(value);
const system =
  process.env.LC_ALL ||
  process.env.LC_MESSAGES ||
  process.env.LANG ||
  Intl.DateTimeFormat().resolvedOptions().locale;
const forced = known(process.env.SKL_LANG);
let current = forced ? process.env.SKL_LANG : /^ru\b|^ru_/i.test(system) ? 'ru' : 'en';

export const lang = () => current;
export const setLang = value => {
  if (value === undefined) return;
  if (!known(value))
    throw new Error(
      L(
        `lang is "en" or "ru", not ${JSON.stringify(value)}`,
        `lang – "en" или "ru", а не ${JSON.stringify(value)}`,
      ),
    );
  if (!forced) current = value;
};
// Both versions stand side by side so that they are edited together.
export const L = (en, ru) => (current === 'ru' ? ru : en);

// 1 skill, 2 skills; 1 скилл, 2 скилла, 5 скиллов.
export const count = (n, [one, many], [ru1, ru2, ru5]) => {
  const d = n % 10;
  const teen = n % 100 > 10 && n % 100 < 20;
  return `${n} ${current === 'ru' ? (teen || d === 0 || d > 4 ? ru5 : d === 1 ? ru1 : ru2) : n === 1 ? one : many}`;
};
