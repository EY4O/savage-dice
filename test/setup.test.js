import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanToken, updateEnvFile, checkToken, listServers, inviteLink, SetupError } from '../manager/setup.js';
import { createManagerServer } from '../manager/server.js';
import { BotProcess } from '../manager/botProcess.js';

// Made up at run time, shaped like a real token.
const FAKE = `${'M'.repeat(26)}.${'G'.repeat(6)}.${'x'.repeat(38)}`;
const APP = '123456789012345678';

function fakeDiscord({ status = 200, guilds = [] } = {}) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, auth: opts.headers.Authorization });
    const body = url.endsWith('/users/@me') ? { id: '222222222222222222', username: 'Savage Dice', discriminator: '5274' }
      : url.endsWith('/oauth2/applications/@me') ? { id: APP, bot_public: true }
      : url.endsWith('/users/@me/guilds') ? guilds : {};
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  };
  return { fetchImpl, calls };
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'sd-setup-'));
}

test('cleanToken tidies what people paste, and refuses things that aren\'t tokens', () => {
  assert.equal(cleanToken(`  "${FAKE}"  `), FAKE);
  assert.equal(cleanToken(`Bot ${FAKE}`), FAKE);
  assert.equal(cleanToken(APP), null, 'the Application ID is not the token');
  assert.equal(cleanToken('a'.repeat(64)), null, 'nor is the Public Key');
  assert.equal(cleanToken(`${FAKE}\nGUILD_ID=1`), null);
  assert.equal(cleanToken(''), null);
});

test('a new .env starts from .env.example and keeps its notes', () => {
  const dir = tempDir();
  try {
    const example = join(dir, '.env.example');
    writeFileSync(example, '# Copy this file to .env and fill in the values.\n# Bot -> Reset Token\nDISCORD_TOKEN=\n\nCLIENT_ID=\nDB_PATH=./data/bot.db\n# FEEDBACK_CHANNEL_ID=\n');
    const env = join(dir, '.env');
    updateEnvFile(env, { DISCORD_TOKEN: FAKE, CLIENT_ID: APP }, example);
    const text = readFileSync(env, 'utf8');
    assert.match(text, new RegExp(`^DISCORD_TOKEN=${FAKE.replace(/\./g, '\\.')}$`, 'm'));
    assert.match(text, /^CLIENT_ID=123456789012345678$/m);
    assert.match(text, /^# Bot -> Reset Token$/m);
    assert.match(text, /^DB_PATH=\.\/data\/bot\.db$/m);
    assert.doesNotMatch(text, /Copy this file/);

    // Changing one value leaves the rest alone; a key that isn't there yet is added at the end.
    updateEnvFile(env, { GUILD_ID: '999999999999999999' }, example);
    updateEnvFile(env, { CLIENT_ID: '111111111111111111' }, example);
    const after = readFileSync(env, 'utf8');
    assert.match(after, /^CLIENT_ID=111111111111111111$/m);
    assert.match(after, /GUILD_ID=999999999999999999\n$/);
    assert.equal(after.match(/^CLIENT_ID=/gm).length, 1);
    assert.match(after, /^# FEEDBACK_CHANNEL_ID=$/m, 'commented-out lines are left alone');

    assert.throws(() => updateEnvFile(env, { GUILD_ID: '1\nDISCORD_TOKEN=evil' }), SetupError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('checkToken asks Discord who the bot is, and explains a wrong token', async () => {
  const ok = fakeDiscord();
  const r = await checkToken(` ${FAKE} `, { fetchImpl: ok.fetchImpl });
  assert.deepEqual({ appId: r.appId, botName: r.botName, isPublic: r.isPublic }, { appId: APP, botName: 'Savage Dice#5274', isPublic: true });
  assert.ok(ok.calls.every((c) => c.url.startsWith('https://discord.com/api/') && c.auth === `Bot ${FAKE}`), 'the token goes to Discord only');

  await assert.rejects(checkToken(FAKE, fakeDiscord({ status: 401 })), /Reset Token/);
  await assert.rejects(checkToken('nope'), /doesn't look like a bot token/);
  await assert.rejects(checkToken(FAKE, { fetchImpl: async () => { throw new Error('offline'); } }), /internet/);
  assert.deepEqual(await listServers(FAKE, fakeDiscord({ guilds: [{ id: 5, name: 'Table' }] })), [{ id: '5', name: 'Table' }]);
  assert.match(inviteLink(APP), /client_id=123456789012345678&scope=bot\+applications\.commands&permissions=271674384$/);
});

test('the setup wizard saves the token without ever sending it back to the page', async () => {
  const dir = tempDir();
  const envPath = join(dir, '.env');
  const discord = fakeDiscord({ guilds: [{ id: '333333333333333333', name: 'Our Table' }] });
  const bot = new BotProcess({ cwd: dir, findOther: async () => null });
  let port;
  let shortcuts = 0;
  const server = createManagerServer({
    bot, key: 'k', port: () => port, settings: {}, envPath, examplePath: join(dir, 'none'), pageHtml: '',
    fetchImpl: discord.fetchImpl, makeShortcuts: async () => { shortcuts++; return { ok: true, message: 'Made 2' }; },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  const call = async (path, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'X-Manager-Key': 'k', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    assert.ok(!text.includes(FAKE), `${path} must not echo the token`);
    return { status: res.status, ...JSON.parse(text) };
  };
  try {
    let s = await call('/api/setup');
    assert.equal(s.tokenSet, false);
    assert.equal(s.invite, null);

    const bad = await call('/api/setup/token', { token: 'not a token' });
    assert.equal(bad.ok, false);
    assert.ok(!existsSync(envPath), 'nothing written for a bad token');

    const saved = await call('/api/setup/token', { token: FAKE });
    assert.equal(saved.ok, true);
    assert.equal(saved.botName, 'Savage Dice#5274');
    assert.equal(saved.restartNeeded, false);
    assert.match(readFileSync(envPath, 'utf8'), /^CLIENT_ID=123456789012345678$/m);

    s = await call('/api/setup');
    assert.equal(s.tokenSet, true);
    assert.equal(s.appId, APP);
    assert.match(s.invite, /client_id=123456789012345678/);

    const servers = await call('/api/setup/servers', {});
    assert.deepEqual(servers.servers, [{ id: '333333333333333333', name: 'Our Table' }]);
    assert.equal((await call('/api/setup/server', { guildId: '333333333333333333' })).ok, true);
    assert.equal((await call('/api/setup')).guildId, '333333333333333333');
    assert.equal((await call('/api/setup/server', { guildId: 'abc' })).ok, false);

    // A garbled request gets a plain answer, not the parser's message (which could quote the token).
    const garbled = await call('/api/setup/token', `{"token": "${FAKE}"`);
    assert.equal(garbled.ok, false);

    assert.equal((await call('/api/setup/shortcuts', {})).ok, true);
    assert.equal(shortcuts, 1);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
