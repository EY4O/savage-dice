import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BotProcess, redact } from '../manager/botProcess.js';
import { createManagerServer, tokenIsSet, loadSettings, saveSettings } from '../manager/server.js';
import { writePidFile, readPidFile, removePidFile, findRunningBot } from '../src/pidFile.js';

function fakeChild() {
  const child = new EventEmitter();
  child.pid = 4242;
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.sent = [];
  child.send = (m) => { child.sent.push(m); if (m === 'shutdown') setImmediate(() => child.emit('exit', 0, null)); };
  child.kill = () => setImmediate(() => child.emit('exit', null, 'SIGTERM'));
  return child;
}

function makeBot(opts = {}) {
  const children = [];
  const timers = [];
  const bot = new BotProcess({
    cwd: '.',
    spawn: () => { const c = fakeChild(); children.push(c); return c; },
    findOther: async () => null,
    setTimer: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; },
    clearTimer: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
    ...opts,
  });
  return { bot, children, timers };
}

const tick = () => new Promise((r) => setImmediate(r));

test('the manager hides anything shaped like a bot token', () => {
  const fake = `${'A'.repeat(24)}.${'b'.repeat(6)}.${'C'.repeat(30)}`;
  assert.equal(redact(`token=${fake} ok`), 'token=[hidden] ok');
  assert.equal(redact('Logged in as Savage Dice#1234'), 'Logged in as Savage Dice#1234');
});

test('start, see it log in, then stop it politely', async () => {
  const { bot, children } = makeBot();
  assert.equal((await bot.start()).ok, true);
  assert.equal(bot.state, 'starting');
  children[0].stdout.write('Logged in as Savage Dice#1234, serving 2 server(s).\nInvite me to a server: https://discord.com/oauth2/authorize?x=1\n');
  await tick();
  const s = await bot.status();
  assert.equal(s.state, 'running');
  assert.equal(s.tag, 'Savage Dice#1234');
  assert.equal(s.servers, 2);
  assert.match(s.invite, /^https:\/\/discord\.com/);
  assert.equal((await bot.start()).ok, false, 'never two copies');

  assert.equal((await bot.stop()).ok, true);
  assert.deepEqual(children[0].sent, ['shutdown']);
  assert.equal(bot.state, 'stopped');
  assert.ok(bot.logsAfter(0).some((l) => l.text.includes('stopped')));
});

test('log lines split across chunks come out whole, and numbered for the page', async () => {
  const { bot, children } = makeBot();
  await bot.start();
  children[0].stderr.write('half a ');
  children[0].stderr.write('line\nnext\n');
  await tick();
  const err = bot.logsAfter(0).filter((l) => l.stream === 'err').map((l) => l.text);
  assert.deepEqual(err, ['half a line', 'next']);
  const last = bot.logsAfter(0).at(-1).n;
  assert.deepEqual(bot.logsAfter(last), []);
});

test('a crash restarts the bot, but not forever', async () => {
  const { bot, children, timers } = makeBot();
  await bot.start();
  for (let i = 1; i <= 3; i++) {
    children.at(-1).emit('exit', 1, null);
    assert.equal(bot.state, 'crashed');
    assert.equal(timers.length, 1, `restart ${i} is scheduled`);
    timers.shift().fn();
    await tick();
    assert.equal(children.length, i + 1);
  }
  children.at(-1).emit('exit', 1, null);
  assert.equal(timers.length, 0, 'gives up after 3 crashes in 2 minutes');
  assert.ok(bot.logsAfter(0).some((l) => /stopped restarting/.test(l.text)));
});

test('with auto-restart off, a crash just stops; Stop cancels a pending restart', async () => {
  const off = makeBot({ autoRestart: false });
  await off.bot.start();
  off.children[0].emit('exit', 1, null);
  assert.equal(off.timers.length, 0);

  const on = makeBot();
  await on.bot.start();
  on.children[0].emit('exit', 1, null);
  assert.equal(on.timers.length, 1);
  assert.equal((await on.bot.stop()).message, 'Cancelled the restart.');
  assert.equal(on.timers.length, 0);
  assert.equal(on.bot.state, 'stopped');
});

