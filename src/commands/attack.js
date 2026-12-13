import { SlashCommandBuilder } from 'discord.js';
import { DiceError } from '../dice.js';
import { EPHEMERAL, ephemeral, esc, findNpc, formatTrait, isGm, resolveCharacter } from '../util.js';
import { resolveAttack, rollDamage, hitChanges } from '../actions.js';
import { statusLine } from '../swade.js';
import { nextIfTurn } from '../combatButtons.js';
import { markActed } from '../turns.js';

export const data = new SlashCommandBuilder()
  .setName('attack')
  .setDescription('Attack with a weapon from your sheet; rolls damage on a hit (+d6 on a raise)')
  .addStringOption((o) => o.setName('weapon').setDescription('Weapon (add them with /sheet weapon-add)').setRequired(true).setAutocomplete(true))
  .addStringOption((o) => o.setName('foe').setDescription('A foe in the current fight: rolls vs its Parry and applies the damage').setAutocomplete(true))
  .addIntegerOption((o) => o.setName('tn').setDescription("Target number: the foe's Parry for melee if the GM tells you (default 4)").setMinValue(-10).setMaxValue(50))
  .addIntegerOption((o) => o.setName('modifier').setDescription('e.g. -2 range, -4 cover, +1 gang up, +2 Joker').setMinValue(-20).setMaxValue(20))
  .addIntegerOption((o) => o.setName('damage_bonus').setDescription('Flat damage bonus, e.g. +2 for a Joker').setMinValue(-10).setMaxValue(20))
  .addStringOption((o) => o.setName('name').setDescription('Which of your characters (default: active one)').setAutocomplete(true))
  .addBooleanOption((o) => o.setName('secret').setDescription('Only you see the result'));

export const damageData = new SlashCommandBuilder()
  .setName('damage')
  .setDescription('Roll damage, e.g. Str+d6 (uses your Strength) or 2d6. All dice ace.')
  .addStringOption((o) => o.setName('formula').setDescription('e.g. Str+d8, 2d6+1, 3d6').setRequired(true).setMaxLength(60))
  .addBooleanOption((o) => o.setName('raise').setDescription('Your attack got a raise: +d6'))
  .addIntegerOption((o) => o.setName('bonus').setDescription('Flat bonus, e.g. +2 for a Joker').setMinValue(-10).setMaxValue(20))
  .addIntegerOption((o) => o.setName('ap').setDescription('Armor Piercing (shown for the GM)').setMinValue(0).setMaxValue(50))
  .addStringOption((o) => o.setName('name').setDescription('Which of your characters (default: active one)').setAutocomplete(true))
  .addBooleanOption((o) => o.setName('secret').setDescription('Only you see the result'));

export function damageLine(dmg, ap) {
  return `💥 Damage: ${dmg.breakdown} = **${dmg.total}**${ap ? ` · AP ${ap}` : ''}`;
}

export async function execute(interaction, { db }) {
  const { char, error } = resolveCharacter(interaction, db, 'read');
  if (error) return interaction.reply(ephemeral(error));
  const o = interaction.options;
  const wanted = o.getString('weapon', true).toLowerCase();
  const weapon = char.weapons.find((w) => w.name.toLowerCase() === wanted);
  if (!weapon) return interaction.reply(ephemeral(`**${esc(char.name)}** has no weapon called that. Add one with \`/sheet weapon-add\`.`));

  // A foe from the current fight: the bot knows its Parry and Toughness, so it can resolve the hit.
  let foe = null;
  if (o.getString('foe')) {
    foe = findNpc(interaction, db, o.getString('foe'));
    const inFight = foe && (db.getEncounter(interaction.guildId)?.combatants ?? []).some((c) => c.key === `npc:${foe.id}`);
    if (!foe || (!inFight && !isGm(interaction, db))) return interaction.reply(ephemeral('That foe isn\'t in the current fight. Pick one from the list.'));
    if (foe.incapacitated) return interaction.reply(ephemeral(`**${esc(foe.name)}** is already out of the fight.`));
  }

  const { content, error: err } = attackResult(db, char, weapon, {
    foe, tn: o.getInteger('tn'), modifier: o.getInteger('modifier') ?? 0, damageBonus: o.getInteger('damage_bonus') ?? 0,
  });
  if (err) return interaction.reply(ephemeral(err));
  markActed(db, interaction.guildId, `pc:${char.id}`);
  // On your turn in a fight, the result comes with a Next turn button.
  const components = o.getBoolean('secret') ? [] : nextIfTurn(db, interaction.guildId, `pc:${char.id}`);
  await interaction.reply({ content, components, flags: o.getBoolean('secret') ? EPHEMERAL : undefined, allowedMentions: { parse: [] } });
}

/** Roll an attack (and damage on a hit); against a foe, apply the result to it. Shared by /attack, sheet buttons and saved rolls. */
export function attackResult(db, char, weapon, { foe = null, tn = null, modifier = 0, damageBonus = 0 } = {}) {
  let res;
  try {
    res = resolveAttack({
      attacker: char,
      attackerWild: true,
      weapon,
      defender: foe,
      defenderIsNpc: true,
      tn: tn ?? (foe ? undefined : 4),
      modifier,
      damageBonus,
    });
  } catch (err) {
    if (err instanceof DiceError) return { error: `⚠️ ${err.message}` };
    throw err;
  }
  const vs = foe ? ` → ${esc(foe.name)}` : '';
  let content = formatTrait({ who: char.name, label: `${weapon.name} (${weapon.skill})${vs}`, r: res.atk.r, note: res.atk.note });
  if (res.dmg) content += `\n${damageLine(res.dmg, weapon.ap)}${res.atk.r.raises ? ' (includes +d6 for the raise)' : ''}`;
  if (foe && !res.dmg) content += '\n🛡️ Miss.';
  if (foe && res.hit) {
    // Apply to the foe. Show the outcome, not its Toughness.
    const wild = Boolean(foe.wild_card);
    const { fields, text } = hitChanges(foe, res.hit, wild);
    const updated = Object.keys(fields).length ? db.updateNpc(foe.id, fields) : foe;
    content += res.hit.shaken ? ` → **${esc(foe.name)}**: ${text}` : ' → it bounces off!';
    if (res.hit.shaken) content += `\n-# ${esc(foe.name)}: ${statusLine(updated, { wildCard: wild })}`;
  }
  return { content };
}

export async function executeDamage(interaction, { db }) {
  const { char, error } = resolveCharacter(interaction, db, 'read');
  const o = interaction.options;
  const formula = o.getString('formula', true);
  if (error && /str/i.test(formula)) return interaction.reply(ephemeral(error));
  let dmg;
  try {
    dmg = rollDamage(formula, char?.strength ?? 'd4', { raise: o.getBoolean('raise') ?? false, bonus: o.getInteger('bonus') ?? 0 });
  } catch (err) {
    if (err instanceof DiceError) return interaction.reply(ephemeral(`⚠️ ${err.message}`));
    throw err;
  }
  const who = char?.name ?? interaction.member?.displayName ?? interaction.user.displayName;
  await interaction.reply({
    content: `🎲 **${esc(who)}** · ${esc(formula)}${o.getBoolean('raise') ? ' + raise' : ''}\n${damageLine(dmg, o.getInteger('ap'))}`,
    flags: o.getBoolean('secret') ? EPHEMERAL : undefined,
  });
}
