import { SlashCommandBuilder } from 'discord.js';
import { ephemeral, esc, findTarget, gmFlags, requireGm, resolveCharacter } from '../util.js';
import { syncCharacter } from '../sheetsChannel.js';

export const STARTING_BENNIES = 3;
export const WILD_CARD_NPC_BENNIES = 2;

export const data = new SlashCommandBuilder()
  .setName('benny')
  .setDescription('Bennies: show, spend, give, and reset at the start of a session')
  .addSubcommand((s) => s.setName('show').setDescription("Everyone's Bennies"))
  .addSubcommand((s) => s.setName('spend').setDescription('Spend one of your Bennies')
    .addStringOption((o) => o.setName('reason').setDescription('e.g. reroll Shooting').setMaxLength(100))
    .addStringOption((o) => o.setName('name').setDescription('Which character (default: active one)').setAutocomplete(true)))
  .addSubcommand((s) => s.setName('give').setDescription('GM: give a character Bennies (great roleplaying, Jokers…)')
    .addStringOption((o) => o.setName('target').setDescription('Character').setRequired(true).setAutocomplete(true))
    .addIntegerOption((o) => o.setName('amount').setDescription('Default 1; negative takes away').setMinValue(-10).setMaxValue(10))
    .addStringOption((o) => o.setName('reason').setDescription('Why').setMaxLength(100)))
  .addSubcommand((s) => s.setName('gm').setDescription("GM: adjust the GM's Benny pool (-1 to spend one)")
    .addIntegerOption((o) => o.setName('change').setDescription('e.g. -1 to spend, +1 to add').setRequired(true).setMinValue(-20).setMaxValue(20)))
  .addSubcommand((s) => s.setName('reset').setDescription(`GM: session start. Party to ${STARTING_BENNIES} each, GM pool = one per player character`));

export async function execute(interaction, ctx) {
  const { db, client } = ctx;
  const sub = interaction.options.getSubcommand();
  const o = interaction.options;
  const settings = db.getSettings(interaction.guildId);

  if (sub === 'show') {
    const party = db.party(interaction.guildId);
    const lines = party.map((c) => `• **${esc(c.name)}**: ${'🪙'.repeat(Math.min(c.bennies, 10)) || '—'} (${c.bennies})`);
    lines.push(`🎩 **GM pool**: ${settings.gm_bennies}`);
    return interaction.reply({ content: lines.join('\n'), allowedMentions: { parse: [] } });
  }

  if (sub === 'spend') {
    const { char, error } = resolveCharacter(interaction, db, 'write');
    if (error) return interaction.reply(ephemeral(error));
    if (char.bennies < 1) return interaction.reply(ephemeral(`**${esc(char.name)}** has no Bennies left.`));
    const updated = db.updateCharacter(char.id, { bennies: char.bennies - 1 });
    db.bumpStat(interaction.guildId, 'bennies');
    await interaction.reply(`🪙 **${esc(char.name)}** spends a Benny${o.getString('reason') ? `: ${esc(o.getString('reason'))}` : ''} (${updated.bennies} left)`);
    return syncCharacter(client, db, updated);
  }

  if (!(await requireGm(interaction, db))) return;

  if (sub === 'give') {
    const char = findTarget(interaction, db, o.getString('target', true));
    if (!char) return interaction.reply(ephemeral('No character by that name.'));
    const amount = o.getInteger('amount') ?? 1;
    const updated = db.updateCharacter(char.id, { bennies: Math.max(0, char.bennies + amount) });
    const verb = amount >= 0 ? `gets ${amount} Benn${amount === 1 ? 'y' : 'ies'}` : `loses ${-amount} Benn${amount === -1 ? 'y' : 'ies'}`;
    await interaction.reply({
      content: `🪙 **${esc(char.name)}** ${verb}${o.getString('reason') ? ` for ${esc(o.getString('reason'))}` : ''}! (now ${updated.bennies})`,
      allowedMentions: { parse: [] },
    });
    return syncCharacter(client, db, updated);
  }

  if (sub === 'gm') {
    const next = Math.max(0, settings.gm_bennies + o.getInteger('change', true));
    db.setSetting(interaction.guildId, 'gm_bennies', next);
    return interaction.reply({ content: `🎩 GM Benny pool: **${next}**`, flags: gmFlags(interaction, db) });
  }

  // reset
  const n = await resetBennies(db, client, interaction.guildId);
  return interaction.reply(
    `🎬 **New session!** ${n} character(s) reset to ${STARTING_BENNIES} Bennies. GM pool: ${n}. Wild Card NPCs: ${WILD_CARD_NPC_BENNIES} each.`,
  );
}

/** Start-of-session Bennies: party to 3 each, Wild Card NPCs to 2, GM pool one per hero. Returns the party size. */
export async function resetBennies(db, client, guildId) {
  const party = db.party(guildId);
  for (const c of party) {
    const updated = db.updateCharacter(c.id, { bennies: STARTING_BENNIES });
    await syncCharacter(client, db, updated);
  }
  for (const n of db.listNpcs(guildId)) {
    if (n.wild_card) db.updateNpc(n.id, { bennies: WILD_CARD_NPC_BENNIES });
  }
  db.setSetting(guildId, 'gm_bennies', party.length);
  return party.length;
}
