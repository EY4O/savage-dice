// Saved rolls: save a roll you make a lot ("sword": an attack with your Long sword at +1) and fire it
// with `/r sword`. They also show up as ⭐ buttons under your sheet.
// /saved save | list | delete   ·   /r name:<saved roll> [modifier]
import { SlashCommandBuilder } from 'discord.js';
import { roll, DiceError } from '../dice.js';
import { ephemeral, esc } from '../util.js';
import { traitText } from '../rollPanel.js';
import { attackResult } from './attack.js';
import { getTrait } from '../swade.js';

export const data = new SlashCommandBuilder()
  .setName('saved')
  .setDescription('Save rolls you make a lot, then fire them with /r')
  .addSubcommand((s) => s.setName('save').setDescription('Save a roll: pick ONE of trait, weapon or dice')
    .addStringOption((o) => o.setName('name').setDescription('Short name to call it by, e.g. "sword" or "spot"').setRequired(true).setMaxLength(30))
    .addStringOption((o) => o.setName('trait').setDescription('A skill or attribute, e.g. Notice').setAutocomplete(true).setMaxLength(60))
    .addStringOption((o) => o.setName('weapon').setDescription('An attack with a weapon on your sheet').setAutocomplete(true))
    .addStringOption((o) => o.setName('dice').setDescription('Any dice, e.g. 2d6+1').setMaxLength(60))
    .addIntegerOption((o) => o.setName('modifier').setDescription('Always add this, e.g. +1 for a magic sword').setMinValue(-20).setMaxValue(20))
    .addIntegerOption((o) => o.setName('tn').setDescription('Target number (default 4)').setMinValue(-10).setMaxValue(50)))
  .addSubcommand((s) => s.setName('list').setDescription('Your saved rolls'))
  .addSubcommand((s) => s.setName('delete').setDescription('Delete a saved roll')
    .addStringOption((o) => o.setName('roll').setDescription('Which one').setRequired(true).setAutocomplete(true)));

export const rData = new SlashCommandBuilder()
  .setName('r')
  .setDescription('Quick roll: fire one of your saved rolls (save them with /saved save)')
  .addStringOption((o) => o.setName('roll').setDescription('Your saved roll').setRequired(true).setAutocomplete(true))
  .addIntegerOption((o) => o.setName('modifier').setDescription('Extra modifier this time, e.g. -2 for cover').setMinValue(-20).setMaxValue(20));

/** Words for a saved roll, e.g. "Long sword attack +1". */
export function describe(spec) {
  const mod = spec.modifier ? ` ${spec.modifier > 0 ? '+' : ''}${spec.modifier}` : '';
  const tn = spec.tn && spec.tn !== 4 ? ` (TN ${spec.tn})` : '';
  if (spec.kind === 'trait') return `${spec.trait} roll${mod}${tn}`;
  if (spec.kind === 'attack') return `${spec.weapon} attack${mod}`;
  return `${spec.dice}`;
}

/** Make a saved roll for a character (dice rolls don't need one). extra: this time's modifier. */
export function runSaved(db, char, saved, extra = 0) {
  const { spec } = saved;
  const modifier = (spec.modifier ?? 0) + extra;
  if (spec.kind === 'trait') {
    if (!char) return { error: 'You need a character for that roll. Make one with `/sheet create`.' };
    return { content: `${traitText(char, spec.trait, { modifier, tn: spec.tn ?? 4 })}\n-# ⭐ ${esc(saved.name)}` };
  }
  if (spec.kind === 'attack') {
    if (!char) return { error: 'You need a character for that roll. Make one with `/sheet create`.' };
    const weapon = char.weapons.find((w) => w.name.toLowerCase() === spec.weapon.toLowerCase());
    if (!weapon) return { error: `**${esc(char.name)}** has no weapon called **${esc(spec.weapon)}** any more. Save it again with \`/saved save\`.` };
    const res = attackResult(db, char, weapon, { modifier });
    return res.error ? res : { content: `${res.content}\n-# ⭐ ${esc(saved.name)}` };
  }
  try {
    const expr = modifier ? `${spec.dice}${modifier > 0 ? '+' : ''}${modifier}` : spec.dice;
    const r = roll(expr);
    return { content: `🎲 **${esc(char?.name ?? 'Roll')}** · ⭐ ${esc(saved.name)} (${esc(expr)})\n${r.breakdown} = **${r.total}**` };
  } catch (err) {
    if (err instanceof DiceError) return { error: `⚠️ ${err.message}` };
    throw err;
  }
}

