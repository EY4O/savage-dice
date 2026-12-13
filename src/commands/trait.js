import { SlashCommandBuilder } from 'discord.js';
import { EPHEMERAL, ephemeral, formatTrait, resolveCharacter } from '../util.js';
import { rollTraitFor } from '../actions.js';
import { markActed } from '../turns.js';

export const data = new SlashCommandBuilder()
  .setName('trait')
  .setDescription('Roll an attribute or skill from your sheet (Wild Die, wound and fatigue penalties included)')
  .addStringOption((o) => o.setName('trait').setDescription('e.g. Fighting, Notice, Vigor').setRequired(true).setAutocomplete(true).setMaxLength(60))
  .addIntegerOption((o) => o.setName('modifier').setDescription('Situational modifier, e.g. -2 for cover, +1 for support').setMinValue(-20).setMaxValue(20))
  .addIntegerOption((o) => o.setName('tn').setDescription('Target number (default 4)').setMinValue(-10).setMaxValue(50))
  .addStringOption((o) => o.setName('name').setDescription('Which of your characters (default: active one)').setAutocomplete(true))
  .addBooleanOption((o) => o.setName('secret').setDescription('Only you see the result'));

export async function execute(interaction, { db }) {
  const { char, error } = resolveCharacter(interaction, db, 'read');
  if (error) return interaction.reply(ephemeral(error));
  const o = interaction.options;
  const { label, r, note } = rollTraitFor(char, o.getString('trait', true), {
    modifier: o.getInteger('modifier') ?? 0,
    tn: o.getInteger('tn') ?? 4,
  });
  markActed(db, interaction.guildId, `pc:${char.id}`);
  await interaction.reply({
    content: formatTrait({ who: char.name, label, r, note }),
    flags: o.getBoolean('secret') ? EPHEMERAL : undefined,
  });
}
