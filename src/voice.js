// Voice channels for the game, in the "Savage Worlds" category:
//   • 🎲 Table Voice: the whole party and the GM talk here.
//   • 🔒 GM Private: only GMs can see it. `/gm private invite player:@x` lets one player in for a private
//     word (they get a direct message with a link); `/gm private end` shuts the door again.
// Made by server setup, and on start for servers set up before voice channels existed.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, OverwriteType, PermissionFlagsBits } from 'discord.js';
import { fetchChannel } from './sheetsChannel.js';
import { ephemeral, gmFlags, isGm } from './util.js';

export const PREFIX = 'vc:';
export const TABLE_VOICE_NAME = '🎲 Table Voice';
export const PRIVATE_VOICE_NAME = '🔒 GM Private';
const { ViewChannel, Connect, Speak, SendMessages, ReadMessageHistory, ManageChannels } = PermissionFlagsBits;
const TALK = [ViewChannel, Connect, Speak, SendMessages, ReadMessageHistory];

/**
 * Make (or find) both voice channels. Needs the Savage Worlds category from setup. Returns
 * {table, private, made: [channels made now]}, or null if there's no category yet.
 */
export async function ensureVoiceChannels(client, db, guildId, reason = 'Savage Dice: voice channels for the game', knownGuild = null) {
  const settings = db.getSettings(guildId);
  const category = await fetchChannel(client, settings.table_category_id);
  if (!category) return null;
  const guild = knownGuild ?? category.guild ?? (await client.guilds.fetch(guildId));
  const me = guild.members.me ?? (await guild.members.fetchMe());
  const roles = [settings.gm_role_id, settings.player_role_id].filter(Boolean);
  // Say which permission is missing, rather than Discord's bare "Missing Permissions".
  const needed = { ManageChannels: 'Manage Channels', ManageRoles: 'Manage Roles', ViewChannel: 'View Channels', Connect: 'Connect', Speak: 'Speak' };
  const missing = me.permissions ? Object.keys(needed).filter((p) => !me.permissions.has(PermissionFlagsBits[p])) : [];
  if (missing.length) throw new Error(`my role needs ${missing.map((p) => needed[p]).join(', ')}`);
  const made = [];

  let table = await fetchChannel(client, settings.table_voice_id);
  if (!table) {
    table = await guild.channels.create({
      name: TABLE_VOICE_NAME,
      type: ChannelType.GuildVoice,
      parent: category.id,
      permissionOverwrites: [
        // Whoever can see the table can talk here: same roles as the category.
        ...[...(category.permissionOverwrites?.cache.values() ?? [])].map((o) => ({ id: o.id, type: o.type, allow: o.allow, deny: o.deny })),
        ...roles.map((id) => ({ id, type: OverwriteType.Role, allow: TALK })),
      ].filter((o, i, all) => all.findLastIndex((x) => x.id === o.id) === i),
      reason,
    });
    db.setSetting(guildId, 'table_voice_id', table.id);
    made.push(table);
  }

  let priv = await fetchChannel(client, settings.private_voice_id);
  if (!priv) {
    priv = await guild.channels.create({
      name: PRIVATE_VOICE_NAME,
      type: ChannelType.GuildVoice,
      parent: category.id,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [ViewChannel] },
        ...(settings.player_role_id ? [{ id: settings.player_role_id, type: OverwriteType.Role, deny: [ViewChannel] }] : []),
        ...(settings.gm_role_id ? [{ id: settings.gm_role_id, type: OverwriteType.Role, allow: TALK }] : []),
        { id: me.id, type: OverwriteType.Member, allow: [ViewChannel, Connect, ManageChannels] },
      ],
      reason,
    });
    db.setSetting(guildId, 'private_voice_id', priv.id);
    made.push(priv);
  }
  return { table, private: priv, made };
}

/** Safe version for bot start: never throws. */
export async function ensureVoiceChannelsQuietly(client, db, guildId) {
  try {
    return await ensureVoiceChannels(client, db, guildId);
  } catch (err) {
    console.warn(`[voice] couldn't make voice channels in ${guildId}: ${err.message}`);
    return null;
  }
}

