import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PermissionFlagsBits as P } from 'discord.js';
import { openDb } from '../src/db.js';
import { commands } from '../src/commands/index.js';
import { handleBackgroundModal } from '../src/commands/sheet.js';
import { syncCharacter } from '../src/sheetsChannel.js';
import { syncRoom, removeRoom, noteRetired, orphanRooms, roomName } from '../src/rooms.js';

/** A pretend server whose channels remember their messages. */
function fakeDiscord() {
  let nextId = 500;
  const channels = new Map();
  const makeChannel = (opts) => {
    const messages = new Map();
    const ch = {
      id: String(nextId++), name: opts.name, parentId: opts.parent ?? null, type: opts.type, topic: opts.topic,
      overwrites: opts.permissionOverwrites ?? [], messages: null, sent: [],
      setName: async (n) => { ch.name = n; },
      delete: async () => { channels.delete(ch.id); },
      send: async (p) => {
        const msg = { id: String(nextId++), ...p, pinned: false, pin: async () => { msg.pinned = true; }, edit: async (q) => Object.assign(msg, q) };
        messages.set(msg.id, msg);
        ch.sent.push(msg);
        return msg;
      },
    };
    ch.messages = {
      fetch: async (id) => {
        if (!messages.has(id)) throw Object.assign(new Error('Unknown Message'), { code: 10008 });
        return messages.get(id);
      },
    };
    channels.set(ch.id, ch);
    return ch;
  };
  const guild = {
    id: 'g1',
    roles: { everyone: { id: 'everyone' } },
    members: { me: { id: 'bot' } },
    channels: { create: async (opts) => makeChannel(opts), fetch: async () => new Map(channels) },
  };
  const client = {
    guilds: { cache: new Map([['g1', guild]]), fetch: async () => guild },
    channels: { fetch: async (id) => channels.get(id) ?? null },
  };
  return { client, channels, guild };
}

const allows = (ch, id, perm) => ch.overwrites.some((o) => o.id === id && (o.allow ?? []).includes(perm));
const denies = (ch, id, perm) => ch.overwrites.some((o) => o.id === id && (o.deny ?? []).includes(perm));
const HERO = { name: 'Brother Hale', agility: 'd6', smarts: 'd6', spirit: 'd10', strength: 'd6', vigor: 'd6' };

test('a new hero gets a private, read-only room with a pinned live sheet', async () => {
  const db = openDb(':memory:');
  db.setSetting('g1', 'gm_role_id', 'GM');
  const d = fakeDiscord();
  const hero = db.createCharacter('g1', 'p1', HERO);
  await syncCharacter(d.client, db, hero);

  const saved = db.getById(hero.id);
  const room = d.channels.get(saved.room_channel_id);
  assert.equal(room.name, 'brother-hale');
  const category = d.channels.get(room.parentId);
  assert.equal(category.name, 'Character Rooms');
  assert.ok(denies(room, 'everyone', P.ViewChannel), 'hidden from everyone');
  assert.ok(allows(room, 'p1', P.ViewChannel) && denies(room, 'p1', P.SendMessages), 'the player can read but not write');
  assert.ok(allows(room, 'GM', P.ViewChannel) && allows(room, 'GM', P.SendMessages), 'GMs can read and write');
  assert.ok(denies(category, 'everyone', P.ViewChannel));

  const msg = room.sent[0];
  assert.equal(saved.room_message_id, msg.id);
  assert.ok(msg.pinned);
  assert.deepEqual(msg.allowedMentions, { users: ['p1'] }, 'the player is pinged once');
  assert.match(msg.content, /Only <@p1> and the GMs/);
  assert.match(JSON.stringify(msg.embeds.map((e) => e.toJSON())), /No backstory yet/);

  // A change to the sheet edits the same message (no new post, no new ping).
  await syncCharacter(d.client, db, db.updateCharacter(hero.id, { wounds: 2 }));
  assert.equal(room.sent.length, 1);
  assert.deepEqual(msg.allowedMentions, { parse: [] });
  assert.match(JSON.stringify(msg.embeds[0].toJSON()), /2/);

  // Renamed hero → renamed room. Deleted pin → reposted.
  await syncCharacter(d.client, db, db.updateCharacter(hero.id, { name: 'Father Hale' }));
  assert.equal(room.name, 'father-hale');
  db.updateCharacter(hero.id, { room_message_id: 'gone' });
  await syncRoom(d.client, db, db.getById(hero.id));
  assert.equal(room.sent.length, 2);
  assert.equal(d.channels.size, 2, 'still one category and one room');
});