test('a copy running elsewhere blocks Start, and Stop can close it', async () => {
  let other = { pid: 999 };
  const stopped = [];
  const { bot, children } = makeBot({
    findOther: async () => other,
    stopOther: async (pid) => { stopped.push(pid); other = null; return true; },
  });
  assert.equal((await bot.status()).state, 'elsewhere');
  const r = await bot.start();
  assert.equal(r.ok, false);
  assert.match(r.message, /another window/);
  assert.equal(children.length, 0);
  assert.equal((await bot.stop()).ok, true);
  assert.deepEqual(stopped, [999]);
  assert.equal((await bot.status()).state, 'stopped');
});

test('the pid file is only removed by its owner, and stale ones are tidied away', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sd-pid-'));
  const file = join(dir, 'bot.pid');
  try {
    writePidFile(file, 12345);
    assert.equal(readPidFile(file), 12345);
    removePidFile(file, 999);
    assert.ok(existsSync(file), 'someone else\'s file stays');
    removePidFile(file, 12345);
    assert.ok(!existsSync(file));

    writePidFile(file, 2 ** 22 + 7); // almost certainly not a running process
    assert.equal(await findRunningBot(file), null);
    assert.ok(!existsSync(file), 'stale file removed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('settings and the token check (which never returns the token)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sd-mgr-'));
  try {
    const settingsFile = join(dir, 'data', 'manager.json');
    assert.deepEqual(loadSettings(settingsFile), { autoRestart: true, startOnOpen: false });
    saveSettings(settingsFile, { autoRestart: false, startOnOpen: true });
    assert.deepEqual(loadSettings(settingsFile), { autoRestart: false, startOnOpen: true });

    const env = join(dir, '.env');
    assert.equal(tokenIsSet(env), false);
    writeFileSync(env, 'DISCORD_TOKEN=\n');
    assert.equal(tokenIsSet(env), false);
    writeFileSync(env, 'DISCORD_TOKEN=abc.def.ghi\n');
    assert.equal(tokenIsSet(env), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the panel answers only this computer, and only with its key', async () => {
  const { bot } = makeBot();
  const settings = { autoRestart: true, startOnOpen: false };
  let port;
  const server = createManagerServer({
    bot, key: 'k3y', port: () => port, settings, envPath: join(tmpdir(), 'no-such.env'),
    pageHtml: '<meta name="manager-key" content="__MANAGER_KEY__">',
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  try {
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /content="k3y"/);
    assert.equal(page.headers.get('x-frame-options'), 'DENY');

    assert.equal((await fetch(`${base}/api/status`)).status, 403, 'no key');
    assert.equal((await fetch(`${base}/api/status`, { headers: { 'X-Manager-Key': 'nope' } })).status, 403);
    // fetch won't let us fake the Host header, so ask the plain http way.
    const wrongHost = await new Promise((resolve, reject) => {
      http.request({ host: '127.0.0.1', port, path: '/api/start', method: 'POST', headers: { 'X-Manager-Key': 'k3y', Host: 'evil.example' } },
        (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
    });
    assert.equal(wrongHost, 403, 'wrong host');
    assert.equal(bot.state, 'stopped');

    const h = { 'X-Manager-Key': 'k3y' };
    const s = await (await fetch(`${base}/api/status`, { headers: h })).json();
    assert.equal(s.state, 'stopped');
    assert.equal(s.tokenSet, false);
    assert.equal('token' in s, false);

    const started = await (await fetch(`${base}/api/start`, { method: 'POST', headers: h })).json();
    assert.equal(started.ok, true);
    const logs = await (await fetch(`${base}/api/logs?after=0`, { headers: h })).json();
    assert.ok(logs.lines.length > 0);

    const saved = await (await fetch(`${base}/api/settings`, {
      method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ autoRestart: false, junk: 1 }),
    })).json();
    assert.deepEqual(saved.settings, { autoRestart: false, startOnOpen: false });
    assert.equal(bot.autoRestart, false);
    await bot.stop();
  } finally {
    server.close();
  }
});
