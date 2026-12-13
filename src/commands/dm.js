import { SlashCommandBuilder, PermissionFlagsBits, RESTJSONErrorCodes } from 'discord.js';
import { roll, traitRoll, outcomeText, DiceError } from '../dice.js';
import { EPHEMERAL, GM_COMMAND_PERMISSION, ephemeral, esc, findTarget, formatTrait, gmReply, requireGm } from '../util.js';
import { setupDmScreen, getSheetsChannel, syncAll } from '../sheetsChannel.js';
import { rollTraitFor } from '../actions.js';
import { setupServer } from '../serverSetup.js';
import { orphanRooms, roomsEnabled, syncRooms } from '../rooms.js';

export const data = new SlashCommandBuilder()
  .setName('dm')
  .setDescription('GM tools: the private DM screen, hidden rolls, party rolls')
  .setDefaultMemberPermissions(GM_COMMAND_PERMISSION)
  .addSubcommand((s) => s.setName('setup-server').setDescription('Set up the whole server: GM role, #how-to-play, #the-table and the DM screen'))
  .addSubcommand((s) => s.setName('rooms').setDescription("Private character rooms: each hero's own channel for their player and the GMs")
    .addBooleanOption((o) => o.setName('enabled').setDescription('Turn rooms on or off for new heroes (default: on)'))
    .addBooleanOption((o) => o.setName('clean_up').setDescription("Delete rooms of heroes who were retired or deleted (and everything in them)")))
  .addSubcommand((s) => s.setName('setup').setDescription('Create the private DM Screen category: #dm-screen and #character-sheets')
    .addRoleOption((o) => o.setName('gm_role').setDescription('Role that can see the DM screen and use GM commands')))
  .addSubcommand((s) => s.setName('gm-role').setDescription('Set the GM role')
    .addRoleOption((o) => o.setName('role').setDescription('The GM role').setRequired(true)))
  .addSubcommand((s) => s.setName('refresh-sheets').setDescription('Repost or update every sheet in #character-sheets'))
  .addSubcommand((s) => s.setName('roll').setDescription('Roll any dice behind the screen')
    .addStringOption((o) => o.setName('dice').setDescription('e.g. 2d6, d8+d6, or d10 with wild:True').setRequired(true).setMaxLength(100))
    .addBooleanOption((o) => o.setName('wild').setDescription('Trait roll with a Wild Die (one die, e.g. d8+1)'))
    .addIntegerOption((o) => o.setName('tn').setDescription('Target number for a trait roll (default 4)').setMinValue(-10).setMaxValue(50))
    .addStringOption((o) => o.setName('reason').setDescription('Note to yourself').setMaxLength(100))
    .addBooleanOption((o) => o.setName('reveal').setDescription('Also post the total to the table')))
  .addSubcommand((s) => s.setName('trait').setDescription("Roll a player's trait in secret, or the whole party's (Fear, Notice, Vigor vs poison…)")
    .addStringOption((o) => o.setName('trait').setDescription('e.g. Spirit, Notice, Vigor').setRequired(true).setAutocomplete(true).setMaxLength(60))
    .addStringOption((o) => o.setName('target').setDescription('One character (default: the whole party)').setAutocomplete(true))
    .addIntegerOption((o) => o.setName('modifier').setDescription('e.g. -2 for a Fear check against a nasty horror').setMinValue(-20).setMaxValue(20))
    .addIntegerOption((o) => o.setName('tn').setDescription('Target number (default 4)').setMinValue(-10).setMaxValue(50))
    .addBooleanOption((o) => o.setName('reveal').setDescription('Post who succeeded to the table')));

const SINGLE_DIE = /^\s*d(\d+)((?:\s*[+-]\s*\d+)*)\s*$/i;

