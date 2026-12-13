import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OverwriteType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { openDb } from '../src/db.js';
import { commands } from '../src/commands/index.js';
import { refreshScheduleCard, scheduleCard, SCHEDULE_CHANNEL_NAME } from '../src/scheduleChannel.js';
import { startScheduler } from '../src/schedule.js';

/** Just enough of a Discord server: a "Savage Worlds" category (Players can see it), #how-to-play, and channel creation. */
function fakeDiscord() {
  const channels = new Map();
  let nextId = 100;
  const created = [];
  const makeChannel = (props) => {
    const id = String(nextId++);
    const messages = new Map();
    const ch = {
      id, ...props, position: props.position ?? 9,
      parentId: props.parent ?? props.parentId ?? null,
      permissionOverwrites: { cache: new Map((props.permissionOverwrites ?? []).map((o) => [o.id, o])) },
      sent: [],
      async send(p) {
        const msg = { id: String(nextId++), content: p.content, async edit(q) { msg.content = q.content; } };
        messages.set(msg.id, msg);
        ch.sent.push(msg);
        return msg;
      },
      messages: { fetch: async (mid) => { if (!messages.has(mid)) throw new Error('Unknown Message'); return messages.get(mid); } },
      async setPosition(p) { ch.position = p; },
      async setName(n) { ch.name = n; },
      async setParent(p, opts) { ch.parentId = p; ch.parent = p; ch.lockedOnMove = opts?.lockPermissions; },
    };
    channels.set(id, ch);
    return ch;
  };
  const category = makeChannel({
    name: 'Savage Worlds',
    permissionOverwrites: [
      { id: 'everyone', type: OverwriteType.Role, allow: 0n, deny: PermissionFlagsBits.ViewChannel },
      { id: 'players', type: OverwriteType.Role, allow: PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages, deny: 0n },
    ],
  });
  const howto = makeChannel({ name: 'how-to-play', parent: category.id, position: 0 });
  const guild = {
    id: 'g1',
    roles: { everyone: { id: 'everyone' } },
    members: { me: { id: 'bot' } },
    channels: { create: async (props) => { const ch = makeChannel(props); created.push(ch); return ch; } },
  };
  const client = {
    guilds: { fetch: async () => guild },
    channels: { fetch: async (id) => { if (!channels.has(id)) throw Object.assign(new Error('Unknown Channel'), { code: 10003 }); return channels.get(id); } },
  };
  return { client, category, howto, created, channels };
}

function gmRun(db, client, sub, options = {}) {
  const replies = [];
  const i = {
    guildId: 'g1', channelId: 'table', user: { id: 'gm' }, member: { roles: [] }, memberPermissions: { has: () => true },
    options: { getSubcommand: () => sub, getString: (n) => options[n] ?? null, getInteger: (n) => options[n] ?? null },
    reply: async (p) => replies.push(p), deferReply: async () => {}, editReply: async (p) => replies.push(p),
  };
  return commands.get('schedule').execute(i, { db, client }).then(() => replies);
}

