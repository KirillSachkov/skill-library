import { printable } from './safe.mjs';
import { msg } from './texts.mjs';

// reason отличает ожидаемые ошибки: 'unread' – скилл ещё не читали, 'no-skill' – его нет в репозитории.
export const fail = (message, reason) => {
  throw Object.assign(new Error(message), { reason });
};

export const stop = error => {
  console.error(printable(`${msg.failed()}: ${String(error.stderr || error.message).trim()}`));
  process.exitCode = 2;
};
