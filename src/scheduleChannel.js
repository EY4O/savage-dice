// The read-only #next-game channel: one card, kept up to date by the bot, that always shows the next
// game night. Made the first time a game is scheduled, at the very top of the server (no category).
// Everyone who can see the table can read it; only the bot posts there.
import { ChannelType, OverwriteType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { fetchChannel } from './sheetsChannel.js';
import { esc } from './util.js';
import { DAY, humanMinutes } from './schedule.js';

export const SCHEDULE_CHANNEL_NAME = '📅-next-game';
const OLD_NAMES = ['next-game']; // renamed to the new name on start
const NO_POSTING = [
  PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads,
];

/** The text of a schedule: when, how often, the note, and the reminders. Used by /schedule and the card. */
export function describeSchedule(s) {
  const repeat = s.repeat_days === 7 ? ', every week' : s.repeat_days === 14 ? ', every other week' : '';
  const lines = [
    `📅 **Next game:** <t:${s.at}:F> (<t:${s.at}:R>)${repeat}`,
    '-# That time is shown in your own time zone.',
  ];
  if (s.note) lines.push(`> ${esc(s.note)}`);
  lines.push(s.remind_minutes ? `⏰ I'll ping the table ${humanMinutes(s.remind_minutes)} before, and again when it starts.` : '⏰ I\'ll ping the table when it starts.');
  return lines.join('\n');
}

/** The card in #next-game: the next game (and the dates after it, if it repeats), or "nothing yet". */
export function scheduleCard(s) {
  if (!s) {
    return [
      '📅 **No game scheduled right now.**',
      '-# The GM sets the next one with `/gm schedule set`, and it shows up here.',
    ].join('\n');
  }
  const lines = [describeSchedule(s)];
  if (s.repeat_days) {
    const after = [1, 2, 3].map((n) => `<t:${s.at + n * s.repeat_days * DAY}:D>`);
    lines.push(`🗓️ After that: ${after.join(' · ')}`);
  }
  lines.push('', `-# Kept up to date by Savage Dice. Type \`/schedule show\` anywhere to see this too.`);
  return lines.join('\n');
}

/**
 * Who can see the new channel: the same as its category (Players and GMs), but nobody posts except the bot.
 */
function readOnlyOverwrites(guild, category, botId) {
  const out = new Map();
  for (const o of category?.permissionOverwrites.cache.values() ?? []) {
    out.set(o.id, {
      id: o.id,
      type: o.type,
      allow: new PermissionsBitField(o.allow).remove(NO_POSTING),
      deny: new PermissionsBitField(o.deny).add(NO_POSTING),
    });
  }
  const everyone = out.get(guild.roles.everyone.id);
  out.set(guild.roles.everyone.id, {
    id: guild.roles.everyone.id,
    type: OverwriteType.Role,
    allow: everyone?.allow ?? new PermissionsBitField(),
    deny: new PermissionsBitField(everyone?.deny ?? 0n).add(NO_POSTING),
  });
  out.set(botId, {
    id: botId,
    type: OverwriteType.Member,
    allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory],
  });
  return [...out.values()];
}

async function makeScheduleChannel(client, db, guildId) {
  const guild = await client.guilds.fetch(guildId);
  const settings = db.getSettings(guildId);
  const category = await fetchChannel(client, settings.table_category_id);
  const me = guild.members.me ?? (await guild.members.fetchMe());
  // Outside any category, so it sits at the very top of the channel list. It copies the Savage Worlds
  // category's access, so the same people can see it.
  const channel = await guild.channels.create({
    name: SCHEDULE_CHANNEL_NAME,
    type: ChannelType.GuildText,
    topic: 'When the next game is. Kept up to date by the bot; times show in your own time zone.',
    permissionOverwrites: readOnlyOverwrites(guild, category, me.id),
    reason: 'Savage Dice: a read-only channel for the game schedule',
  });
  await channel.setPosition(0).catch(() => {});
  db.setSetting(guildId, 'schedule_channel_id', channel.id);
  db.setSetting(guildId, 'schedule_message_id', null);
  return channel;
}

/**
 * Bring the #next-game card up to date. With create, make the channel if it's missing (needs Manage
 * Channels). Returns {channel, made, error}. Never throws: scheduling still works without the channel.
 */
export async function refreshScheduleCard(client, db, guildId, { create = false } = {}) {
  try {
    let channel = await fetchChannel(client, db.getSettings(guildId).schedule_channel_id);
    let made = false;
    if (!channel) {
      if (!create) return { channel: null, made };
      channel = await makeScheduleChannel(client, db, guildId);
      made = true;
    } else if (create && channel.parentId && channel.parentId === db.getSettings(guildId).table_category_id) {
      // Made inside the Savage Worlds category by an older version: move it to the top of the server.
      await channel.setParent(null, { lockPermissions: false, reason: 'Savage Dice: #next-game goes at the top' });
      await channel.setPosition(0).catch(() => {});
    }
    if (create && OLD_NAMES.includes(channel.name)) {
      await channel.setName(SCHEDULE_CHANNEL_NAME, 'Savage Dice: a 📅 to tell it apart').catch(() => {});
    }
    const payload = { content: scheduleCard(db.getSchedule(guildId)), allowedMentions: { parse: [] } };
    const msgId = db.getSettings(guildId).schedule_message_id;
    const msg = msgId ? await channel.messages.fetch(msgId).catch(() => null) : null;
    if (msg) {
      await msg.edit(payload);
    } else {
      const sent = await channel.send(payload);
      db.setSetting(guildId, 'schedule_message_id', sent.id);
    }
    return { channel, made };
  } catch (err) {
    console.warn(`[schedule] couldn't update #${SCHEDULE_CHANNEL_NAME} in ${guildId}: ${err.message}`);
    return { channel: null, made: false, error: err.message };
  }
}
