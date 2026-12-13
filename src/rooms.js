// Character rooms: every hero gets a private channel in a "Character Rooms" category.
//   • Their player can read it (read-only); GMs can read and write (handouts, secrets, letters from home).
//   • The bot pins the hero's sheet and backstory at the top and keeps them up to date.
//   • Access is per person, so no extra roles are needed.
// Practice heroes from /tutorial don't get rooms. A deleted hero's room is deleted; a retired hero's
// room stays (handouts and all) and comes back to life if the hero is restored.
import { ChannelType, EmbedBuilder, PermissionFlagsBits, RESTJSONErrorCodes } from 'discord.js';
import { fetchChannel } from './sheetsChannel.js';
import { sheetEmbed } from './sheetEmbed.js';

const P = PermissionFlagsBits;
const BOT_ALLOW = [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory, P.ManageMessages];
const GM_ALLOW = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
const PLAYER_ALLOW = [P.ViewChannel, P.ReadMessageHistory, P.AddReactions];
const PLAYER_DENY = [P.SendMessages, P.SendMessagesInThreads, P.CreatePublicThreads, P.CreatePrivateThreads];

export function roomsEnabled(db, guildId) {
  return db.getSettings(guildId).rooms_enabled !== 0;
}

function isPracticeHero(db, char) {
  const t = db.getTutorial(char.guild_id);
  if (t && Object.values(t.heroes ?? {}).some((h) => h.charId === char.id)) return true;
  return db.getTutorial(`${char.guild_id}:gm`)?.heroId === char.id; // the GM tutorial's Practice Hero
}

/** "Brother Hale" → "brother-hale" (Discord's own channel-name style). */
export function roomName(name) {
  return String(name).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'hero';
}

export function roomPayload(char) {
  const content = [
    `🏠 **${char.name}'s room.** Only <@${char.user_id}> and the GMs can see this channel.`,
    '-# The sheet below updates by itself. Write a backstory with `/sheet background`. GMs: post handouts, secrets and notes here.',
  ].join('\n');
  const embeds = [sheetEmbed(char)];
  embeds.push(new EmbedBuilder()
    .setTitle(`📖 ${char.name}'s backstory`.slice(0, 256))
    .setColor(0x8e6c3a)
    .setDescription(char.background?.trim() || '*No backstory yet.* Write one with `/sheet background`.'));
  return { content, embeds };
}

async function guildOf(client, guildId) {
  return client.guilds.cache?.get(guildId) ?? client.guilds.fetch(guildId);
}

async function roomsCategory(guild, client, db) {
  const settings = db.getSettings(guild.id);
  let category = await fetchChannel(client, settings.rooms_category_id);
  if (category) return category;
  const me = guild.members.me ?? (await guild.members.fetchMe());
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
    { id: me.id, allow: BOT_ALLOW },
  ];
  if (settings.gm_role_id) overwrites.push({ id: settings.gm_role_id, allow: GM_ALLOW });
  category = await guild.channels.create({ name: 'Character Rooms', type: ChannelType.GuildCategory, permissionOverwrites: overwrites, reason: 'Savage Dice: private character rooms' });
  db.setSetting(guild.id, 'rooms_category_id', category.id);
  return category;
}

async function createRoom(guild, client, db, char) {
  const category = await roomsCategory(guild, client, db);
  const me = guild.members.me ?? (await guild.members.fetchMe());
  const { gm_role_id: gm } = db.getSettings(guild.id);
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
    { id: me.id, allow: BOT_ALLOW },
    { id: char.user_id, allow: PLAYER_ALLOW, deny: PLAYER_DENY },
  ];
  if (gm) overwrites.push({ id: gm, allow: GM_ALLOW });
  return guild.channels.create({
    name: roomName(char.name),
    type: ChannelType.GuildText,
    parent: category.id,
    topic: `${char.name}'s private room: their sheet, backstory and GM handouts.`,
    permissionOverwrites: overwrites,
    reason: `Savage Dice: private room for ${char.name}`,
  });
}

/**
 * Make sure a hero has a room with an up-to-date pinned sheet. Never throws: sheet commands
 * still work if Discord says no. Returns the room channel (or null).
 */
export async function syncRoom(client, db, char) {
  if (!client?.guilds || !char || !roomsEnabled(db, char.guild_id) || isPracticeHero(db, char)) return null;
  try {
    const guild = await guildOf(client, char.guild_id);
    let room = await fetchChannel(client, char.room_channel_id);
    let fresh = false;
    if (!room) {
      room = await createRoom(guild, client, db, char);
      char = db.updateCharacter(char.id, { room_channel_id: room.id, room_message_id: null });
      fresh = true;
    } else if (room.name !== roomName(char.name)) {
      await room.setName(roomName(char.name)).catch(() => {}); // renamed hero; Discord rate-limits renames
    }
    const payload = roomPayload(char);
    if (char.room_message_id) {
      try {
        const msg = await room.messages.fetch(char.room_message_id);
        await msg.edit({ ...payload, allowedMentions: { parse: [] } });
        return room;
      } catch (err) {
        if (err.code !== RESTJSONErrorCodes.UnknownMessage) throw err;
      }
    }
    // First post (or it was deleted): ping the player once so they know the room exists.
    const msg = await room.send({ ...payload, allowedMentions: fresh ? { users: [char.user_id] } : { parse: [] } });
    await msg.pin().catch(() => {});
    db.updateCharacter(char.id, { room_message_id: msg.id });
    return room;
  } catch (err) {
    console.warn(`[rooms] could not sync ${char.name}'s room: ${err.message}`);
    return null;
  }
}

/** Delete a hero's room (when the hero is deleted). Returns true if a room was removed. */
export async function removeRoom(client, db, char) {
  if (!client?.guilds || !char?.room_channel_id) return false;
  try {
    const room = await fetchChannel(client, char.room_channel_id);
    if (!room) return false;
    await room.delete(`Savage Dice: ${char.name} was deleted`);
    return true;
  } catch (err) {
    console.warn(`[rooms] could not delete ${char.name}'s room: ${err.message}`);
    return false;
  }
}

/** A retired hero keeps their room; say so at the top of it. */
export async function noteRetired(client, db, char) {
  if (!client?.guilds || !char?.room_channel_id) return;
  try {
    const room = await fetchChannel(client, char.room_channel_id);
    await room?.send({ content: `🪦 **${char.name}** has retired. This room stays as it is; if the GM brings ${char.name} back with \`/gm campaign restore\`, it picks up again.`, allowedMentions: { parse: [] } });
  } catch (err) {
    console.warn(`[rooms] could not note ${char.name}'s retirement: ${err.message}`);
  }
}

/** Rooms for every current hero (setup, /dm rooms). Returns how many heroes have one. */
export async function syncRooms(client, db, guildId) {
  let n = 0;
  for (const c of db.listCharacters(guildId)) if (await syncRoom(client, db, c)) n++;
  return n;
}

/** Rooms in the category that no current hero owns (retired or deleted heroes). */
export async function orphanRooms(client, db, guildId) {
  const category = await fetchChannel(client, db.getSettings(guildId).rooms_category_id);
  if (!category) return [];
  const owned = new Set(db.listCharacters(guildId).map((c) => c.room_channel_id).filter(Boolean));
  const guild = await guildOf(client, guildId);
  const all = await guild.channels.fetch();
  return [...all.values()].filter((ch) => ch && ch.parentId === category.id && !owned.has(ch.id));
}
