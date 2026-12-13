import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OverwriteType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { openDb } from '../src/db.js';
import { commands, buttonHandlers } from '../src/commands/index.js';
import { ensureVoiceChannels } from '../src/voice.js';

/** A server with the Savage Worlds category from setup, a GM role and a Players role. */
function fakeServer({ dmsOpen = true } = {}) {
  const channels = new Map();
  let nextId = 100;
  const make = (props) => {
    const cache = new Map((props.permissionOverwrites ?? []).map((o) => [o.id, { ...o, allow: new PermissionsBitField(o.allow ?? 0n), deny: new PermissionsBitField(o.deny ?? 0n) }]));
    const ch = {
      id: String(nextId++), ...props,
      permissionOverwrites: {
        cache,
        edit: async (id, p, opts) => {
          const allow = Object.entries(p).filter(([, v]) => v).map(([k]) => PermissionFlagsBits[k]);
          cache.set(id, { id, type: opts?.type, allow: new PermissionsBitField(allow), deny: new PermissionsBitField() });
        },
        delete: async (id) => cache.delete(id),
      },
    };
    channels.set(ch.id, ch);
    return ch;
  };
  const guild = {
    id: 'g1',
    roles: { everyone: { id: 'everyone' } },
    members: { me: { id: 'bot' } },
    channels: { create: async (p) => make(p) },
  };
  const category = make({ name: 'Savage Worlds', guild, permissionOverwrites: [{ id: 'players', type: OverwriteType.Role, allow: PermissionFlagsBits.ViewChannel }] });
  const dms = [];
  const client = {
    user: { id: 'bot' },
    guilds: { fetch: async () => guild },
    channels: { fetch: async (id) => channels.get(id) ?? null },
  };
  const user = (id) => ({ id, bot: false, send: async (m) => { if (!dmsOpen) throw new Error('Cannot send messages to this user'); dms.push({ to: id, ...m }); } });
  return { guild, client, channels, category, dms, user };
}

function setUp(s) {
  const db = openDb(':memory:');
  db.setSetting('g1', 'table_category_id', s.category.id);
  db.setSetting('g1', 'gm_role_id', 'gms');
  db.setSetting('g1', 'player_role_id', 'players');
  return db;
}

function gm(db, client, sub, user) {
  const replies = [];
  const i = {
    guildId: 'g1', channelId: 'somewhere', user: { id: 'gm1' }, member: { roles: [] }, memberPermissions: { has: () => true },
    options: { getSubcommandGroup: () => 'private', getSubcommand: () => sub, getUser: () => user },
    reply: async (p) => replies.push(p),
  };
  return commands.get('gm').execute(i, { db, client }).then(() => replies);
}

const allows = (ch, id, flag) => ch.permissionOverwrites.cache.get(id)?.allow.has(flag) ?? false;
const denies = (ch, id, flag) => ch.permissionOverwrites.cache.get(id)?.deny.has(flag) ?? false;

test('voice channels: Table Voice for everyone at the table, GM Private for GMs', async () => {
  const s = fakeServer();
  const db = setUp(s);
  const v = await ensureVoiceChannels(s.client, db, 'g1');
  assert.equal(v.made.length, 2);
  assert.ok(allows(v.table, 'players', PermissionFlagsBits.Connect));
  assert.ok(allows(v.table, 'gms', PermissionFlagsBits.Speak));
  assert.ok(denies(v.private, 'everyone', PermissionFlagsBits.ViewChannel));
  assert.ok(denies(v.private, 'players', PermissionFlagsBits.ViewChannel));
  assert.ok(allows(v.private, 'gms', PermissionFlagsBits.Connect));
  const again = await ensureVoiceChannels(s.client, db, 'g1');
  assert.equal(again.made.length, 0, 'not made twice');
  assert.equal(await ensureVoiceChannels(s.client, openDb(':memory:'), 'g1'), null, 'no category from setup: nothing');
});

test('/gm private invite lets one player in and sends them the link; end takes it away', async () => {
  const s = fakeServer();
  const db = setUp(s);
  let [r] = await gm(db, s.client, 'invite', s.user('p1'));
  const priv = s.channels.get(db.getSettings('g1').private_voice_id);
  assert.ok(priv, 'made on first use');
  assert.ok(allows(priv, 'p1', PermissionFlagsBits.Connect));
  assert.match(r.content, /<@p1> can now join/);
  assert.match(r.content, /sent them a direct message/);
  assert.equal(s.dms.length, 1);
  assert.ok(s.dms[0].content.includes(`<#${priv.id}>`));
  assert.equal(r.components[0].toJSON().components[0].custom_id, 'vc:end');

  await gm(db, s.client, 'invite', s.user('p2'));
  [r] = await gm(db, s.client, 'end');
  assert.match(r.content, /2 players are no longer let into/);
  assert.ok(!priv.permissionOverwrites.cache.has('p1'));
  assert.ok(priv.permissionOverwrites.cache.has('bot'), 'the bot keeps its own access');
  assert.ok(priv.permissionOverwrites.cache.has('gms'));

  // The button under the invite does the same, for GMs only.
  await gm(db, s.client, 'invite', s.user('p3'));
  const handler = buttonHandlers.find(([p]) => 'vc:end'.startsWith(p))[1];
  const out = {};
  const click = (isGmUser) => handler({
    customId: 'vc:end', guildId: 'g1', user: { id: isGmUser ? 'gm1' : 'p3' }, member: { roles: [] },
    memberPermissions: { has: () => isGmUser },
    reply: async (p) => Object.assign(out, { reply: p }), update: async (p) => Object.assign(out, { update: p }),
  }, { db, client: s.client });
  await click(false);
  assert.match(out.reply.content, /Only a GM/);
  assert.ok(priv.permissionOverwrites.cache.has('p3'));
  await click(true);
  assert.match(out.update.content, /1 player is no longer/);
  assert.ok(!priv.permissionOverwrites.cache.has('p3'));
});

test('closed DMs: the GM is told to send the link themselves', async () => {
  const s = fakeServer({ dmsOpen: false });
  const db = setUp(s);
  const [r] = await gm(db, s.client, 'invite', s.user('p1'));
  assert.match(r.content, /couldn't message them/);
});
