// The private "DM Screen" category: #dm-screen for hidden GM rolls, and
// #character-sheets, a mirror of every sheet that the bot keeps up to date.
// The database is the source of truth; the channels are readable views of it.
import { ChannelType, PermissionFlagsBits, RESTJSONErrorCodes } from 'discord.js';
import { sheetEmbed } from './sheetEmbed.js';
import { syncRoom } from './rooms.js';

export async function fetchChannel(client, id) {
  if (!id) return null;
  try {
    return await client.channels.fetch(id);
  } catch (err) {
    if (err.code === RESTJSONErrorCodes.UnknownChannel) return null; // deleted
    throw err;
  }
}

export function getSheetsChannel(client, db, guildId) {
  return fetchChannel(client, db.getSettings(guildId).sheets_channel_id);
}

export function getDmScreenChannel(client, db, guildId) {
  return fetchChannel(client, db.getSettings(guildId).dm_screen_channel_id);
}

/**
 * Post or update the summary message for one character, and their private room's pinned sheet.
 * Never throws: sheet commands still work if this fails.
 */
export async function syncCharacter(client, db, char) {
  await syncRoom(client, db, char);
  char = db.getById(char.id) ?? char; // the room may have just been made
  try {
    const channel = await getSheetsChannel(client, db, char.guild_id);
    if (!channel) return;
    const payload = { embeds: [sheetEmbed(char)] };
    if (char.summary_message_id) {
      try {
        const msg = await channel.messages.fetch(char.summary_message_id);
        await msg.edit(payload);
        return;
      } catch (err) {
        if (err.code !== RESTJSONErrorCodes.UnknownMessage) throw err;
        // Message was deleted (or lives in an old channel): post a new one.
      }
    }
    const msg = await channel.send(payload);
    db.setSummaryMessage(char.id, msg.id);
  } catch (err) {
    console.warn(`[sheets-channel] could not sync ${char.name}: ${err.message}`);
  }
}

export async function removeCharacterSummary(client, db, char) {
  if (!char.summary_message_id) return;
  try {
    const channel = await getSheetsChannel(client, db, char.guild_id);
    await channel?.messages.delete(char.summary_message_id);
  } catch (err) {
    if (err.code !== RESTJSONErrorCodes.UnknownMessage) {
      console.warn(`[sheets-channel] could not remove ${char.name}: ${err.message}`);
    }
  }
}

export async function syncAll(client, db, guildId) {
  const chars = db.listCharacters(guildId);
  for (const c of chars) await syncCharacter(client, db, c);
  return chars.length;
}

const SHEETS_HEADER = [
  '📜 **Character sheets**',
  'The bot keeps one message per character here and edits it whenever a sheet changes.',
  'Players change their sheets with `/sheet` and `/status`; nothing typed here changes a sheet.',
  '`/dm refresh-sheets` reposts every sheet if messages get deleted.',
].join('\n');

const SCREEN_HEADER = [
  '🎲 **DM Screen**: only GMs can see this channel. Roll here and players never see it.',
  '**NPCs**',
  '• `/npc import`: paste a Savage Worlds stat block (attributes, skills, Pace/Parry/Toughness, weapons are read from it)',
  "• `/npc attack`: roll Fighting vs the target's Parry (or Shooting vs 4), damage vs Toughness, and optionally apply Shaken/Wounds",
  '• `/npc trait` · `/npc damage` · `/npc view` · `/npc list` · `/npc copy` · `/npc reset`',
  '**Players**',
  '• `/dm trait`: roll a trait for one character or the whole party (e.g. Spirit vs Fear, secret Notice)',
  '• `/dm roll`: any dice, hidden',
  '• `/gm benny give` · `/gm benny gm` · `/gm benny reset` at session start',
  '**Combat**: run `/gm init start`, `/gm init add`, `/gm init deal` in the table channel so everyone sees the cards.',
  'GM commands used in any other channel reply only to you. Add `reveal: True` to announce a result to the table.',
].join('\n');

/**
 * Create (or repair) the private category and its two channels.
 * Visible to: the bot, the person running setup (userId, if any), the GM role, and server admins.
 */
export async function setupDmScreen({ guild, client, db, gmRole = null, userId = null, reason = 'DM screen setup' }) {
  const me = guild.members.me ?? (await guild.members.fetchMe());
  const settings = db.getSettings(guild.id);
  const view = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory];

  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: me.id,
      allow: [...view, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks],
    },
  ];
  if (userId) overwrites.push({ id: userId, allow: [...view, PermissionFlagsBits.SendMessages] });
  if (gmRole) overwrites.push({ id: gmRole.id, allow: [...view, PermissionFlagsBits.SendMessages] });
  const created = [];

  let category = await fetchChannel(client, settings.category_id);
  if (!category) {
    category = await guild.channels.create({ name: 'DM Screen', type: ChannelType.GuildCategory, permissionOverwrites: overwrites, reason });
    db.setSetting(guild.id, 'category_id', category.id);
  }

  let screen = await fetchChannel(client, settings.dm_screen_channel_id);
  if (!screen) {
    screen = await guild.channels.create({
      name: 'dm-screen',
      type: ChannelType.GuildText,
      parent: category.id,
      topic: 'Hidden GM rolls. Players cannot see this channel.',
      permissionOverwrites: overwrites,
      reason,
    });
    db.setSetting(guild.id, 'dm_screen_channel_id', screen.id);
    const msg = await screen.send(SCREEN_HEADER);
    await msg.pin().catch(() => {}); // needs Pin Messages; optional
    created.push(screen);
  }

  let sheets = await fetchChannel(client, settings.sheets_channel_id);
  if (!sheets) {
    sheets = await guild.channels.create({
      name: 'character-sheets',
      type: ChannelType.GuildText,
      parent: category.id,
      topic: 'Character sheets, kept up to date by the bot.',
      permissionOverwrites: overwrites,
      reason,
    });
    db.setSetting(guild.id, 'sheets_channel_id', sheets.id);
    const msg = await sheets.send(SHEETS_HEADER);
    await msg.pin().catch(() => {});
    created.push(sheets);
  }

  if (gmRole) db.setSetting(guild.id, 'gm_role_id', gmRole.id);
  return { screen, sheets, created };
}