export async function execute(interaction, { db }) {
  const o = interaction.options;
  const sub = o.getSubcommand();
  const { guildId } = interaction;
  const userId = interaction.user.id;

  if (sub === 'list') {
    const list = db.listSaved(guildId, userId);
    if (!list.length) return interaction.reply(ephemeral('No saved rolls yet. Try `/saved save name:spot trait:Notice`, then `/r spot`.'));
    return interaction.reply(ephemeral(['⭐ **Your saved rolls** (fire one with `/r`):', ...list.map((s) => `• **${esc(s.name)}**: ${esc(describe(s.spec))}`)].join('\n')));
  }

  if (sub === 'delete') {
    const name = o.getString('roll', true);
    return interaction.reply(ephemeral(db.deleteSaved(guildId, userId, name) ? `🗑️ Deleted **${esc(name)}**.` : `You have no saved roll called **${esc(name)}**.`));
  }

  // save
  const name = o.getString('name', true).trim();
  const picked = ['trait', 'weapon', 'dice'].filter((k) => o.getString(k));
  if (picked.length !== 1) return interaction.reply(ephemeral('Pick exactly one of `trait`, `weapon` or `dice`, e.g. `/saved save name:sword weapon:Long sword`.'));
  const char = db.getCharacter(guildId, userId);
  const modifier = o.getInteger('modifier') ?? 0;
  let spec;
  if (picked[0] === 'trait') {
    const trait = o.getString('trait');
    const t = getTrait(char ?? { skills: {} }, trait);
    spec = { kind: 'trait', trait: t.unskilled ? trait.trim() : t.label, modifier, tn: o.getInteger('tn') ?? 4 };
  } else if (picked[0] === 'weapon') {
    const weapon = char?.weapons.find((w) => w.name.toLowerCase() === o.getString('weapon').toLowerCase());
    if (!weapon) return interaction.reply(ephemeral(char ? `**${esc(char.name)}** has no weapon called that. Add one with \`/sheet weapon-add\`.` : 'Make a character first with `/sheet create`.'));
    spec = { kind: 'attack', weapon: weapon.name, modifier };
  } else {
    const dice = o.getString('dice').replace(/\s+/g, '');
    try {
      roll(dice); // check it parses
    } catch (err) {
      if (err instanceof DiceError) return interaction.reply(ephemeral(`⚠️ ${err.message}`));
      throw err;
    }
    spec = { kind: 'dice', dice, modifier };
  }
  if (db.listSaved(guildId, userId).length >= 25 && !db.getSaved(guildId, userId, name)) {
    return interaction.reply(ephemeral('You can keep up to 25 saved rolls. Delete one with `/saved delete` first.'));
  }
  db.saveRoll(guildId, userId, name, spec);
  return interaction.reply(ephemeral(`⭐ Saved **${esc(name)}**: ${esc(describe(spec))}. Roll it any time with \`/r roll:${name}\`, or the ⭐ button under \`/sheet view\`.`));
}

export async function executeR(interaction, { db }) {
  const o = interaction.options;
  const name = o.getString('roll', true);
  const saved = db.getSaved(interaction.guildId, interaction.user.id, name);
  if (!saved) return interaction.reply(ephemeral(`You have no saved roll called **${esc(name)}**. See yours with \`/saved list\`.`));
  const res = runSaved(db, db.getCharacter(interaction.guildId, interaction.user.id), saved, o.getInteger('modifier') ?? 0);
  if (res.error) return interaction.reply(ephemeral(res.error));
  return interaction.reply({ content: res.content, allowedMentions: { parse: [] } });
}

/** Autocomplete for `roll` (your saved rolls); everything else uses the shared one. */
export function autocompleteSaved(interaction, db, fallback) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== 'roll') return fallback(interaction, db);
  const typed = String(focused.value).toLowerCase();
  const list = db.listSaved(interaction.guildId, interaction.user.id)
    .filter((s) => s.name.toLowerCase().includes(typed))
    .slice(0, 25)
    .map((s) => ({ name: `${s.name}: ${describe(s.spec)}`.slice(0, 100), value: s.name }));
  return interaction.respond(list);
}