test('the first /gm schedule set makes a read-only #next-game at the top of the server, with a live card', async () => {
  const db = openDb(':memory:');
  const d = fakeDiscord();
  db.setSetting('g1', 'table_category_id', d.category.id);
  db.setSetting('g1', 'howto_channel_id', d.howto.id);

  const [reply] = await gmRun(db, d.client, 'set', { date: 'tomorrow', time: '7pm', timezone: 'Europe/London', repeat: '7' });
  assert.equal(d.created.length, 1);
  const ch = d.created[0];
  assert.equal(ch.name, SCHEDULE_CHANNEL_NAME);
  assert.equal(ch.parentId, null, 'not in any category');
  assert.equal(ch.position, 0, 'first in the channel list');
  assert.match(reply.content, new RegExp(`Made <#${ch.id}>`));

  // Who can do what: Players still see it, but nobody except the bot can post.
  const ow = Object.fromEntries(ch.permissionOverwrites.cache);
  const has = (o, side, flag) => new PermissionsBitField(o[side]).has(flag);
  assert.ok(has(ow.players, 'allow', PermissionFlagsBits.ViewChannel));
  assert.ok(has(ow.players, 'deny', PermissionFlagsBits.SendMessages));
  assert.ok(!has(ow.players, 'allow', PermissionFlagsBits.SendMessages));
  assert.ok(has(ow.everyone, 'deny', PermissionFlagsBits.ViewChannel), 'still hidden from non-players, like the category');
  assert.ok(has(ow.everyone, 'deny', PermissionFlagsBits.SendMessages));
  assert.ok(has(ow.bot, 'allow', PermissionFlagsBits.SendMessages));

  assert.equal(ch.sent.length, 1);
  assert.match(ch.sent[0].content, /Next game:\*\* <t:\d+:F>/);
  assert.match(ch.sent[0].content, /After that: <t:\d+:D> · <t:\d+:D> · <t:\d+:D>/);

  // A second set edits the same card, in the same channel.
  const [again] = await gmRun(db, d.client, 'set', { date: 'tomorrow', time: '8pm', note: 'Bring snacks' });
  assert.equal(d.created.length, 1);
  assert.equal(ch.sent.length, 1);
  assert.match(ch.sent[0].content, /Bring snacks/);
  assert.match(again.content, /Updated <#/);

  // Cancelling clears the card.
  await gmRun(db, d.client, 'cancel');
  assert.match(ch.sent[0].content, /No game scheduled right now/);
});

test('a deleted card or channel comes back; no Manage Channels just means no channel', async () => {
  const db = openDb(':memory:');
  const d = fakeDiscord();
  db.setSetting('g1', 'table_category_id', d.category.id);
  db.saveSchedule({ guild_id: 'g1', at: Math.floor(Date.now() / 1000) + 3600, timezone: 'UTC', note: null, repeat_days: 0, remind_minutes: 60, channel_id: 'table' });

  assert.equal((await refreshScheduleCard(d.client, db, 'g1')).channel, null, 'not made unless asked');
  const first = await refreshScheduleCard(d.client, db, 'g1', { create: true });
  assert.ok(first.made);
  db.setSetting('g1', 'schedule_message_id', 'gone');
  await refreshScheduleCard(d.client, db, 'g1');
  assert.equal(first.channel.sent.length, 2, 'a new card when the old one was deleted');

  d.channels.delete(first.channel.id);
  const remade = await refreshScheduleCard(d.client, db, 'g1', { create: true });
  assert.ok(remade.made);
  assert.notEqual(remade.channel.id, first.channel.id);

  const noPerms = { guilds: { fetch: async () => { throw new Error('Missing Permissions'); } }, channels: { fetch: async () => null } };
  const db2 = openDb(':memory:');
  const r = await refreshScheduleCard(noPerms, db2, 'g1', { create: true });
  assert.equal(r.channel, null);
  assert.match(r.error, /Missing Permissions/);
});

test('a #next-game made inside the Savage Worlds category is moved to the top, keeping its access', async () => {
  const db = openDb(':memory:');
  const d = fakeDiscord();
  db.setSetting('g1', 'table_category_id', d.category.id);
  const old = d.created[0] ?? await d.client.guilds.fetch().then((g) => g.channels.create({ name: 'next-game', parent: d.category.id, position: 1 }));
  db.setSetting('g1', 'schedule_channel_id', old.id);
  await refreshScheduleCard(d.client, db, 'g1');
  assert.equal(old.parentId, d.category.id, 'only moved when asked to make sure it exists');
  await refreshScheduleCard(d.client, db, 'g1', { create: true });
  assert.equal(old.parentId, null);
  assert.equal(old.position, 0);
  assert.equal(old.lockedOnMove, false, 'keeps its own read-only access');
  assert.equal(old.name, '📅-next-game', 'gets the calendar');
  assert.equal(d.created.length, 1, 'moved, not remade');
});

test('when a weekly game starts, the card moves on to next week', async () => {
  const db = openDb(':memory:');
  const d = fakeDiscord();
  db.setSetting('g1', 'table_category_id', d.category.id);
  const at = Math.floor(Date.now() / 60000) * 60 - 60; // started a minute ago (games are set to the minute)
  db.saveSchedule({ guild_id: 'g1', at, timezone: 'UTC', note: null, repeat_days: 7, remind_minutes: 60, channel_id: 'table', lead_sent: 1 });
  const { channel } = await refreshScheduleCard(d.client, db, 'g1', { create: true });
  assert.match(channel.sent[0].content, new RegExp(`<t:${at}:F>`));

  const timer = startScheduler(d.client, db, 60_000);
  clearInterval(timer);
  await new Promise((r) => setTimeout(r, 20)); // let the first tick finish
  assert.match(channel.sent[0].content, new RegExp(`<t:${at + 7 * 86400}:F>`));
  assert.match(scheduleCard(null), /No game scheduled/);
});
