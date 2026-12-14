// Savage Dice Manager: a small control panel for the bot, served only to this computer.
// Run it with `npm run manager` or by double-clicking "Savage Dice Manager.cmd".
import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { parse as parseEnv } from 'dotenv';
import { BotProcess } from './botProcess.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PAGE = fileURLToPath(new URL('./page.html', import.meta.url));
export const DEFAULT_PORT = 4747;

const DEFAULT_SETTINGS = { autoRestart: true, startOnOpen: false };

export function loadSettings(path) {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(readFileSync(path, 'utf8')) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(path, settings) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(settings, null, 2));
}

/** Only says whether the token is filled in; the value itself never leaves this function. */
export function tokenIsSet(envPath) {
  try {
    return Boolean(parseEnv(readFileSync(envPath)).DISCORD_TOKEN?.trim());
  } catch {
    return false;
  }
}

function sameKey(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000) throw new Error('too big');
  }
  return body ? JSON.parse(body) : {};
}

export function createManagerServer({ bot, key, port, settings, onSettings = () => {}, envPath = join(ROOT, '.env'), pageHtml }) {
  const html = (pageHtml ?? readFileSync(PAGE, 'utf8')).replace('__MANAGER_KEY__', key);
  const send = (res, code, body, type = 'application/json') => {
    res.writeHead(code, {
      'Content-Type': `${type}; charset=utf-8`,
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:",
    });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };

  return http.createServer(async (req, res) => {
    // Only this computer, by name: stops other websites reaching the panel through DNS tricks.
    const p = port();
    const host = req.headers.host ?? '';
    if (![`127.0.0.1:${p}`, `localhost:${p}`].includes(host)) return send(res, 403, { error: 'Forbidden' });

    const url = new URL(req.url, `http://${host}`);
    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, html, 'text/html');
    if (!url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
    // Each API call carries the key from the page. Other websites can't read the page, so they can't press the buttons.
    if (!sameKey(req.headers['x-manager-key'], key)) return send(res, 403, { error: 'Forbidden' });

    try {
      const route = `${req.method} ${url.pathname}`;
      switch (route) {
        case 'GET /api/status':
          return send(res, 200, { ...(await bot.status()), tokenSet: tokenIsSet(envPath), settings });
        case 'GET /api/logs': {
          const after = Number(url.searchParams.get('after')) || 0;
          return send(res, 200, { lines: bot.logsAfter(after) });
        }
        case 'POST /api/start':
          return send(res, 200, await bot.start());
        case 'POST /api/stop':
          return send(res, 200, await bot.stop());
        case 'POST /api/restart':
          return send(res, 200, await bot.restart());
        case 'POST /api/clear-logs':
          bot.clearLogs();
          return send(res, 200, { ok: true });
        case 'POST /api/settings': {
          const body = await readBody(req);
          for (const k of Object.keys(DEFAULT_SETTINGS)) if (typeof body[k] === 'boolean') settings[k] = body[k];
          bot.autoRestart = settings.autoRestart;
          onSettings(settings);
          return send(res, 200, { ok: true, settings });
        }
        default:
          return send(res, 404, { error: 'Not found' });
      }
    } catch (err) {
      return send(res, 500, { ok: false, message: err.message });
    }
  });
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch { /* the address is printed anyway */ }
}

async function main() {
  const port = Number(process.env.MANAGER_PORT) || DEFAULT_PORT;
  const url = `http://127.0.0.1:${port}`;
  const open = process.argv.includes('--open');
  const settingsPath = join(ROOT, 'data', 'manager.json');
  const settings = loadSettings(settingsPath);
  if (!existsSync(join(ROOT, 'node_modules', 'discord.js'))) {
    console.error('The bot\'s packages aren\'t installed yet. Run "npm install" in this folder first.');
    process.exit(1);
  }

  const bot = new BotProcess({ cwd: ROOT, autoRestart: settings.autoRestart });
  const key = randomBytes(24).toString('hex');
  const server = createManagerServer({ bot, key, port: () => port, settings, onSettings: (s) => saveSettings(settingsPath, s) });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`The manager is already open at ${url}`);
      if (open) openBrowser(url);
      process.exit(0);
    }
    console.error(err);
    process.exit(1);
  });

  server.listen(port, '127.0.0.1', async () => {
    console.log(`Savage Dice Manager is open at ${url}`);
    console.log('Keep this window open: closing it stops the bot too.');
    if (open) openBrowser(url);
    if (settings.startOnOpen) await bot.start();
  });

  let quitting = false;
  const quit = async () => {
    if (quitting) return;
    quitting = true;
    if (bot.child) await bot.stop();
    process.exit(0);
  };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, quit);
}

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && same(resolve(process.argv[1]), fileURLToPath(import.meta.url))) main();
