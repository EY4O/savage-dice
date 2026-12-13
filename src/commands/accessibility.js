// /accessibility: plain-text results for screen readers (and anyone who finds emoji noisy).
import { SlashCommandBuilder } from 'discord.js';
import { ephemeral, requireGm } from '../util.js';
import { plainText } from '../plainText.js';

export const data = new SlashCommandBuilder()
  .setName('accessibility')
  .setDescription('Plain-text results for screen readers: no emoji or symbols, everything in words')
  .addBooleanOption((o) => o.setName('plain_text').setDescription('Turn plain text on or off').setRequired(true))
  .addBooleanOption((o) => o.setName('everyone').setDescription('GM: for everyone on this server, not just you'));

const SAMPLE = '🎲 **Brannoc** · Fighting\nd8 [~~3~~] · Wild d6 [**6+2💥**] = **8** → ✅ Success';

export async function execute(interaction, { db }) {
  const on = interaction.options.getBoolean('plain_text', true);
  const everyone = interaction.options.getBoolean('everyone') ?? false;
  if (everyone) {
    if (!(await requireGm(interaction, db))) return;
    db.setSetting(interaction.guildId, 'plain_text', on ? 1 : 0);
  } else {
    db.setPlainText(interaction.guildId, interaction.user.id, on);
  }
  const who = everyone ? 'everyone on this server' : 'you';
  const lines = on
    ? [`🔤 Plain text is **on** for ${who}. Results come in words, without emoji or symbols. For example:`, '', plainText(SAMPLE)]
    : [`Plain text is **off** for ${who}.`];
  if (!on && !everyone && db.getSettings(interaction.guildId).plain_text) lines.push('It is still on for the whole server (a GM set that).');
  if (on && !everyone) lines.push('', 'This applies to results from commands and buttons you use.');
  return interaction.reply(ephemeral(lines.join('\n')));
}
