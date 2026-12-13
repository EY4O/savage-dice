// One-step server setup: runs by itself when the bot joins a server, and from /dm setup-server.
// Safe to run again: anything that already exists is kept, anything missing is (re)made, and
// channel access is put back the way it should be.
//
// It makes (or finds):
//   • a GM role (reuses one called GM / DM / Game Master / Dungeon Master / Narrator), given to the server owner
//   • a Players role (reuses one called Players / Player / Party / PCs)
//   • a public "Savage Worlds" category with #how-to-play (read-only welcome) and #the-table
//   • the private DM Screen category: #dm-screen and #character-sheets
// Who sees what is decided by roles only:
//   • Players and GMs can see #how-to-play (read) and #the-table (read and write)
//   • only GMs (and server admins, whom Discord always lets in) can see the DM Screen
// Each step that fails (usually a missing permission) is reported and the rest still run.
import { ChannelType, OverwriteType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { fetchChannel, setupDmScreen, syncAll } from './sheetsChannel.js';
import { GM_COMMAND_PERMISSION } from './util.js';
import { roomsEnabled, syncRooms } from './rooms.js';
import { helpPage } from './commands/help.js';
import { ensureBuilderCard } from './heroBuilder.js';
import { ensureVoiceChannels } from './voice.js';

export const GM_ROLE_NAMES = ['gm', 'gms', 'game master', 'dm', 'dungeon master', 'narrator'];
export const PLAYER_ROLE_NAMES = ['players', 'player', 'party', 'pcs', 'pc'];

const WELCOME = [
  '🎲 **Welcome to the table!** This server plays **Savage Worlds**, and I\'m **Savage Dice**, the bot that rolls the dice and keeps the character sheets.',
  '',
  '🎓 **Never played?** Go to the table channel and type `/tutorial start`. It\'s a 10-minute practice game with ready-made heroes, and I explain everything as you go.',
  '🧙 **Ready to play?** Make your hero with `/sheet create`.',
  '❓ **Stuck?** `/help` any time.',
].join('\n');

const TABLE_HELLO = [
  '🎲 **Savage Dice is ready!**',
  '• New here? `/tutorial start` for a guided practice game.',
  '• GM: `/gm campaign new` starts the real thing; `/gm session start` at the start of each game night.',
].join('\n');

const READ = { ViewChannel: true, ReadMessageHistory: true };

/** Game reminders (/schedule) ping the GM and Players roles, which only works if they can be mentioned. */
async function mentionable(role, step, reason) {
  if (role.mentionable !== false) return;
  await step(`Let <@&${role.id}> be pinged for game reminders (my role must be above it)`, () => role.setMentionable(true, reason));
}

/** Find a role: the one saved in settings, else one with a familiar name, else make it. */
async function findOrMakeRole(guild, db, { key, names, create, reason }) {
  const saved = db.getSettings(guild.id)[key];
  if (saved) {
    const existing = await guild.roles.fetch(saved).catch(() => null);
    if (existing) return { role: existing, made: false };
  }
  const byName = guild.roles.cache.find((r) => names.includes(r.name.toLowerCase()) && !r.managed);
  if (byName) return { role: byName, made: false };
  const role = await guild.roles.create({ ...create, reason });
  return { role, made: true };
}

/**
 * Put a channel's access right. roles: {id: 'write' | 'read'}. With dropMembers, personal (per-person)
 * overrides are removed, except the bot's own, so access comes from roles only. Returns how many were removed.
 */
async function setAccess(channel, botId, roles, { dropMembers = false, reason } = {}) {
  for (const [id, level] of Object.entries(roles)) {
    await channel.permissionOverwrites.edit(id, { ...READ, SendMessages: level === 'write' }, { reason });
  }
  let dropped = 0;
  if (dropMembers) {
    for (const o of [...channel.permissionOverwrites.cache.values()]) {
      if (o.type === OverwriteType.Member && o.id !== botId) {
        await channel.permissionOverwrites.delete(o.id, reason);
        dropped++;
      }
    }
  }
  return dropped;
}

async function makeTableChannels(guild, client, db, reason) {
  const settings = db.getSettings(guild.id);
  const me = guild.members.me ?? (await guild.members.fetchMe());
  const made = [];

  let category = await fetchChannel(client, settings.table_category_id);
  if (!category) {
    category = await guild.channels.create({ name: 'Savage Worlds', type: ChannelType.GuildCategory, reason });
    db.setSetting(guild.id, 'table_category_id', category.id);
  }

  let howto = await fetchChannel(client, settings.howto_channel_id);
  if (!howto) {
    howto = await guild.channels.create({
      name: 'how-to-play',
      type: ChannelType.GuildText,
      parent: category.id,
      topic: 'Start here: how this server plays, and how to use the dice bot.',
      // Read-only for everyone but the bot, so the welcome stays on top.
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.SendMessages] },
        { id: me.id, allow: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ViewChannel] },
      ],
      reason,
    });
    db.setSetting(guild.id, 'howto_channel_id', howto.id);
    made.push(howto);
  }

  let table = await fetchChannel(client, settings.table_channel_id);
  if (!table) {
    table = await guild.channels.create({
      name: 'the-table',
      type: ChannelType.GuildText,
      parent: category.id,
      topic: 'Where the game happens: rolls, fights and story.',
      reason,
    });
    db.setSetting(guild.id, 'table_channel_id', table.id);
    made.push(table);
  }

  // Post the welcome and hello only in channels made just now (so a re-run doesn't repeat them).
  if (made.includes(howto)) {
    const msg = await howto.send({ content: WELCOME.replace('the table channel', `<#${table.id}>`), embeds: helpPage('start').embeds });
    await msg.pin().catch(() => {});
  }
  if (made.includes(table)) await table.send(TABLE_HELLO);
  // The "Make my hero" buttons, under the welcome (posted once, kept up to date after).
  await ensureBuilderCard(client, db, guild.id);
  return { category, howto, table, made, botId: me.id };
}

