import { SlashCommandBuilder } from 'discord.js';
import { ephemeral, esc, formatTrait, resolveCharacter } from '../util.js';
import { statusLine, toughnessOf, damageVsToughness } from '../swade.js';
import { rollTraitFor, hitChanges, soak } from '../actions.js';
import { syncCharacter } from '../sheetsChannel.js';
import { soakRow } from '../combatButtons.js';

const nameOpt = (o) => o.setName('name').setDescription('Which character (default: active one)').setAutocomplete(true);
const playerOpt = (o) => o.setName('player').setDescription("GM only: another player's character");

export const data = new SlashCommandBuilder()
  .setName('status')
  .setDescription('Shaken, Wounds, Fatigue: take hits, soak, and recover')
  .addSubcommand((s) => s.setName('show').setDescription('Show current condition').addStringOption(nameOpt)
    .addUserOption((o) => o.setName('player').setDescription("Another player's character")))
  .addSubcommand((s) => s.setName('damage').setDescription('Take a hit: damage vs your Toughness gives Shaken / Wounds')
    .addIntegerOption((o) => o.setName('amount').setDescription('Damage total').setRequired(true).setMinValue(0).setMaxValue(999))
    .addIntegerOption((o) => o.setName('ap').setDescription('Armor Piercing of the attack').setMinValue(0).setMaxValue(50))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('soak').setDescription('Spend a Benny, roll Vigor: each success and raise removes a Wound from the hit')
    .addIntegerOption((o) => o.setName('wounds').setDescription('Wounds the hit caused').setRequired(true).setMinValue(1).setMaxValue(10))
    .addBooleanOption((o) => o.setName('free').setDescription("Don't spend a Benny (e.g. an Edge or GM ruling)"))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('recover').setDescription('Recover from Shaken: Spirit roll at the start of your turn, or spend a Benny')
    .addBooleanOption((o) => o.setName('benny').setDescription('Spend a Benny to remove Shaken instantly'))
    .addIntegerOption((o) => o.setName('modifier').setDescription('Situational modifier').setMinValue(-10).setMaxValue(10))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('set').setDescription('Set conditions directly (healing, rest, GM rulings)')
    .addBooleanOption((o) => o.setName('shaken').setDescription('Shaken'))
    .addIntegerOption((o) => o.setName('wounds').setDescription('Wounds 0–3').setMinValue(0).setMaxValue(3))
    .addIntegerOption((o) => o.setName('fatigue').setDescription('Fatigue 0–2 (Fatigued, Exhausted)').setMinValue(0).setMaxValue(2))
    .addBooleanOption((o) => o.setName('incapacitated').setDescription('Incapacitated'))
    .addStringOption(nameOpt).addUserOption(playerOpt));

async function save(ctx, char, fields) {
  const updated = ctx.db.updateCharacter(char.id, fields);
  await syncCharacter(ctx.client, ctx.db, updated);
  return updated;
}

export async function execute(interaction, ctx) {
  const sub = interaction.options.getSubcommand();
  const { char, error } = resolveCharacter(interaction, ctx.db, sub === 'show' ? 'read' : 'write');
  if (error) return interaction.reply(ephemeral(error));
  const o = interaction.options;
  const who = `**${esc(char.name)}**`;

  if (sub === 'show') {
    return interaction.reply(`${who}: ${statusLine(char)} · 🪙 ${char.bennies}`);
  }

  if (sub === 'damage') {
    const amount = o.getInteger('amount', true);
    const ap = o.getInteger('ap') ?? 0;
    const tough = toughnessOf(char);
    const hit = damageVsToughness(amount, tough, char.armor, ap);
    const { fields, text } = hitChanges(char, hit, true);
    const updated = Object.keys(fields).length ? await save(ctx, char, fields) : char;
    let msg = `💥 ${who} takes **${amount}** damage${ap ? ` (AP ${ap})` : ''} vs Toughness ${hit.effective} → ${text}\n${statusLine(updated)}`;
    const canSoak = hit.wounds > 0 && updated.bennies > 0;
    if (canSoak) msg += '\n-# Spend a Benny to soak it with the button below.';
    return interaction.reply({ content: msg, components: canSoak ? [soakRow({ charId: char.id, wounds: Math.min(hit.wounds, 4) })] : [] });
  }

  if (sub === 'soak') {
    const free = o.getBoolean('free') ?? false;
    if (!free && char.bennies < 1) return interaction.reply(ephemeral(`${who} has no Bennies left to soak with.`));
    const incoming = o.getInteger('wounds', true);
    const { res, removed, fields } = soak(char, incoming);
    if (!free) fields.bennies = char.bennies - 1;
    const updated = await save(ctx, char, fields);
    const result = removed ? `🛡️ Soaked **${removed}** Wound${removed > 1 ? 's' : ''}${fields.shaken === 0 ? ' and the Shaken' : ''}!` : 'No Wounds soaked.';
    return interaction.reply(`${formatTrait({ who: char.name, label: `Soak (Vigor)${free ? '' : ', spent a Benny'}`, r: res.r, note: res.note })}\n${result}\n${statusLine(updated)} · 🪙 ${updated.bennies}`);
  }

  if (sub === 'recover') {
    if (!char.shaken) return interaction.reply(ephemeral(`${who} isn't Shaken.`));
    if (o.getBoolean('benny')) {
      if (char.bennies < 1) return interaction.reply(ephemeral(`${who} has no Bennies left.`));
      const updated = await save(ctx, char, { shaken: 0, bennies: char.bennies - 1 });
      return interaction.reply(`🪙 ${who} spends a Benny and shakes it off! ${statusLine(updated)} · 🪙 ${updated.bennies}`);
    }
    const res = rollTraitFor(char, 'Spirit', { modifier: o.getInteger('modifier') ?? 0 });
    let msg = formatTrait({ who: char.name, label: 'Recover from Shaken (Spirit)', r: res.r, note: res.note });
    if (res.r.success) {
      await save(ctx, char, { shaken: 0 });
      msg += '\n💪 No longer Shaken, and can act this turn.';
    } else {
      msg += '\n😵 Still Shaken (free actions only this turn).';
    }
    return interaction.reply(msg);
  }

  // set
  const fields = {};
  if (o.getBoolean('shaken') != null) fields.shaken = o.getBoolean('shaken') ? 1 : 0;
  if (o.getInteger('wounds') != null) fields.wounds = o.getInteger('wounds');
  if (o.getInteger('fatigue') != null) fields.fatigue = o.getInteger('fatigue');
  if (o.getBoolean('incapacitated') != null) fields.incapacitated = o.getBoolean('incapacitated') ? 1 : 0;
  if (!Object.keys(fields).length) return interaction.reply(ephemeral('Pick at least one of shaken, wounds, fatigue, incapacitated.'));
  const updated = await save(ctx, char, fields);
  return interaction.reply(`✏️ ${who}: ${statusLine(updated)}`);
}
