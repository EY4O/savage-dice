import { SlashCommandBuilder } from 'discord.js';
import { roll, traitRoll, DiceError } from '../dice.js';
import { EPHEMERAL, ephemeral, esc, formatTrait } from '../util.js';

export const data = new SlashCommandBuilder()
  .setName('roll')
  .setDescription('Roll dice. All dice ace (explode). Add wild:True for a Trait roll with a Wild Die.')
  .addStringOption((o) => o.setName('dice').setDescription('e.g. d8, d8+1, 2d6+1, d10+d6').setRequired(true).setMaxLength(100))
  .addBooleanOption((o) => o.setName('wild').setDescription('Trait roll: add a d6 Wild Die and take the higher (dice must be one die, e.g. d8+1)'))
  .addIntegerOption((o) => o.setName('tn').setDescription('Target number (default 4); shows success and raises').setMinValue(-10).setMaxValue(50))
  .addStringOption((o) => o.setName('reason').setDescription('What the roll is for').setMaxLength(100))
  .addBooleanOption((o) => o.setName('aces').setDescription('Let dice ace (default True)'))
  .addBooleanOption((o) => o.setName('secret').setDescription('Only you see the result'));

const SINGLE_DIE = /^\s*d(\d+)((?:\s*[+-]\s*\d+)*)\s*$/i;

export async function execute(interaction) {
  const o = interaction.options;
  const expr = o.getString('dice', true);
  const wild = o.getBoolean('wild');
  const tn = o.getInteger('tn');
  const who = interaction.member?.displayName ?? interaction.user.displayName;
  const reason = o.getString('reason');
  const flags = o.getBoolean('secret') ? EPHEMERAL : undefined;

  try {
    if (wild || tn != null) {
      const m = SINGLE_DIE.exec(expr);
      if (!m) return interaction.reply(ephemeral('For a Trait roll give one die and modifiers, like `d8` or `d8+1-2`.'));
      const sides = Number(m[1]);
      if (sides < 2 || sides > 100) throw new DiceError('Dice sides must be 2–100.');
      const modifier = (m[2].replace(/\s+/g, '').match(/[+-]\d+/g) ?? []).reduce((s, n) => s + Number(n), 0);
      const r = traitRoll(sides, { modifier, wild: wild ?? false, tn: tn ?? 4 });
      return interaction.reply({ content: formatTrait({ who, label: reason ?? `d${sides} trait roll`, r }), flags });
    }
    const r = roll(expr, { ace: o.getBoolean('aces') ?? true });
    const head = `🎲 **${esc(who)}**${reason ? ` · ${esc(reason)}` : ''}`;
    return interaction.reply({ content: `${head}\n${r.breakdown} = **${r.total}**`, flags });
  } catch (err) {
    if (err instanceof DiceError) return interaction.reply(ephemeral(`⚠️ ${err.message}`));
    throw err;
  }
}
