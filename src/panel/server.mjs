// The local server of the panel. It listens on this computer only and accepts named actions, not commands or paths.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fail } from '../errors.mjs';
import { L } from '../lang.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(HERE, '..', '..', 'web');
const PORT = 4173;
const IDLE = 30 * 60 * 1000;
// A browser gives up at about the same time.
const LONG = 5 * 60 * 1000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'cache-control': 'no-store',
};

// place: the page to open at once, as packs/team.
export async function ui([place], on) {
  if (!fs.existsSync(path.join(WEB, 'index.html'))) fail(L('The panel is not built: npm install && npm run build', 'Панель не собрана: npm install && npm run build'));
  const key = process.env.SKL_PANEL_KEY || randomBytes(24).toString('base64url');
  const { url, server } = await serve({ key, port: on.port === undefined ? undefined : Number(on.port) });
  const address = `${url}/#key=${key}${place ? `/${place.split('/').map(encodeURIComponent).join('/')}` : ''}`;
  console.log(`${L('Panel', 'Панель')}: ${address}\n${L('Stop: Ctrl+C', 'Остановить: Ctrl+C')}`);
  if (!on['no-open']) openOutside(address);
  await new Promise(done => server.on('close', done));
}

export function openOutside(what) {
  const [command, args] =
    process.platform === 'darwin' ? ['open', [what]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', what.replaceAll('&', '^&')]] : ['xdg-open', [what]];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

export async function serve({ key, port }) {
  let last = Date.now();
  const server = http.createServer(async (req, res) => {
    try {
      last = Date.now();
      await answer(req, res, key, server.address().port);
    } catch (e) {
      send(res, 500, { error: e.message });
    }
  });
  // The panel never closes an idle connection first. A page that comes back to it after a long action would send the next one
  // into a connection that is just being closed, and some browsers do not repeat such a request.
  server.keepAliveTimeout = 0;
  const listen = p => new Promise((ok, no) => server.once('error', no).listen(p, '127.0.0.1', ok));
  // The usual port keeps the address the same between launches; a busy one is not an error.
  await listen(port ?? PORT).catch(e => {
    if (port !== undefined || e.code !== 'EADDRINUSE') throw e;
    return listen(0);
  });
  const watch = setInterval(() => Date.now() - last > IDLE && server.close(), 60000);
  server.on('close', () => clearInterval(watch));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { ...HEADERS, 'content-type': type });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function answer(req, res, key, port) {
  // A page on another site can send a request here, but not with this Host, Origin and key.
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const { origin, host = '' } = req.headers;
  if (!hosts.includes(host) || (origin && !hosts.some(h => origin === `http://${h}`))) return send(res, 403, { error: 'forbidden' });
  const url = new URL(req.url, `http://${host}`);
  if (!url.pathname.startsWith('/api/')) return page(res, url.pathname);
  if (!same(String(req.headers['x-skl-key'] ?? ''), key)) return send(res, 401, { error: 'key' });
  if (url.pathname === '/api/ping') return send(res, 200, {});
  if (req.method !== 'POST' || url.pathname !== '/api/do') return send(res, 404, { error: 'not found' });
  let body = '';
  for await (const part of req) {
    body += part;
    if (body.length > 1 << 20) return send(res, 413, { error: 'too large' });
  }
  let request;
  try {
    request = JSON.parse(body);
  } catch {
    return send(res, 400, { error: 'bad request' });
  }
  const result = await work(request);
  send(res, result.error ? 422 : 200, result);
}

function page(res, name) {
  const file = path.join(WEB, path.normalize(name === '/' ? 'index.html' : decodeURIComponent(name)));
  if (!file.startsWith(WEB + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return send(res, 404, 'Not found', 'text/plain');
  return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
}

// Every action runs in a process of its own: it reads the files afresh, also which library this computer has now, and a slow download does not stop the panel.
// Changes go one by one.
let queue = Promise.resolve();
const READS = new Set(['state', 'skill', 'flow', 'diff', 'usage', 'agents', 'near', 'search', 'packPlan', 'savePlan']);
function work(request) {
  const worker = path.join(HERE, 'worker.mjs');
  const start = () =>
    new Promise(done => {
      // The program can be removed while its panel is still open.
      if (!fs.existsSync(worker)) return done({ error: L('The program was removed', 'Программу удалили'), reason: 'left' });
      const child = spawn(process.execPath, [worker], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      let late = false;
      const timer = setTimeout(() => (late = true) && child.kill(), LONG);
      let out = '';
      let err = '';
      child.stdout.setEncoding('utf8').on('data', d => (out += d));
      child.stderr.setEncoding('utf8').on('data', d => (err += d));
      child.on('close', () => {
        clearTimeout(timer);
        if (late) return done({ error: L('It took more than 5 minutes and was stopped. Check the connection and repeat: what has arrived is not sent twice', 'Прошло больше 5 минут, действие остановлено. Проверь связь и повтори: то, что дошло, второй раз не уйдёт'), reason: 'late' });
        try {
          done(JSON.parse(out));
        } catch {
          done({ error: err.trim().split('\n').at(-1) || L('The action did not finish', 'Действие не завершилось') });
        }
      });
      child.stdin.on('error', () => {});
      child.stdin.end(JSON.stringify(request));
    });
  if (READS.has(request?.action)) return start();
  queue = queue.then(start, start);
  return queue;
}
