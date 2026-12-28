import { setLang } from './i18n';

// The key comes in the address the command opens, before the page that was asked for, and stays in this tab only.
const [, fromAddress, page = ''] = location.hash.match(/^#key=([\w-]+)(?:\/(.*))?$/) ?? [];
if (fromAddress) {
  sessionStorage.setItem('skl-key', fromAddress);
  history.replaceState(null, '', `${location.pathname}#/${page}`);
}
const key = () => sessionStorage.getItem('skl-key') ?? '';

export class NoKey extends Error {}

export async function call<T = Record<string, never>>(action: string, data: object = {}): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch('/api/do', { method: 'POST', headers: { 'content-type': 'application/json', 'x-skl-key': key() }, body: JSON.stringify({ action, ...data }) });
  } catch {
    throw new NoKey('stopped');
  }
  if (answer.status === 401) throw new NoKey('key');
  const body = await answer.json();
  // A page without a state yet learns the language here.
  if (!answer.ok && body.lang) setLang(body.lang);
  // Turned off by the command while the page was open.
  if (body.reason === 'left') throw new NoKey('left');
  if (!answer.ok) throw Object.assign(new Error(body.error), { reason: body.reason });
  return body;
}
export const ping = () => void fetch('/api/ping', { headers: { 'x-skl-key': key() } }).catch(() => {});