test('practice heroes and servers with rooms off get no room', async () => {
  const db = openDb(':memory:');
  const d = fakeDiscord();
  const practice = db.createCharacter('g1', 'p1', HERO);
  db.saveTutorial('g1', { step: 0, heroes: { p1: { charId: practice.id } }, npcIds: [] });
  await syncCharacter(d.client, db, practice);
  assert.equal(d.channels.size, 0);

  db.endTutorial('g1');
  db.setSetting('g1', 'rooms_enabled', 0);
  await syncCharacter(d.client, db, db.createCharacter('g1', 'p2', { name: 'Red' }));
  assert.equal(d.channels.size, 0);
});

test('backstory: /sheet background opens a box; saving it updates the room', async () => {
  const db = openDb(':memory:');
  const d = fakeDiscord();
  const hero = db.createCharacter('g1', 'p1', HERO);
  await syncCharacter(d.client, db, hero);

  let modal = null;
  const i = {
    guildId: 'g1', user: { id: 'p1' }, member: { roles: [] }, memberPermissions: { has: () => false },
    options: { getSubcommand: () => 'background', getString: () => null, getUser: () => null },
    showModal: async (m) => { modal = m.toJSON(); },
    reply: async () => {},
  };
  await commands.get('sheet').execute(i, { db, client: d.client });
  assert.equal(modal.custom_id, `bg:${hero.id}`);

  const replies = [];
  const submit = {
    customId: `bg:${hero.id}`, guildId: 'g1', user: { id: 'p1' }, member: { roles: [] }, memberPermissions: { has: () => false },
    fields: { getTextInputValue: () => '  Raised by monks on a cold mountain.  ' },
    reply: async (p) => replies.push(p),
  };
  await handleBackgroundModal(submit, { db, client: d.client });
  assert.equal(db.getById(hero.id).background, 'Raised by monks on a cold mountain.');
  assert.match(replies[0].content, /Saved \*\*Brother Hale\*\*'s backstory/);
  const room = d.channels.get(db.getById(hero.id).room_channel_id);
  assert.match(JSON.stringify(room.sent[0].embeds.map((e) => e.toJSON())), /cold mountain/);

  const other = { ...submit, user: { id: 'p2' }, reply: async (p) => replies.push(p) };
  await handleBackgroundModal(other, { db, client: d.client });
  assert.match(replies[1].content, /someone else's hero/);
});

test('deleting a hero deletes the room; retiring keeps it with a note; clean-up finds old rooms', async () => {
  const db = openDb(':memory:');
  const d = fakeDiscord();
  const a = db.createCharacter('g1', 'p1', HERO);
  const b = db.createCharacter('g1', 'p2', { name: 'Red' });
  await syncCharacter(d.client, db, a);
  await syncCharacter(d.client, db, b);
  const roomA = db.getById(a.id).room_channel_id;
  const roomB = db.getById(b.id).room_channel_id;

  assert.equal(await removeRoom(d.client, db, db.getById(a.id)), true);
  assert.equal(d.channels.has(roomA), false);

  await noteRetired(d.client, db, db.getById(b.id));
  assert.match(d.channels.get(roomB).sent.at(-1).content, /has retired/);
  db.archiveCharacter(db.getById(b.id), null);
  const stale = await orphanRooms(d.client, db, 'g1');
  assert.deepEqual(stale.map((c) => c.id), [roomB]);
});

test('room names are tidy', () => {
  assert.equal(roomName('Brother Hale'), 'brother-hale');
  assert.equal(roomName('Zoë "Quick" O\'Neil!'), 'zoe-quick-o-neil');
  assert.equal(roomName('★★★'), 'hero');
});
