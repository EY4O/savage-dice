// /schedule: the next game night. Shown in everyone's own time zone, with a reminder ping beforehand
// and one when it starts. Can repeat weekly or every other week.
import { SlashCommandBuilder } from 'discord.js';
import { ephemeral, esc, requireGm } from '../util.js';
import { ScheduleError, humanMinutes, isTimeZone, parseWhen, pingFor, timeZones } from '../schedule.js';

export const data = new SlashCommandBuilder()
  .setName('schedule')
  .setDescription('When is the next game? Shown in everyone\'s own time zone, with reminders')
  .addSubcommand((s) => s.setName('show').setDescription('When the next game is'))
  .addSubcommand((s) => s.setName('set').setDescription('GM: set the next game (and whether it repeats)')
    .addStringOption((o) => o.setName('date').setDescription('e.g. friday, tomorrow, 2026-12-20').setRequired(true).setMaxLength(20))
    .addStringOption((o) => o.setName('time').setDescription('e.g. 19:30 or 7:30pm').setRequired(true).setMaxLength(10))
    .addStringOption((o) => o.setName('timezone').setDescription('Your time zone, e.g. Europe/London (remembered after the first time)').setAutocomplete(true))
    .addStringOption((o) => o.setName('repeat').setDescription('Does it repeat? (default: no)')
      .addChoices({ name: 'No, just once', value: '0' }, { name: 'Every week', value: '7' }, { name: 'Every other week', value: '14' }))
    .addIntegerOption((o) => o.setName('remind').setDescription('Ping how many minutes before (default 60, 0 = no early ping)').setMinValue(0).setMaxValue(10080))
    .addStringOption((o) => o.setName('note').setDescription('e.g. "Session 4: the heist. Bring snacks!"').setMaxLength(200)))
  .addSubcommand((s) => s.setName('cancel').setDescription('GM: cancel the next game (and any repeats)'));

function describe(s) {
  const repeat = s.repeat_days === 7 ? ', every week' : s.repeat_days === 14 ? ', every other week' : '';
  const lines = [
    `📅 **Next game:** <t:${s.at}:F> (<t:${s.at}:R>)${repeat}`,
    '-# That time is shown in your own time zone.',
  ];
  if (s.note) lines.push(`> ${esc(s.note)}`);
  lines.push(s.remind_minutes ? `⏰ I'll ping the table ${humanMinutes(s.remind_minutes)} before, and again when it starts.` : '⏰ I\'ll ping the table when it starts.');
  return lines.join('\n');
}

export async function execute(interaction, { db }) {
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
    return interaction.reply({ content: `❌ The game on <t:${s.at}:F> is cancelled${s.repeat_days ? ', and so are the repeats' : ''}.`, allowedMentions: { parse: [] } });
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
  return interaction.reply({
    content: `${describe(s)}${where}${ping ? `\n-# Reminders ping ${ping}.` : ''}`,
    allowedMentions: { parse: [] },
  });
}

export function autocompleteSchedule(interaction, db, fallback) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== 'timezone') return fallback(interaction, db);
  const typed = String(focused.value).toLowerCase().replace(/\s+/g, '_');
  const saved = db.getSettings(interaction.guildId).timezone;
  let list = timeZones().filter((z) => z.toLowerCase().includes(typed));
  if (saved && isTimeZone(saved) && saved.toLowerCase().includes(typed)) list = [saved, ...list.filter((z) => z !== saved)];
  return interaction.respond(list.slice(0, 25).map((z) => ({ name: z === saved ? `${z} (saved)` : z, value: z })));
}
