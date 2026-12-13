import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { POWERS, findPower, searchPowers } from '../powerinfo.js';
import { EPHEMERAL, ephemeral, esc } from '../util.js';

export const data = new SlashCommandBuilder()
  .setName('power')
  .setDescription('Look up an arcane power in plain words, or list them all')
  .addStringOption((o) => o.setName('power').setDescription('Power name, or what it does ("heal", "fly"). Leave empty to list them').setAutocomplete(true).setMaxLength(60))
  .addBooleanOption((o) => o.setName('share').setDescription('Post it for the whole table (default: only you see it)'));

export function powerEmbed(p, yourLine) {
  const embed = new EmbedBuilder()
    .setTitle(`✨ ${p.name}`)
    .setDescription(p.text)
    .setColor(0x9b59b6)
    .addFields(
      { name: '🎖️ Rank', value: p.rank, inline: true },
      { name: '🔋 Power Points', value: p.pp, inline: true },
      { name: '📏 Range', value: p.range, inline: true },
      { name: '⏳ Lasts', value: p.duration, inline: true },
    );
  if (p.raise !== '—') embed.addFields({ name: '⬆️ With a raise', value: p.raise, inline: true });
  embed.addFields({ name: '🎲 How to use it', value: 'Roll your arcane skill (Spellcasting, Faith, Psionics…). 4 or more works. A 1 on the skill die can backfire, so ask the GM.' });
  if (yourLine) embed.addFields({ name: '🧙 You', value: yourLine });
  return embed.setFooter({ text: 'Plain-words summary. Costs and fine print: SWADE core rulebook or your setting.' });
}

export function powerListEmbed() {
  const byRank = {};
  for (const p of Object.values(POWERS)) (byRank[p.rank] ??= []).push(`${p.name} (${p.pp})`);
  return new EmbedBuilder()
    .setTitle('📚 All powers')
    .setColor(0x9b59b6)
    .setDescription('By the Rank you need. Power Point cost in brackets. Use `/power power:<name>` for details.')
    .addFields(['Novice', 'Seasoned', 'Veteran', 'Heroic', 'Master']
      .filter((r) => byRank[r])
      .map((r) => ({ name: r, value: byRank[r].join(', ').slice(0, 1024) })));
}

export async function execute(interaction, { db }) {
  const o = interaction.options;
  const flags = o.getBoolean('share') ? undefined : EPHEMERAL;
  const query = o.getString('power');
  if (!query) return interaction.reply({ embeds: [powerListEmbed()], flags });

  let p = findPower(query);
  if (!p) {
    const matches = searchPowers(query);
    if (matches.length === 1) p = POWERS[matches[0]];
    else if (matches.length > 1) return interaction.reply(ephemeral(`Did you mean: ${matches.slice(0, 10).map((m) => `**${m}**`).join(', ')}?`));
  }
  if (!p) return interaction.reply(ephemeral(`No power matches **${esc(query)}**.`));
  const char = db.getCharacter(interaction.guildId, interaction.user.id);
  const yourLine = char?.max_pp > 0 ? `**${esc(char.name)}** has ${char.power_points}/${char.max_pp} Power Points.` : null;
  return interaction.reply({ embeds: [powerEmbed(p, yourLine)], flags });
}

export async function autocompletePower(interaction) {
  const typed = String(interaction.options.getFocused() ?? '');
  const choices = searchPowers(typed).slice(0, 25).map((n) => {
    const p = POWERS[n];
    return { name: `${n} (${p.rank}, ${p.pp} PP): ${p.text}`.slice(0, 100), value: n };
  });
  return interaction.respond(choices);
}
