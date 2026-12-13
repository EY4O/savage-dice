// /session: open a game session, jot notes during play, and post a recap at the end.
import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { EPHEMERAL, ephemeral, esc, isGm, requireGm } from '../util.js';
import { resetBennies, STARTING_BENNIES } from './benny.js';

export const data = new SlashCommandBuilder()
  .setName('session')
  .setDescription('Session notes and an end-of-session recap')
  .addSubcommand((s) => s.setName('start').setDescription('GM: start a session (resets Bennies)')
    .addStringOption((o) => o.setName('title').setDescription('Optional, e.g. "The heist"').setMaxLength(80))
    .addBooleanOption((o) => o.setName('bennies').setDescription(`Reset Bennies to ${STARTING_BENNIES} each (default True)`)))
  .addSubcommand((s) => s.setName('note').setDescription('Jot down something that happened')
    .addStringOption((o) => o.setName('text').setDescription('e.g. "Red stole the duke\'s signet ring"').setRequired(true).setMaxLength(300))
    .addBooleanOption((o) => o.setName('gm_only').setDescription('GM: a secret note, left out of the public recap')))
  .addSubcommand((s) => s.setName('notes').setDescription('Notes so far this session'))
  .addSubcommand((s) => s.setName('end').setDescription('GM: end the session and post the recap'))
  .addSubcommand((s) => s.setName('recap').setDescription('Show the recap of an earlier session')
    .addIntegerOption((o) => o.setName('number').setDescription('Session number (default: the last one)').setMinValue(1)));

const STAT_LABELS = [
  ['rounds', '🃏 Combat rounds'],
  ['jokers', '🃏 Jokers dealt'],
  ['bennies', '🪙 Bennies spent'],
  ['advances', '🎓 Advances taken'],
  ['tasks_won', '✅ Dramatic Tasks won'],
  ['tasks_lost', '💥 Dramatic Tasks lost'],
];

function minutesBetween(a, b) {
  const t = (s) => Date.parse(`${s.replace(' ', 'T')}Z`);
  return Math.max(0, Math.round((t(b) - t(a)) / 60000));
}

/** The recap card. includeSecret: also list GM-only notes (for the GM's private copy). */
export function recapEmbed(session, campaignName, { includeSecret = false } = {}) {
  const title = `📜 Session ${session.number}${session.title ? `: ${session.title}` : ''}`;
  const embed = new EmbedBuilder().setTitle(title.slice(0, 256)).setColor(0xc9a227);
  const head = [];
  if (campaignName) head.push(`**${esc(campaignName)}**`);
  if (session.ended_at) {
    const mins = minutesBetween(session.started_at, session.ended_at);
    head.push(`Played for ${Math.floor(mins / 60)}h ${mins % 60}m`);
  }
  const notes = session.notes.filter((n) => includeSecret || !n.gm);
  const noteLines = notes.map((n) => `• ${n.gm ? '🔒 ' : ''}${esc(n.text)} · *${esc(n.by)}*`);
  embed.setDescription([head.join(' · '), '', noteLines.length ? noteLines.join('\n') : '*No notes this session.*'].join('\n').slice(0, 4096));
  const stats = STAT_LABELS.filter(([k]) => session.stats[k]).map(([k, label]) => `${label}: **${session.stats[k]}**`);
  if (stats.length) embed.addFields({ name: 'By the numbers', value: stats.join('\n') });
  embed.setFooter({ text: `Started ${session.started_at} UTC` });
  return embed;
}

export async function execute(interaction, { db, client }) {
  const o = interaction.options;
  const sub = o.getSubcommand();
  const guildId = interaction.guildId;
  const campaign = db.currentCampaign(guildId);
  const open = db.currentSession(guildId);
  const gm = isGm(interaction, db);

  if (sub === 'note') {
    if (!open) return interaction.reply(ephemeral('No session is running. The GM starts one with `/gm session start`.'));
    const secret = Boolean(o.getBoolean('gm_only'));
    if (secret && !gm) return interaction.reply(ephemeral('Only the GM can make secret notes.'));
    const by = interaction.member?.displayName ?? interaction.user.username;
    open.notes.push({ by, text: o.getString('text', true).trim(), gm: secret, at: new Date().toISOString() });
    db.saveSession(open);
    return interaction.reply(ephemeral(`📝 Noted${secret ? ' (GM only)' : ''}. ${open.notes.length} note${open.notes.length === 1 ? '' : 's'} this session.`));
  }

  if (sub === 'notes') {
    if (!open) return interaction.reply(ephemeral('No session is running.'));
    return interaction.reply({ embeds: [recapEmbed(open, campaign?.name, { includeSecret: gm })], flags: EPHEMERAL });
  }

  if (sub === 'recap') {
    const number = o.getInteger('number');
    const s = number ? db.getSessionByNumber(guildId, number) : db.listSessions(guildId).find((x) => x.ended_at);
    if (!s) return interaction.reply(ephemeral(number ? `No session ${number} in this campaign.` : 'No finished sessions yet.'));
    return interaction.reply({ embeds: [recapEmbed(s, campaign?.name)], allowedMentions: { parse: [] } });
  }

  if (!(await requireGm(interaction, db))) return;

  if (sub === 'start') {
    const s = db.startSession(guildId, o.getString('title')?.trim() ?? '');
    const lines = [`🎬 **Session ${s.number}${s.title ? `: ${esc(s.title)}` : ''}${campaign ? ` of ${esc(campaign.name)}` : ''} begins!**`];
    if (open) lines.push(`-# Session ${open.number} was still open, so it's been closed (\`/session recap number:${open.number}\` to see it).`);
    if (o.getBoolean('bennies') ?? true) {
      const n = await resetBennies(db, client, guildId);
      lines.push(`🪙 Everyone has ${STARTING_BENNIES} Bennies. GM pool: ${n}.`);
    }
    lines.push('📝 Anyone can jot down what happens with `/session note`. The GM posts the recap with `/gm session end`.');
    return interaction.reply({ content: lines.join('\n'), allowedMentions: { parse: [] } });
  }

  // end
  if (!open) return interaction.reply(ephemeral('No session is running.'));
  const ended = db.endSession(open.id);
  await interaction.reply({ content: '🏁 **Session over!** Here\'s what happened:', embeds: [recapEmbed(ended, campaign?.name)], allowedMentions: { parse: [] } });
  if (ended.notes.some((n) => n.gm)) {
    await interaction.followUp({ content: 'Your copy, with GM-only notes:', embeds: [recapEmbed(ended, campaign?.name, { includeSecret: true })], flags: EPHEMERAL });
  }
}
