// /feedback: anyone can send a bug report or idea. It's saved, posted in #dm-screen for the GMs,
// and (if FEEDBACK_CHANNEL_ID is set in .env) forwarded to the bot owner's own channel.
import { SlashCommandBuilder } from 'discord.js';
import { ephemeral, esc } from '../util.js';
import { getDmScreenChannel } from '../sheetsChannel.js';

export const KINDS = {
  bug: '🐞 Bug',
  idea: '💡 Idea',
  question: '❓ Question',
  other: '💬 Other',
};
const PER_HOUR = 5;

export const data = new SlashCommandBuilder()
  .setName('feedback')
  .setDescription('Tell the GM and the bot\'s makers about a bug, an idea, or a question')
  .addStringOption((o) => o.setName('text').setDescription('What happened, or what you\'d like').setRequired(true).setMaxLength(1000))
  .addStringOption((o) => o.setName('kind').setDescription('What sort of feedback (default: idea)')
    .addChoices(...Object.entries(KINDS).map(([value, name]) => ({ name, value }))));

export const feedbackLine = (f) => `${KINDS[f.kind] ?? KINDS.other} from <@${f.user_id}> <t:${f.created_at}:R>: ${esc(f.text)}`;

export async function execute(interaction, { db, client }) {
  const text = interaction.options.getString('text', true).trim();
  const kind = interaction.options.getString('kind') ?? 'idea';
  if (!text) return interaction.reply(ephemeral('Write something in `text` first.'));
  const now = Math.floor(Date.now() / 1000);
  if (db.feedbackCountSince(interaction.guildId, interaction.user.id, now - 3600) >= PER_HOUR) {
    return interaction.reply(ephemeral(`Thanks! You've sent ${PER_HOUR} in the last hour, so please wait a bit before sending more.`));
  }
  db.addFeedback(interaction.guildId, interaction.user.id, kind, text, now);
  const line = feedbackLine({ kind, user_id: interaction.user.id, created_at: now, text });

  let toGms = false;
  try {
    const screen = await getDmScreenChannel(client, db, interaction.guildId);
    if (screen) {
      await screen.send({ content: `📬 New feedback\n${line}`.slice(0, 2000), allowedMentions: { parse: [] } });
      toGms = true;
    }
  } catch { /* no DM screen: it's still saved for /gm feedback */ }

  // The person running the bot can collect feedback from every server in one channel.
  const ownerChannel = process.env.FEEDBACK_CHANNEL_ID;
  if (ownerChannel && client?.channels) {
    try {
      const ch = await client.channels.fetch(ownerChannel);
      const where = interaction.guild?.name ? ` in **${esc(interaction.guild.name)}**` : '';
      await ch?.send({ content: `📬 Feedback${where}\n${line}`.slice(0, 2000), allowedMentions: { parse: [] } });
    } catch (err) {
      console.warn(`[feedback] could not forward to FEEDBACK_CHANNEL_ID: ${err.message}`);
    }
  }
  console.log(`[feedback] ${kind} in ${interaction.guildId}: ${text.slice(0, 200)}`);
  return interaction.reply(ephemeral(`🙏 Thanks, your ${KINDS[kind].replace(/^\S+\s/, '').toLowerCase()} was sent${toGms ? ' to the GMs' : ''}. ${kind === 'bug' ? 'It helps to say what you typed and what you expected.' : ''}`.trim()));
}
