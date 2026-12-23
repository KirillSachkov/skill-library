// Язык сообщений: SKILLS_LANG, затем lang в skills.json, затем язык системы. Есть en и ru, для остальных – en.
const known = value => ['en', 'ru'].includes(value);
const system =
  process.env.LC_ALL ||
  process.env.LC_MESSAGES ||
  process.env.LANG ||
  Intl.DateTimeFormat().resolvedOptions().locale;
const forced = known(process.env.SKILLS_LANG);
let current = forced ? process.env.SKILLS_LANG : /^ru\b|^ru_/i.test(system) ? 'ru' : 'en';

export const lang = () => current;
export const setLang = value => {
  if (value === undefined) return;
  if (!known(value))
    throw new Error(
      L(
        `skills.json: lang is "en" or "ru", not ${JSON.stringify(value)}`,
        `skills.json: lang – "en" или "ru", а не ${JSON.stringify(value)}`,
      ),
    );
  if (!forced) current = value;
};
// Обе версии стоят рядом, чтобы их правили вместе.
export const L = (en, ru) => (current === 'ru' ? ru : en);
