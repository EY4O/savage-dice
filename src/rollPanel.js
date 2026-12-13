// Roll buttons under a character sheet: pick a skill or attribute from a menu, or click a weapon or a
// saved roll. No typing needed, which helps newcomers and phone players. Only the character's owner
// (or a GM) can use them; the result is posted for the whole table.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { ATTRIBUTES, ATTRIBUTE_NAMES } from './swade.js';
import { rollTraitFor } from './actions.js';
import { ephemeral, esc, formatTrait, isGm } from './util.js';
import { attackResult } from './commands/attack.js';
import { markActed } from './turns.js';

export const PREFIX = 'roll:';
const MAX_OPTIONS = 25; // Discord's limit per menu

/** Everything rollable on a sheet, as menu options: attributes first, then skills A–Z. */
export function traitOptions(char) {
  const attrs = ATTRIBUTES.map((a) => ({ label: `${ATTRIBUTE_NAMES[a]} ${char[a]}`, value: ATTRIBUTE_NAMES[a] }));
  const skills = Object.entries(char.skills ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => ({ label: `${k} ${v}`.slice(0, 100), value: k.slice(0, 100) }));
  return [...attrs, ...skills];
}

/** The component rows for a sheet: up to two trait menus, weapon buttons, saved-roll buttons (max 5 rows). */
export function rollComponents(char, saved = []) {
  const rows = [];
  const opts = traitOptions(char);
  for (let i = 0; i < opts.length && rows.length < 2; i += MAX_OPTIONS) {
    const part = opts.slice(i, i + MAX_OPTIONS);
    rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId(`${PREFIX}t:${char.id}:${rows.length}`)
      .setPlaceholder(rows.length ? '🎲 More skills…' : '🎲 Roll a skill or attribute…')
      .addOptions(part)));
  }
  const weapons = (char.weapons ?? []).slice(0, 5);
  if (weapons.length) {
    rows.push(new ActionRowBuilder().addComponents(weapons.map((w, i) => new ButtonBuilder()
      .setCustomId(`${PREFIX}a:${char.id}:${i}`).setLabel(`⚔️ ${w.name}`.slice(0, 80)).setStyle(ButtonStyle.Danger))));
  }
  const mine = saved.slice(0, 5);
  if (mine.length) {
    rows.push(new ActionRowBuilder().addComponents(mine.map((s) => new ButtonBuilder()
      .setCustomId(`${PREFIX}s:${s.id}:${char.id}`).setLabel(`⭐ ${s.name}`.slice(0, 80)).setStyle(ButtonStyle.Secondary))));
  }
  return rows;
}

/** A sheet message with its roll buttons. */
export function sheetWithButtons(db, char, embed) {
  return { embeds: [embed], components: rollComponents(char, db.listSaved(char.guild_id, char.user_id)) };
}

/** Roll a trait for a character; returns the message text. */
export function traitText(char, trait, { modifier = 0, tn = 4 } = {}) {
  const { label, r, note } = rollTraitFor(char, trait, { modifier, tn });
  return formatTrait({ who: char.name, label, r, note });
}

export async function handleComponent(interaction, { db }) {
  const [, kind, a, b] = interaction.customId.split(':');
  const charId = Number(kind === 's' ? b : a);
  const char = db.getById(charId);
  if (!char || char.guild_id !== interaction.guildId) return interaction.reply(ephemeral('That character no longer exists.'));
  if (char.user_id !== interaction.user.id && !isGm(interaction, db)) {
    return interaction.reply(ephemeral(`These buttons roll for **${esc(char.name)}**, so only their player (or the GM) can use them. Open your own with \`/sheet view\`.`));
  }

  let content;
  if (kind === 't') {
    content = traitText(char, interaction.values[0]);
  } else if (kind === 'a') {
    const weapon = char.weapons?.[Number(b)];
    if (!weapon) return interaction.reply(ephemeral('That weapon is no longer on the sheet. Open it again with `/sheet view`.'));
    const res = attackResult(db, char, weapon);
    if (res.error) return interaction.reply(ephemeral(res.error));
    content = `${res.content}\n-# Against a foe in a fight, use \`/attack foe:\` so its Parry and Toughness count.`;
  } else if (kind === 's') {
    const saved = db.getSavedById(Number(a));
    if (!saved || saved.user_id !== char.user_id) return interaction.reply(ephemeral('That saved roll was deleted.'));
    const { runSaved } = await import('./commands/saved.js');
    const res = runSaved(db, char, saved);
    if (res.error) return interaction.reply(ephemeral(res.error));
    content = res.content;
  } else {
    return interaction.reply(ephemeral('Unknown button.'));
  }

  markActed(db, interaction.guildId, `pc:${char.id}`);
  // A menu keeps showing what was picked, so picking the same skill twice wouldn't fire. Reset it, then post the roll.
  if (interaction.isStringSelectMenu()) {
    await interaction.update({ components: rollComponents(char, db.listSaved(char.guild_id, char.user_id)) });
    return interaction.followUp({ content, allowedMentions: { parse: [] } });
  }
  return interaction.reply({ content, allowedMentions: { parse: [] } });
}
