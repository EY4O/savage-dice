import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { ATTRIBUTE_NAMES, findSkillKey } from '../swade.js';
import { findSkillInfo, searchSkills } from '../skillinfo.js';
import { EPHEMERAL, ephemeral, esc } from '../util.js';

export const data = new SlashCommandBuilder()
  .setName('skill')
  .setDescription('Look up what a skill does, in plain words (type a skill or what the player is doing)')
  .addStringOption((o) =>
    o.setName('skill').setDescription('e.g. Healing, or "lock", "trap", "sneak"').setRequired(true).setAutocomplete(true).setMaxLength(60))
  .addBooleanOption((o) => o.setName('share').setDescription('Post it for the whole table (default: only you see it)'));

const bullets = (list) => list.map((x) => `• ${x}`).join('\n');

export function skillEmbed(info, yourLine) {
  const embed = new EmbedBuilder()
    .setTitle(`${info.name} (${ATTRIBUTE_NAMES[info.attribute]})`)
    .setDescription(info.summary)
    .setColor(0xc9a227)
    .addFields(
      { name: '🎯 Use it to', value: bullets(info.uses) },
      { name: '🎲 You need', value: info.vs },
    );
  if (info.notes.length) embed.addFields({ name: '📌 Good to know', value: bullets(info.notes).slice(0, 1024) });
  if (yourLine) embed.addFields({ name: '🧙 You', value: yourLine });
  embed.setFooter({ text: "Don't have this skill? Roll a d4 and subtract 2. Full rules: SWADE core rulebook." });
  return embed;
}

export async function execute(interaction, { db }) {
  const query = interaction.options.getString('skill', true);
  let info = findSkillInfo(query);
  if (!info) {
    const matches = searchSkills(query);
    if (matches.length === 1) info = findSkillInfo(matches[0]);
    else if (matches.length > 1) {
      return interaction.reply(ephemeral(`Did you mean: ${matches.slice(0, 8).map((m) => `**${m}**`).join(', ')}?`));
    }
  }
  if (!info) return interaction.reply(ephemeral(`No skill matches **${esc(query)}**. Try a skill name, or what the player is doing (e.g. "climb", "lie", "lock").`));

  // If the caller has a character, show their own die for this skill.
  const char = db.getCharacter(interaction.guildId, interaction.user.id);
  let yourLine = null;
  if (char) {
    const key = findSkillKey(char.skills, info.name)
      ?? Object.keys(char.skills).find((k) => k.toLowerCase().startsWith(info.name.toLowerCase()));
    yourLine = key ? `**${esc(char.name)}** has ${esc(key)} **${char.skills[key]}**` : `**${esc(char.name)}** is unskilled (d4−2)`;
  }
  await interaction.reply({
    embeds: [skillEmbed(info, yourLine)],
    flags: interaction.options.getBoolean('share') ? undefined : EPHEMERAL,
  });
}

/** Autocomplete: search skill names and descriptions. */
export async function autocompleteSkill(interaction) {
  const typed = String(interaction.options.getFocused() ?? '');
  const choices = searchSkills(typed).slice(0, 25).map((k) => {
    const info = findSkillInfo(k);
    return { name: `${k} (${ATTRIBUTE_NAMES[info.attribute]}): ${info.summary}`.slice(0, 100), value: k };
  });
  return interaction.respond(choices);
}
