import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { EDGES, EDGE_TYPES, findEdge, searchEdges, hasEdge } from '../edgeinfo.js';
import { rank } from '../swade.js';
import { EPHEMERAL, ephemeral, esc } from '../util.js';

const TYPE_EMOJI = {
  Background: '🌱', Combat: '⚔️', Leadership: '🎖️', Power: '✨', Professional: '🧰', Social: '🗣️', Weird: '🔮', Legendary: '👑',
};

export const data = new SlashCommandBuilder()
  .setName('edge')
  .setDescription('Look up an Edge in plain words, or list them all')
  .addStringOption((o) => o.setName('edge').setDescription('Edge name, or what it does ("parry", "bennies"). Leave empty to list them').setAutocomplete(true).setMaxLength(60))
  .addStringOption((o) => o.setName('type').setDescription('List only one kind of Edge')
    .addChoices(...EDGE_TYPES.map((t) => ({ name: t, value: t }))))
  .addBooleanOption((o) => o.setName('share').setDescription('Post it for the whole table (default: only you see it)'));

export function edgeEmbed(edge, yourLine) {
  const embed = new EmbedBuilder()
    .setTitle(`${TYPE_EMOJI[edge.type] ?? ''} ${edge.name}`)
    .setDescription(edge.text)
    .setColor(0x3498db)
    .addFields(
      { name: '📋 Kind', value: `${edge.type} Edge`, inline: true },
      { name: '🎖️ Rank', value: edge.rank, inline: true },
      { name: '🔑 Needs', value: edge.reqs, inline: true },
    );
  if (yourLine) embed.addFields({ name: '🧙 You', value: yourLine });
  return embed.setFooter({ text: 'Plain-words summary. Full rules: SWADE core rulebook.' });
}

export function edgeListEmbed(type) {
  const types = type ? [type] : EDGE_TYPES;
  const embed = new EmbedBuilder().setTitle(type ? `${TYPE_EMOJI[type]} ${type} Edges` : '📚 All Edges').setColor(0x3498db);
  const all = Object.values(EDGES);
  if (type) {
    // One line per Edge, packed into fields of at most 1024 characters (an embed holds 6000 in all).
    const lines = all.filter((e) => e.type === type).map((e) => `**${e.name}** (${e.rank}): ${e.text}`);
    const chunks = [[]];
    for (const line of lines) {
      if ([...chunks.at(-1), line].join('\n').length > 1024) chunks.push([]);
      chunks.at(-1).push(line);
    }
    let used = 0;
    for (const [i, chunk] of chunks.entries()) {
      const value = chunk.join('\n');
      if (used + value.length > 5500) {
        embed.addFields({ name: '…', value: 'More: type in `/edge edge:` to search.' });
        break;
      }
      used += value.length;
      embed.addFields({ name: i ? '​' : 'Edges', value });
    }
  } else {
    embed.setDescription('Use `/edge edge:<name>` for the details, or `type:` for one kind with summaries.');
    embed.addFields(types.map((t) => ({ name: `${TYPE_EMOJI[t]} ${t}`, value: all.filter((e) => e.type === t).map((e) => e.name).join(', ').slice(0, 1024) })));
  }
  return embed;
}

function yourLineFor(char, edge) {
  if (!char) return null;
  if (hasEdge(char.edges, edge.name)) return `**${esc(char.name)}** has this Edge.`;
  return `**${esc(char.name)}** doesn't have it yet (you're ${rank(char.advances)}; it needs ${edge.rank}).`;
}

export async function execute(interaction, { db }) {
  const o = interaction.options;
  const flags = o.getBoolean('share') ? undefined : EPHEMERAL;
  const query = o.getString('edge');
  if (!query) return interaction.reply({ embeds: [edgeListEmbed(o.getString('type'))], flags });

  let edge = findEdge(query);
  if (!edge) {
    const matches = searchEdges(query);
    if (matches.length === 1) edge = EDGES[matches[0]];
    else if (matches.length > 1) return interaction.reply(ephemeral(`Did you mean: ${matches.slice(0, 10).map((m) => `**${m}**`).join(', ')}?`));
  }
  if (!edge) return interaction.reply(ephemeral(`No Edge matches **${esc(query)}**. Setting Edges aren't in the list; check your setting book.`));
  const char = db.getCharacter(interaction.guildId, interaction.user.id);
  return interaction.reply({ embeds: [edgeEmbed(edge, yourLineFor(char, edge))], flags });
}

export async function autocompleteEdge(interaction) {
  const typed = String(interaction.options.getFocused() ?? '');
  const choices = searchEdges(typed).slice(0, 25).map((n) => {
    const e = EDGES[n];
    return { name: `${n} (${e.type}, ${e.rank}): ${e.text}`.slice(0, 100), value: n };
  });
  return interaction.respond(choices);
}
