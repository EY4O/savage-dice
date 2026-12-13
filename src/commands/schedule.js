// /schedule: the next game night. Shown in everyone's own time zone, with a reminder ping beforehand
// and one when it starts. Can repeat weekly or every other week.
import { SlashCommandBuilder } from 'discord.js';
import { ephemeral, requireGm } from '../util.js';
import { ScheduleError, parseWhen, pingFor, zoneChoices } from '../schedule.js';
import { SCHEDULE_CHANNEL_NAME, describeSchedule, refreshScheduleCard } from '../scheduleChannel.js';

// The early reminder, in minutes before the game. There's always a ping when it starts too.
export const REMIND_CHOICES = [
  { name: '15 minutes before', value: 15 },
  { name: '30 minutes before', value: 30 },
  { name: '1 hour before (default)', value: 60 },
  { name: '2 hours before', value: 120 },
  { name: '3 hours before', value: 180 },
  { name: 'The day before (24 hours)', value: 1440 },
  { name: 'Two days before', value: 2880 },
  { name: 'A week before', value: 10080 },
  { name: 'No early ping, only when it starts', value: 0 },
];

export const data = new SlashCommandBuilder()
  .setName('schedule')
  .setDescription('When is the next game? Shown in everyone\'s own time zone, with reminders')
  .addSubcommand((s) => s.setName('show').setDescription('When the next game is'))
  .addSubcommand((s) => s.setName('set').setDescription('GM: set the next game (and whether it repeats)')
    .addStringOption((o) => o.setName('date').setDescription('e.g. friday, tomorrow, Dec 20, 20 December, 2026-12-20').setRequired(true).setMaxLength(30))
    .addStringOption((o) => o.setName('time').setDescription('e.g. 19:30 or 7:30pm').setRequired(true).setMaxLength(10))
    .addStringOption((o) => o.setName('timezone').setDescription('Your time zone, e.g. Europe/London (remembered after the first time)').setAutocomplete(true))
    .addStringOption((o) => o.setName('repeat').setDescription('Does it repeat? (default: no)')
      .addChoices({ name: 'No, just once', value: '0' }, { name: 'Every week', value: '7' }, { name: 'Every other week', value: '14' }))
    .addIntegerOption((o) => o.setName('remind').setDescription('When to ping everyone before the game (default: 1 hour before)')
      .addChoices(...REMIND_CHOICES))
    .addStringOption((o) => o.setName('note').setDescription('e.g. "Session 4: the heist. Bring snacks!"').setMaxLength(200)))
  .addSubcommand((s) => s.setName('cancel').setDescription('GM: cancel the next game (and any repeats)'));

const describe = describeSchedule;

export async function execute(interaction, { db, client }) {
  const o = interaction.options;
  const sub = o.getSubcommand();
  const guildId = interaction.guildId;

  if (sub === 'show') {
    const s = db.getSchedule(guildId);
    return interaction.reply(s ? { content: describe(s), allowedMentions: { parse: [] } } : ephemeral('No game is scheduled yet. The GM can set one with `/gm schedule set`.'));
  }

  if (!(await requireGm(interaction, db))) return;

  if (sub === 'cancel') {
    const s = db.getSchedule(guildId);
    if (!s) return interaction.reply(ephemeral('No game is scheduled.'));
    db.endSchedule(guildId);
    await interaction.reply({ content: `❌ The game on <t:${s.at}:F> is cancelled${s.repeat_days ? ', and so are the repeats' : ''}.`, allowedMentions: { parse: [] } });
    await refreshScheduleCard(client, db, guildId);
    return;
  }

  // set
  const settings = db.getSettings(guildId);
  const tz = o.getString('timezone') ?? settings.timezone;
  if (!tz) return interaction.reply(ephemeral('Which time zone are you in? Add `timezone:` (e.g. Europe/London or America/New_York). I\'ll remember it next time.'));
  let at;
  try {
    at = parseWhen({ date: o.getString('date', true), time: o.getString('time', true), tz });
  } catch (err) {
    if (err instanceof ScheduleError) return interaction.reply(ephemeral(`⚠️ ${err.message}`));
    throw err;
  }
  if (at <= Math.floor(Date.now() / 1000)) return interaction.reply(ephemeral(`⚠️ <t:${at}:F> is in the past. Pick a time that's still ahead.`));
  if (o.getString('timezone')) db.setSetting(guildId, 'timezone', tz);

  const s = db.saveSchedule({
    guild_id: guildId,
    at,
    timezone: tz,
    note: o.getString('note'),
    repeat_days: Number(o.getString('repeat') ?? 0),
    remind_minutes: o.getInteger('remind') ?? 60,
    channel_id: settings.table_channel_id ?? interaction.channelId,
  });
  const where = s.channel_id === interaction.channelId ? '' : ` Reminders go to <#${s.channel_id}>.`;
  const ping = pingFor(settings).text;
  // Show it to the table here, and keep the read-only #next-game card up to date (made the first time).
  await interaction.deferReply();
  const card = await refreshScheduleCard(client, db, guildId, { create: true });
  const cardLine = card.channel
    ? `\n📌 ${card.made ? 'Made' : 'Updated'} <#${card.channel.id}>: it always shows the next game, and only I post there.`
    : `\n-# I couldn't make a #${SCHEDULE_CHANNEL_NAME} channel to pin this in (I need Manage Channels).`;
  return interaction.editReply({
    content: `${describe(s)}${where}${ping ? `\n-# Reminders ping ${ping}.` : ''}${cardLine}`,
    allowedMentions: { parse: [] },
  });
}

export function autocompleteSchedule(interaction, db, fallback) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== 'timezone') return fallback(interaction, db);
  return interaction.respond(zoneChoices(focused.value, db.getSettings(interaction.guildId).timezone));
}