export async function execute(interaction, ctx) {
  const { db, client } = ctx;
  const sub = interaction.options.getSubcommand();
  const o = interaction.options;

  if (sub === 'setup-server') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply(ephemeral('You need the **Manage Server** permission to set up the server.'));
    }
    await interaction.deferReply({ flags: EPHEMERAL });
    const { lines, problems } = await setupServer({ guild: interaction.guild, client, db, by: interaction.user.id });
    const out = [`✅ **Server setup**`, ...lines];
    if (problems.length) {
      out.push('', '⚠️ **Couldn\'t do everything:**', ...problems.map((p) => `• ${p}`),
        '-# Usually a permission: in Server Settings → Roles, give my role Manage Channels and Manage Roles and drag it above the GM role, then run this again.');
    }
    return interaction.editReply(out.join('\n').slice(0, 2000));
  }

  if (sub === 'setup') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
      return interaction.reply(ephemeral('You need the **Manage Channels** permission to set up the DM screen.'));
    }
    await interaction.deferReply({ flags: EPHEMERAL });
    const gmRole = o.getRole('gm_role');
    let result;
    try {
      result = await setupDmScreen({
        guild: interaction.guild, client, db, gmRole, userId: interaction.user.id, reason: `DM screen set up by ${interaction.user.tag}`,
      });
    } catch (err) {
      if (err.code === RESTJSONErrorCodes.MissingPermissions || err.code === RESTJSONErrorCodes.MissingAccess) {
        return interaction.editReply("❌ I can't create channels here. Give my role **Manage Channels** and **Manage Roles**, then run this again.");
      }
      throw err;
    }
    const n = await syncAll(client, db, interaction.guildId);
    const made = result.created.length ? `Created ${result.created.map((c) => `<#${c.id}>`).join(' and ')}.` : 'Everything already existed.';
    return interaction.editReply(
      `✅ ${made} DM screen: <#${result.screen.id}> · Sheets: <#${result.sheets.id}> (${n} posted).\nOnly you${gmRole ? `, <@&${gmRole.id}>` : ''}, server admins and I can see them.`,
    );
  }

  if (sub === 'gm-role') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply(ephemeral('You need **Manage Server** to choose the GM role.'));
    }
    const role = o.getRole('role', true);
    db.setSetting(interaction.guildId, 'gm_role_id', role.id);
    return interaction.reply(ephemeral(`🎩 GM role set to <@&${role.id}>. Run \`/dm setup\` again if the DM screen channels need to let them in.`));
  }

  if (!(await requireGm(interaction, db))) return;

  if (sub === 'rooms') {
    const enabled = o.getBoolean('enabled');
    if (enabled != null) db.setSetting(interaction.guildId, 'rooms_enabled', enabled ? 1 : 0);
    await interaction.deferReply({ flags: EPHEMERAL });
    const out = [];
    if (o.getBoolean('clean_up')) {
      const stale = await orphanRooms(client, db, interaction.guildId);
      for (const ch of stale) await ch.delete(`Savage Dice: room clean-up by ${interaction.user.tag}`).catch(() => {});
      out.push(stale.length ? `🧹 Deleted ${stale.length} room${stale.length === 1 ? '' : 's'} of retired or deleted heroes: ${stale.map((c) => `#${c.name}`).join(', ')}.` : '🧹 No old rooms to clean up.');
    }
    if (roomsEnabled(db, interaction.guildId)) {
      const n = await syncRooms(client, db, interaction.guildId);
      out.push(`🏠 Character rooms are **on**: ${n} hero${n === 1 ? ' has' : 'es have'} a private room, and new heroes get one as they're made.`);
      out.push('-# Each room: the player can read it, GMs can read and write. The sheet and backstory at the top update by themselves.');
    } else {
      out.push('🏠 Character rooms are **off**: new heroes won\'t get one. Existing rooms are left as they are.');
    }
    return interaction.editReply(out.join('\n').slice(0, 2000));
  }

  if (sub === 'refresh-sheets') {
    const channel = await getSheetsChannel(client, db, interaction.guildId);
    if (!channel) return interaction.reply(ephemeral('No sheets channel yet. Run `/dm setup` first.'));
    await interaction.deferReply({ flags: EPHEMERAL });
    const n = await syncAll(client, db, interaction.guildId);
    return interaction.editReply(`🔄 Synced ${n} sheet(s) to <#${channel.id}>.`);
  }

  if (sub === 'roll') {
    const expr = o.getString('dice', true);
    const reason = o.getString('reason');
    try {
      if (o.getBoolean('wild') || o.getInteger('tn') != null) {
        const m = SINGLE_DIE.exec(expr);
        if (!m) return interaction.reply(ephemeral('For a trait roll give one die and modifiers, like `d8+1`.'));
        const modifier = (m[2].replace(/\s+/g, '').match(/[+-]\d+/g) ?? []).reduce((s, n) => s + Number(n), 0);
        const r = traitRoll(Number(m[1]), { modifier, wild: o.getBoolean('wild') ?? false, tn: o.getInteger('tn') ?? 4 });
        return gmReply(interaction, db, `🎩 ${formatTrait({ who: 'GM', label: reason ?? 'Hidden roll', r })}`,
          `🎲 The GM rolls${reason ? ` (${esc(reason)})` : ''}: ${outcomeText(r)}`);
      }
      const r = roll(expr);
      return gmReply(interaction, db, `🎩 **GM**${reason ? ` · ${esc(reason)}` : ''}\n${r.breakdown} = **${r.total}**`,
        `🎲 The GM rolls${reason ? ` (${esc(reason)})` : ''}: **${r.total}**`);
    } catch (err) {
      if (err instanceof DiceError) return interaction.reply(ephemeral(`⚠️ ${err.message}`));
      throw err;
    }
  }

  // trait: one target, or the whole party
  const traitName = o.getString('trait', true);
  const targetRaw = o.getString('target');
  const targets = targetRaw ? [findTarget(interaction, db, targetRaw)].filter(Boolean) : db.party(interaction.guildId);
  if (!targets.length) return interaction.reply(ephemeral(targetRaw ? 'No character by that name.' : 'Nobody in the party has an active character yet.'));

  const opts = { modifier: o.getInteger('modifier') ?? 0, tn: o.getInteger('tn') ?? 4 };
  const results = targets.map((c) => ({ c, ...rollTraitFor(c, traitName, opts) }));
  const hidden = results.map(({ c, label, r, note }) => formatTrait({ who: c.name, label, r, note })).join('\n\n');
  const pass = results.filter((x) => x.r.success).map((x) => esc(x.c.name));
  const fail = results.filter((x) => !x.r.success).map((x) => `${esc(x.c.name)}${x.r.critFail ? ' (critical!)' : ''}`);
  const summary = `**${esc(results[0].label.replace(' (unskilled)', ''))}${opts.tn !== 4 ? ` vs TN ${opts.tn}` : ''}**: ✅ ${pass.join(', ') || 'nobody'} · ❌ ${fail.join(', ') || 'nobody'}`;
  return gmReply(interaction, db, `🎩 Behind the screen\n${hidden}\n\n${summary}`, `🎲 ${summary}`);
}