const endRow = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}end`).setLabel('End the private chat').setStyle(ButtonStyle.Secondary).setEmoji('🚪'),
);

/** /gm private invite player:@x: let one player into GM Private and send them the link. */
export async function invite(interaction, ctx) {
  const { db, client } = ctx;
  const user = interaction.options.getUser('player', true);
  if (user.bot) return interaction.reply(ephemeral('That\'s a bot, not a player.'));
  let voice;
  try {
    voice = await ensureVoiceChannels(client, db, interaction.guildId);
  } catch (err) {
    return interaction.reply(ephemeral(`⚠️ I couldn't make the private voice channel: ${err.message}. I need **Manage Channels**.`));
  }
  if (!voice) return interaction.reply(ephemeral('Run `/dm setup-server` first: the private voice channel goes in the Savage Worlds category it makes.'));
  try {
    await voice.private.permissionOverwrites.edit(user.id, { ViewChannel: true, Connect: true, Speak: true }, {
      type: OverwriteType.Member, reason: 'Savage Dice: the GM asked for a private word',
    });
  } catch (err) {
    return interaction.reply(ephemeral(`⚠️ I couldn't let them in: ${err.message}. I need **Manage Roles** (Manage Permissions) on <#${voice.private.id}>.`));
  }
  const dm = await user.send({
    content: `🔒 Your GM would like a private word. Click to join: <#${voice.private.id}>`,
    allowedMentions: { parse: [] },
  }).then(() => true, () => false);
  return interaction.reply({
    content: [
      `🔒 <@${user.id}> can now join <#${voice.private.id}>. Only they and GMs can see it.`,
      dm ? '-# I sent them a direct message with the link.' : `-# I couldn't message them (their DMs are closed), so tell them to join <#${voice.private.id}>.`,
      '-# When you\'re done, press the button or use `/gm private end`.',
    ].join('\n'),
    components: [endRow()],
    flags: gmFlags(interaction, db),
    allowedMentions: { parse: [] },
  });
}

/** Take every invited player's access away again. Returns how many lost it. */
export async function closePrivate(client, db, guildId) {
  const priv = await fetchChannel(client, db.getSettings(guildId).private_voice_id);
  if (!priv) return { priv: null, removed: 0 };
  const me = priv.guild?.members.me?.id;
  let removed = 0;
  for (const o of [...priv.permissionOverwrites.cache.values()]) {
    if (o.type === OverwriteType.Member && o.id !== me && o.id !== client.user?.id) {
      await priv.permissionOverwrites.delete(o.id, 'Savage Dice: private chat over');
      removed++;
    }
  }
  return { priv, removed };
}

function endText({ priv, removed }) {
  if (!priv) return 'There\'s no private voice channel yet. `/gm private invite` makes one.';
  if (!removed) return `🚪 Nobody else has access to <#${priv.id}> right now.`;
  return `🚪 Private chat over: ${removed} player${removed === 1 ? ' is' : 's are'} no longer let into <#${priv.id}>.\n-# If someone's still in it, right-click them and pick **Disconnect**.`;
}

export async function end(interaction, { db, client }) {
  const result = await closePrivate(client, db, interaction.guildId);
  return interaction.reply({ content: endText(result), flags: gmFlags(interaction, db), allowedMentions: { parse: [] } });
}

export async function handleComponent(interaction, { db, client }) {
  if (!isGm(interaction, db)) return interaction.reply(ephemeral('Only a GM can do that.'));
  const result = await closePrivate(client, db, interaction.guildId);
  return interaction.update({ content: endText(result), components: [], allowedMentions: { parse: [] } });
}

export const privateGroup = {
  type: 2,
  name: 'private',
  description: 'A private voice chat with one player',
  options: [
    {
      type: 1, name: 'invite', description: 'Let a player into GM Private for a private word (they get a link)',
      options: [{ type: 6, name: 'player', description: 'Who to talk to', required: true }],
    },
    { type: 1, name: 'end', description: 'Close GM Private again: invited players lose access' },
  ],
};
