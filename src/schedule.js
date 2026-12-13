// Game scheduling: turning "Friday 7:30pm, Europe/London" into a moment in time, and the reminder loop.
// Discord shows <t:unix:F> timestamps in each reader's own time zone, so nobody has to convert.

const DAY = 86400;
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export class ScheduleError extends Error {}

export function isTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function timeZones() {
  return Intl.supportedValuesOf('timeZone');
}

/** The wall-clock date and time at `ms` in a time zone. */
function wallClock(ms, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'long',
  }).formatToParts(ms);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, weekday: WEEKDAYS.indexOf(p.weekday.toLowerCase()) };
}

/** Milliseconds for a wall-clock time in a time zone (handles daylight saving). */
export function zonedToUtc({ y, mo, d, h, mi }, tz) {
  const target = Date.UTC(y, mo - 1, d, h, mi);
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const w = wallClock(guess, tz);
    const offset = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - guess;
    const next = target - offset;
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

/** "19:30", "7:30pm", "7pm", "19" → {h, mi}. */
export function parseTime(text) {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*$/i.exec(text ?? '');
  if (!m) throw new ScheduleError('I couldn\'t read that time. Try `19:30` or `7:30pm`.');
  let h = Number(m[1]);
  const mi = Number(m[2] ?? 0);
  const ampm = m[3]?.toLowerCase();
  if (ampm) {
    if (h < 1 || h > 12) throw new ScheduleError('With am/pm, the hour must be 1–12.');
    if (ampm === 'pm' && h !== 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
  }
  if (h > 23 || mi > 59) throw new ScheduleError('That time doesn\'t exist. Try `19:30` or `7:30pm`.');
  return { h, mi };
}

/**
 * "2026-12-20", "today", "tomorrow", "friday" (the next one, or today if it's Friday and the time is
 * still ahead) → {y, mo, d}. nowMs is used for the relative words.
 */
export function parseDate(text, tz, nowMs, time) {
  const t = String(text ?? '').trim().toLowerCase();
  const today = wallClock(nowMs, tz);
  const plusDays = (n) => {
    const base = new Date(Date.UTC(today.y, today.mo - 1, today.d + n));
    return { y: base.getUTCFullYear(), mo: base.getUTCMonth() + 1, d: base.getUTCDate() };
  };
  if (t === 'today') return plusDays(0);
  if (t === 'tomorrow') return plusDays(1);
  const wd = WEEKDAYS.findIndex((w) => w.startsWith(t) && t.length >= 3);
  if (wd >= 0) {
    let n = (wd - today.weekday + 7) % 7;
    if (n === 0 && time && (time.h < today.h || (time.h === today.h && time.mi <= today.mi))) n = 7;
    return plusDays(n);
  }
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const check = new Date(Date.UTC(y, mo - 1, d));
    if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) throw new ScheduleError('That date doesn\'t exist.');
    return { y, mo, d };
  }
  throw new ScheduleError('I couldn\'t read that date. Try `2026-12-20`, `friday`, `today` or `tomorrow`.');
}

/** The game's start, in unix seconds. */
export function parseWhen({ date, time, tz, nowMs = Date.now() }) {
  if (!isTimeZone(tz)) throw new ScheduleError(`I don't know the time zone "${tz}". Pick one from the list, e.g. Europe/London or America/New_York.`);
  const t = parseTime(time);
  const d = parseDate(date, tz, nowMs, t);
  return Math.floor(zonedToUtc({ ...d, ...t }, tz) / 1000);
}

/**
 * What the reminder loop should do now for one schedule: 'lead' (reminder before the game), 'start',
 * or 'skip' (the bot was off well past the start, so don't ping late). Also the updated schedule.
 */
export function dueReminder(s, nowSec) {
  const late = nowSec - s.at;
  if (!s.start_sent && late >= 0) {
    const action = late > 2 * 3600 ? 'skip' : 'start';
    return { action, next: advance(s) };
  }
  if (!s.lead_sent && s.remind_minutes > 0 && nowSec >= s.at - s.remind_minutes * 60 && late < 0) {
    return { action: 'lead', next: { ...s, lead_sent: 1 } };
  }
  return { action: null, next: s };
}

/** After a game starts: the next one for a repeating schedule, or null (the schedule is done). */
function advance(s) {
  if (!s.repeat_days) return null;
  // Keep the same wall-clock time across daylight-saving changes.
  const w = wallClock(s.at * 1000, s.timezone);
  let next = s.at;
  const now = Math.floor(Date.now() / 1000);
  let days = 0;
  do {
    days += s.repeat_days;
    const base = new Date(Date.UTC(w.y, w.mo - 1, w.d + days));
    next = Math.floor(zonedToUtc({ y: base.getUTCFullYear(), mo: base.getUTCMonth() + 1, d: base.getUTCDate(), h: w.h, mi: w.mi }, s.timezone) / 1000);
  } while (next <= now - 2 * 3600 && days < 3660);
  return { ...s, at: next, lead_sent: 0, start_sent: 0 };
}

export function pingFor(settings) {
  const roles = [settings.player_role_id, settings.gm_role_id].filter(Boolean);
  return { text: roles.map((r) => `<@&${r}>`).join(' '), allowedMentions: { roles } };
}

export function reminderText(s, action, settings) {
  const ping = pingFor(settings).text;
  const note = s.note ? `\n> ${s.note}` : '';
  if (action === 'lead') return `${ping} ⏰ **Game in ${humanMinutes(s.remind_minutes)}**, at <t:${s.at}:t> (<t:${s.at}:R>).${note}`;
  return `${ping} 🎲 **Game time!** Grab your dice and join the call.${note}`;
}

export function humanMinutes(m) {
  if (m % 1440 === 0) return `${m / 1440} day${m === 1440 ? '' : 's'}`;
  if (m % 60 === 0) return `${m / 60} hour${m === 60 ? '' : 's'}`;
  return `${m} minutes`;
}

/** Check every minute for reminders to send. */
export function startScheduler(client, db, everyMs = 60_000) {
  const tick = async () => {
    const now = Math.floor(Date.now() / 1000);
    for (const s of db.allSchedules()) {
      const { action, next } = dueReminder(s, now);
      if (!action) continue;
      // Save first, so a failed send can't cause repeated pings.
      if (next) db.saveSchedule(next);
      else db.endSchedule(s.guild_id);
      if (action === 'skip') continue;
      try {
        const settings = db.getSettings(s.guild_id);
        const channel = await client.channels.fetch(s.channel_id ?? settings.table_channel_id).catch(() => null);
        if (!channel) continue;
        let content = reminderText(s, action, settings);
        if (action === 'start' && next) content += `\n-# Next game: <t:${next.at}:F>.`;
        await channel.send({ content, allowedMentions: pingFor(settings).allowedMentions });
      } catch (err) {
        console.warn(`[schedule] reminder failed in ${s.guild_id}: ${err.message}`);
      }
    }
  };
  tick();
  return setInterval(tick, everyMs);
}

export { DAY };