/**
 * Set the server up. by: the id of whoever asked (null when it runs on join).
 * Returns {lines, problems}: what was done, and what couldn't be.
 */
export async function setupServer({ guild, client, db, by = null }) {
  const reason = by ? 'Savage Dice server setup (asked for by a server manager)' : 'Savage Dice joined: automatic server setup';
  const lines = [];
  const problems = [];
  const step = async (what, fn) => {
    try {
      return await fn();
    } catch (err) {
      problems.push(`${what}: ${err.message ?? err}`);
      return null;
    }
  };

  // ---- roles ----
  const gm = await step('GM role (needs Manage Roles)', () => findOrMakeRole(guild, db, {
    key: 'gm_role_id', names: GM_ROLE_NAMES, reason,
    create: { name: 'GM', colors: { primaryColor: 0xc9a227 }, hoist: true, mentionable: true },
  }));
  if (gm) {
    db.setSetting(guild.id, 'gm_role_id', gm.role.id);
    lines.push(gm.made ? `🎩 Made the <@&${gm.role.id}> role.` : `🎩 GMs: <@&${gm.role.id}>.`);
    // GM-only commands (/dm, /npc) are hidden from anyone without GM_COMMAND_PERMISSION; give it to GMs.
    await step(`Let GMs see the GM-only commands (my role must be above <@&${gm.role.id}>)`, async () => {
      const perms = new PermissionsBitField(gm.role.permissions ?? 0n);
      if (!perms.has(GM_COMMAND_PERMISSION)) {
        await gm.role.setPermissions(perms.add(GM_COMMAND_PERMISSION), reason);
        lines.push(`🙈 \`/dm\` and \`/npc\` are hidden from players: only <@&${gm.role.id}> (and admins) see them.`);
      }
    });
    await mentionable(gm.role, step, reason);
    // Only the server owner is made GM automatically; anyone else gets the role from a person.
    await step(`Give the GM role to the server owner (my role must be above <@&${gm.role.id}>)`, async () => {
      const owner = await guild.members.fetch(guild.ownerId);
      if (!owner.roles.cache.has(gm.role.id)) {
        await owner.roles.add(gm.role, reason);
        lines.push(`🎩 Gave the server owner <@${guild.ownerId}> the GM role.`);
      }
    });
  }

  const players = await step('Players role (needs Manage Roles)', () => findOrMakeRole(guild, db, {
    key: 'player_role_id', names: PLAYER_ROLE_NAMES, reason,
    create: { name: 'Players', colors: { primaryColor: 0x57f287 }, hoist: true, mentionable: true },
  }));
  if (players) {
    db.setSetting(guild.id, 'player_role_id', players.role.id);
    await mentionable(players.role, step, reason);
    lines.push(players.made
      ? `🧙 Made the <@&${players.role.id}> role. Give it to everyone who plays.`
      : `🧙 Players: <@&${players.role.id}>.`);
  }

  // ---- public channels: players and GMs ----
  const table = await step('Table channels (needs Manage Channels)', () => makeTableChannels(guild, client, db, reason));
  if (table) {
    lines.push(table.made.length
      ? `📣 Made ${table.made.map((c) => `<#${c.id}>`).join(' and ')}.`
      : `📣 Table channels: <#${table.howto.id}> and <#${table.table.id}>.`);
    const roleIds = [players?.role.id, gm?.role.id].filter(Boolean);
    await step('Let players into the table channels (needs Manage Roles)', async () => {
      const writers = Object.fromEntries(roleIds.map((id) => [id, 'write']));
      await setAccess(table.category, table.botId, writers, { reason });
      await setAccess(table.table, table.botId, writers, { reason });
      await setAccess(table.howto, table.botId, Object.fromEntries(roleIds.map((id) => [id, id === gm?.role.id ? 'write' : 'read'])), { reason });
    });
    const vc = await step('Voice channels (needs Manage Channels)', () => ensureVoiceChannels(client, db, guild.id, reason, guild));
    if (vc) {
      lines.push(`🔊 Voice: <#${vc.table.id}> for the whole table, and <#${vc.private.id}> for GMs only (\`/gm private invite\` lets one player in for a private word).`);
    }
  }

  // ---- private DM screen: GM role only ----
  const screen = await step('DM screen (needs Manage Channels)', () => setupDmScreen({ guild, client, db, gmRole: gm?.role ?? null, reason }));
  if (screen) {
    lines.push(`🔒 Only GMs see <#${screen.screen.id}> (hidden rolls) and <#${screen.sheets.id}> (live sheets).`);
    await step('Lock the DM screen to the GM role (needs Manage Roles)', async () => {
      const me = guild.members.me ?? (await guild.members.fetchMe());
      const category = await fetchChannel(client, db.getSettings(guild.id).category_id);
      const gmOnly = gm ? { [gm.role.id]: 'write' } : {};
      let dropped = 0;
      for (const ch of [category, screen.screen, screen.sheets].filter(Boolean)) {
        dropped += await setAccess(ch, me.id, gmOnly, { dropMembers: Boolean(gm), reason });
      }
      if (dropped) lines.push(`🔒 Removed ${dropped} personal access override${dropped === 1 ? '' : 's'}: GMs get in through the GM role now.`);
    });
    await step('Post character sheets', () => syncAll(client, db, guild.id));
  }

  // ---- private character rooms (made as heroes are created; this catches existing ones) ----
  if (roomsEnabled(db, guild.id)) {
    const n = await step('Character rooms (needs Manage Channels)', () => syncRooms(client, db, guild.id));
    if (n != null) {
      lines.push(n
        ? `🏠 ${n} hero${n === 1 ? ' has' : 'es have'} a private room: only their player (read-only) and GMs can see it.`
        : '🏠 Each hero gets a private room when they\'re created: only their player (read-only) and GMs can see it.');
    }
  }
  lines.push('-# Server admins and the owner can always see every channel: Discord doesn\'t let bots hide channels from them.');

  return { lines, problems, table: table?.table ?? null };
}
