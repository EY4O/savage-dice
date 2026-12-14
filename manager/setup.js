// The setup wizard's back end: check a bot token with Discord, write .env, list the bot's servers.
// The token only ever goes to two places: Discord itself, and the .env file. It's never sent back to the page or logged.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parse as parseEnv } from 'dotenv';

const API = 'https://discord.com/api/v10';
export const BOT_PERMISSIONS = '271674384';
const TOKEN_SHAPE = /^[\w-]{20,40}\.[\w-]{4,10}\.[\w-]{20,80}$/;
const ID_SHAPE = /^\d{17,20}$/;

export class SetupError extends Error {}

/** Tidy what people paste: spaces, quotes, a leading "Bot ". Returns null if it can't be a token. */
export function cleanToken(raw) {
  const t = String(raw ?? '').trim().replace(/^["']|["']$/g, '').replace(/^Bot\s+/i, '').trim();
  return TOKEN_SHAPE.test(t) ? t : null;
}

export function inviteLink(appId) {
  return `https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot+applications.commands&permissions=${BOT_PERMISSIONS}`;
}

export function readEnv(envPath) {
  try {
    return parseEnv(readFileSync(envPath));
  } catch {
    return {};
  }
}

/**
 * Set some keys in .env, keeping everything else (comments, other settings) as it was.
 * A new .env starts from .env.example, so the explanations come along.
 */
export function updateEnvFile(envPath, updates, examplePath) {
  for (const [k, v] of Object.entries(updates)) {
    if (/[\r\n]/.test(String(v))) throw new SetupError(`${k} can't contain a line break.`);
  }
  let text = existsSync(envPath) ? readFileSync(envPath, 'utf8')
    : examplePath && existsSync(examplePath) ? readFileSync(examplePath, 'utf8').replace(/^# Copy this file to \.env and fill in the values\.\r?\n/, '')
    : '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  for (const [key, value] of Object.entries(updates)) {
    const line = new RegExp(`^[ \\t]*${key}[ \\t]*=.*$`, 'm');
    if (line.test(text)) text = text.replace(line, () => `${key}=${value}`);
    else text = `${text}${text && !text.endsWith('\n') ? eol : ''}${key}=${value}${eol}`;
  }
  writeFileSync(envPath, text, { mode: 0o600 });
}

async function discord(path, token, fetchImpl) {
  let res;
  try {
    res = await fetchImpl(`${API}${path}`, { headers: { Authorization: `Bot ${token}`, 'User-Agent': 'SavageDice-setup (local)' } });
  } catch {
    throw new SetupError('I couldn\'t reach Discord. Check your internet connection and try again.');
  }
  if (res.status === 401) throw new SetupError('Discord says that token isn\'t right. Go back to the Bot tab, click Reset Token, and copy the new one.');
  if (res.status === 429) throw new SetupError('Discord says to slow down. Wait a minute, then try again.');
  if (!res.ok) throw new SetupError(`Discord answered with an error (${res.status}). Try again in a minute.`);
  return res.json();
}

/** Ask Discord who this token belongs to. Never returns the token. */
export async function checkToken(raw, { fetchImpl = fetch } = {}) {
  const token = cleanToken(raw);
  if (!token) {
    throw new SetupError('That doesn\'t look like a bot token. It\'s a long code with two dots in it, from the Bot tab (Reset Token → Copy). The Application ID and Public Key are different things.');
  }
  const [me, app] = await Promise.all([discord('/users/@me', token, fetchImpl), discord('/oauth2/applications/@me', token, fetchImpl)]);
  return {
    token,
    appId: String(app.id),
    botName: me.discriminator && me.discriminator !== '0' ? `${me.username}#${me.discriminator}` : me.username,
    botId: String(me.id),
    isPublic: Boolean(app.bot_public),
  };
}

/** The servers the bot is in, by name. */
export async function listServers(token, { fetchImpl = fetch } = {}) {
  const guilds = await discord('/users/@me/guilds', token, fetchImpl);
  return guilds.map((g) => ({ id: String(g.id), name: g.name }));
}

export function validServerId(id) {
  return ID_SHAPE.test(String(id ?? ''));
}
