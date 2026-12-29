// Text that somebody else wrote, made safe to show, and passwords that stand in an address.
// The one place for both: the command line prints through printable() and json(), the panel and the tab answer through json(),
// so a description, a file name or an answer of a server cannot command the terminal, turn a line around or carry a password out.
import { fail } from './errors.mjs';
import { looksRandom, tokensIn } from './keys.mjs';
import { L } from './lang.mjs';

// --- Characters

const code = c => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
// What turns the text around, hides in it or commands the terminal comes out as a code, [U+202E]. The joiners of emoji and of some scripts stay.
export const visible = text => String(text).replace(/(?![\t\u200C\u200D])[\p{Cc}\p{Cf}]/gu, c => `[U+${code(c)}]`);
// Several lines for the terminal.
export const printable = text => withoutPasswords(String(text).replaceAll('\r\n', '\n').split('\n').map(visible).join('\n'));
// The same characters in an answer for a program are written as JSON writes them, so nothing of the text is lost.
const escaped = c => [...Array(c.length)].map((_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, '0')}`).join('');
// Addresses are also keys there: news stand under the repository they came from.
const guarded = (_, value) => {
  if (typeof value === 'string') return withoutPasswords(value);
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).some(k => k.includes('://'))) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [withoutPasswords(k), v]));
};
export const json = (data, space) => JSON.stringify(data, guarded, space).replace(/(?!\n)[\p{Cc}\p{Cf}]/gu, escaped);

// --- A password inside an address: https://name:password@host/…, a token in place of the name, ?token=…

const WITH_NAME = /([a-z][a-z0-9+.-]*:\/\/)([^\s/@"'`<>]*(?:@[^\s/@"'`<>]*)*)@/gi;
const IN_QUERY = /([a-z][a-z0-9+.-]*:\/\/[^\s"'`<>]*[?&;](?:[\w.-]*[_.-])?(?:token|(?:api|access)?key|secret|passw(?:or)?d|pwd|auth|sig(?:nature)?)=)([^\s&"'`<>]+)/gi;
// A plain name is allowed: git@host, and services that put the name of the organization there. A token stands in its place too, and that one is refused.
export const isSecretName = name => tokensIn(name).length > 0 || (name.length >= 16 && looksRandom(name));
const looksSecret = name => /:|%3a/i.test(name) || isSecretName(name);
export const withoutPasswords = text =>
  text.replace(WITH_NAME, (all, scheme, name) => (looksSecret(name) ? `${scheme}***@` : all)).replace(IN_QUERY, '$1***');

// Whether this is the address a person or a window has named: they have seen it with the password hidden, and name it so.
export const isCalled = (address, said) => address === said || withoutPasswords(address) === said;
// The same address without the name, the password and what follows the path: what a person can write instead.
export const withoutUser = address => (holdsPassword(address) ? address.replace(WITH_NAME, '$1').replace(/^([^\s/@:]+:[^\s/]+@)/, '').replace(/:\/\/[^\s@]*@/, '://').replace(/[?;].*$/, '') : address);

const found = text => {
  let there = false;
  text.replace(WITH_NAME, (all, _, name) => ((there ||= looksSecret(name)), all));
  // user:password@host without a scheme, and a password with a slash, after which the address no longer looks like one.
  return there || new RegExp(IN_QUERY.source, 'i').test(text) || /^[^\s/@:]+:[^\s/@]+@/.test(text) || /:\/\/(?!\[)[^\s/@]*:(?!\d*(\/|$))[^\s@]*@/.test(text);
};
export const holdsPassword = text => found(String(text).trim());
// Whoever reads an address a person has typed asks here first. The refusal does not repeat the password.
export function refusePassword(text) {
  if (holdsPassword(text))
    fail(
      L(
        'The address holds a password or a token. It would be written into the library and into what you publish. Name the address without it and let Git keep the password: git config --global credential.helper, or gh auth login for GitHub',
        'В адресе стоит пароль или токен. Он записался бы в библиотеку и в то, что ты публикуешь. Назови адрес без него, а пароль пусть хранит Git: git config --global credential.helper, для GitHub – gh auth login',
      ),
      'password',
    );
}

// Names of files in one line, the first ones when there are many.
export const named = (list, n = 8) => `${list.slice(0, n).map(visible).join(', ')}${list.length > n ? L(` and ${list.length - n} more`, ` и ещё ${list.length - n}`) : ''}`;
