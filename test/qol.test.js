import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { commands, commandData } from '../src/commands/index.js';
import { rollComponents, handleComponent } from '../src/rollPanel.js';
import { plainText, plainPayload, makePlain, wantsPlain } from '../src/plainText.js';
import { parseTime, parseDate, parseWhen, zonedToUtc, dueReminder, reminderText, ScheduleError, COMMON_ZONES, isTimeZone, zoneChoices, humanMinutes } from '../src/schedule.js';

const HERO = {
  name: 'Red', agility: 'd8', smarts: 'd6', spirit: 'd6', strength: 'd8', vigor: 'd8',
  skills: { Fighting: 'd8', Notice: 'd6', Shooting: 'd6' },
  weapons: [{ name: 'Long sword', skill: 'Fighting', damage: 'Str+d8', ap: 0, range: '' }],
};

function fake({ command, sub, options = {}, user = 'p1', gm = false, customId, values }) {
  const replies = [];
  return {
    commandName: command, customId, values, guildId: 'g1', channelId: 'table',
    user: { id: user, username: user },
    member: { displayName: user, roles: [] },
    memberPermissions: { has: () => gm },
    replies,
    options: {
      getSubcommand: () => sub,
      getString: (n) => options[n] ?? null,
      getInteger: (n) => options[n] ?? null,
      getBoolean: (n) => options[n] ?? null,
      getUser: () => null,
    },
    isStringSelectMenu: () => Boolean(values),
    reply: async (p) => replies.push(p),
    deferReply: async () => {},
    editReply: async (p) => replies.push(p),
    followUp: async (p) => replies.push(p),
    update: async (p) => replies.push({ updated: true, ...p }),
  };
}
async function run(db, args) {
  const i = fake(args);
  await commands.get(args.command).execute(i, { db, client: {} });
  return i.replies;
}
const text = (r) => (typeof r === 'string' ? r : r.content ?? '');
const ids = (rows) => rows.flatMap((row) => row.toJSON().components.map((c) => c.custom_id));

// ---------- hiding GM commands ----------

test('/gm, /dm, /npc and /prep are hidden from players by default; everything else is visible', () => {
  const hidden = commandData.filter((c) => c.default_member_permissions != null).map((c) => c.name).sort();
  assert.deepEqual(hidden, ['dm', 'gm', 'npc', 'prep']);
});

// ---------- roll buttons ----------

test('a sheet gets a skill menu, weapon buttons and saved-roll buttons', () => {
  const db = openDb(':memory:');
  const c = db.createCharacter('g1', 'p1', HERO);
  db.saveRoll('g1', 'p1', 'spot', { kind: 'trait', trait: 'Notice', modifier: 0, tn: 4 });
  const rows = rollComponents(c, db.listSaved('g1', 'p1'));
  assert.equal(rows.length, 3);
  const menu = rows[0].toJSON().components[0];
  assert.deepEqual(menu.options.map((o) => o.value), ['Agility', 'Smarts', 'Spirit', 'Strength', 'Vigor', 'Fighting', 'Notice', 'Shooting']);
  assert.ok(ids(rows).includes(`roll:a:${c.id}:0`));
  assert.ok(ids(rows).some((id) => id.startsWith('roll:s:')));
});

test('a hero with lots of skills gets a second menu; never more than 5 rows', () => {
  const db = openDb(':memory:');
  const skills = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`Skill ${String(i).padStart(2, '0')}`, 'd6']));
  const weapons = Array.from({ length: 7 }, (_, i) => ({ name: `W${i}`, skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '' }));
  const c = db.createCharacter('g1', 'p1', { ...HERO, skills, weapons });
  const saved = Array.from({ length: 7 }, (_, i) => db.saveRoll('g1', 'p1', `s${i}`, { kind: 'dice', dice: '2d6', modifier: 0 }));
  const rows = rollComponents(c, saved);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].toJSON().components[0].options.length, 25);
  assert.equal(rows[1].toJSON().components[0].options.length, 10);
  assert.equal(rows[2].toJSON().components.length, 5);
});

test('/sheet view shows roll buttons for your own sheet', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'p1', HERO);
  const r = await run(db, { command: 'sheet', sub: 'view' });
  assert.ok(r[0].components.length >= 2);
});

test('picking a skill rolls it publicly, and resets the menu', async () => {
  const db = openDb(':memory:');
  const c = db.createCharacter('g1', 'p1', HERO);
  const i = fake({ customId: `roll:t:${c.id}:0`, values: ['Notice'] });
  await handleComponent(i, { db });
  assert.ok(i.replies[0].updated, 'menu reset');
  assert.match(i.replies[1].content, /\*\*Red\*\* · Notice/);
  assert.equal(i.replies[1].flags, undefined, 'posted for the table');
});

test('weapon and saved-roll buttons roll; other players cannot use your buttons', async () => {
  const db = openDb(':memory:');
  const c = db.createCharacter('g1', 'p1', HERO);
  let i = fake({ customId: `roll:a:${c.id}:0` });
  await handleComponent(i, { db });
  assert.match(i.replies[0].content, /Long sword \(Fighting\)/);

  const s = db.saveRoll('g1', 'p1', 'spot', { kind: 'trait', trait: 'Notice', modifier: 1, tn: 4 });
  i = fake({ customId: `roll:s:${s.id}:${c.id}` });
  await handleComponent(i, { db });
  assert.match(i.replies[0].content, /Notice/);
  assert.match(i.replies[0].content, /spot/);

  i = fake({ customId: `roll:a:${c.id}:0`, user: 'p2' });
  await handleComponent(i, { db });
  assert.match(i.replies[0].content, /only their player/);
  i = fake({ customId: `roll:a:${c.id}:0`, user: 'gm', gm: true });
  await handleComponent(i, { db });
  assert.match(i.replies[0].content, /Long sword/, 'the GM can');
});

// ---------- saved rolls ----------

test('/saved save, /r, list and delete', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'p1', HERO);
  let r = await run(db, { command: 'saved', sub: 'save', options: { name: 'sword', weapon: 'long sword', modifier: 1 } });
  assert.match(r[0].content, /Saved \*\*sword\*\*: Long sword attack \+1/);
  r = await run(db, { command: 'saved', sub: 'save', options: { name: 'spot', trait: 'notice' } });
  assert.match(r[0].content, /Notice roll/);
  r = await run(db, { command: 'saved', sub: 'save', options: { name: 'fire', dice: '2d6 + 1' } });
  assert.match(r[0].content, /2d6\+1/);
  r = await run(db, { command: 'saved', sub: 'save', options: { name: 'bad', dice: 'banana' } });
  assert.match(r[0].content, /⚠️/);
  r = await run(db, { command: 'saved', sub: 'save', options: { name: 'two', dice: '2d6', trait: 'Notice' } });
  assert.match(r[0].content, /exactly one/);

  r = await run(db, { command: 'r', options: { roll: 'SWORD' } });
  assert.match(r[0].content, /Long sword \(Fighting\)/);
  assert.match(r[0].content, /\+1/, 'the saved modifier is used');
  r = await run(db, { command: 'r', options: { roll: 'fire', modifier: 2 } });
  assert.match(r[0].content, /2d6\+1\+2/);
  r = await run(db, { command: 'r', options: { roll: 'spot' }, user: 'p2' });
  assert.match(r[0].content, /no saved roll/, 'saved rolls are personal');

  r = await run(db, { command: 'saved', sub: 'list' });
  assert.match(r[0].content, /fire[\s\S]*spot[\s\S]*sword/);
  r = await run(db, { command: 'saved', sub: 'delete', options: { roll: 'fire' } });
  assert.match(r[0].content, /Deleted/);
  assert.equal(db.listSaved('g1', 'p1').length, 2);
});

// ---------- plain text ----------

test('plain text turns symbols into words', () => {
  const out = plainText('🎲 **Red** · Fighting\nd8 [~~3~~] · Wild d6 [**6+2💥**] = **8** → 🌟 Success with **1 raise**\n-# Modifiers: wounds -1');
  assert.equal(out, 'Red, Fighting\nd8 rolled 3 (not counted), Wild d6 rolled 6+2 (aced), total 8: Success with 1 raise\nModifiers: wounds -1');
  assert.doesNotMatch(out, /\p{Extended_Pictographic}/u);
  assert.equal(plainText('💀 **CRITICAL FAILURE** (snake eyes)'), 'CRITICAL FAILURE (snake eyes)');
  assert.equal(plainText('😵 Shaken · 🩸 Wounds 1/3'), 'Shaken, Wounds 1/3', 'no "Shaken Shaken"');
  assert.equal(plainText('🃏 Act any time'), 'Joker Act any time');
  assert.equal(plainText('Ilsa 🪙 2'), 'Ilsa Bennies 2');
  assert.equal(plainText('[a link](https://example.com)'), '[a link](https://example.com)', 'links are left alone');
});

test('/accessibility turns plain text on for you, or (GM) for everyone; replies get rewritten', async () => {
  const db = openDb(':memory:');
  let r = await run(db, { command: 'accessibility', options: { plain_text: true } });
  assert.match(r[0].content, /on\*\* for you/);
  assert.equal(wantsPlain(db, 'g1', 'p1'), true);
  assert.equal(wantsPlain(db, 'g1', 'p2'), false);
  r = await run(db, { command: 'accessibility', options: { plain_text: true, everyone: true } });
  assert.match(r[0].content, /for the GM/);
  r = await run(db, { command: 'accessibility', options: { plain_text: true, everyone: true }, user: 'gm', gm: true });
  assert.equal(wantsPlain(db, 'g1', 'p2'), true);

  const i = fake({ command: 'trait' });
  makePlain(i);
  await i.reply({ content: '🎲 **Red** · Notice\nd6 [4] = **4** → ✅ Success' });
  assert.equal(i.replies[0].content, 'Red, Notice\nd6 rolled 4, total 4: Success');
  const p = plainPayload({ embeds: [{ title: '📜 Red', description: '😵 Shaken', fields: [{ name: '🎲 Skills', value: 'Fighting d8' }] }] });
  assert.equal(p.embeds[0].title, 'Red');
  assert.equal(p.embeds[0].description, 'Shaken');
});

// ---------- scheduling ----------

test('times, dates and time zones', () => {
  assert.deepEqual(parseTime('19:30'), { h: 19, mi: 30 });
  assert.deepEqual(parseTime('7:30pm'), { h: 19, mi: 30 });
  assert.deepEqual(parseTime('12am'), { h: 0, mi: 0 });
  assert.throws(() => parseTime('25:00'), ScheduleError);
  assert.throws(() => parseTime('soon'), ScheduleError);

  // London in summer is UTC+1, in winter UTC+0.
  assert.equal(zonedToUtc({ y: 2026, mo: 7, d: 1, h: 19, mi: 0 }, 'Europe/London'), Date.UTC(2026, 6, 1, 18, 0));
  assert.equal(zonedToUtc({ y: 2026, mo: 12, d: 18, h: 19, mi: 0 }, 'Europe/London'), Date.UTC(2026, 11, 18, 19, 0));
  assert.equal(zonedToUtc({ y: 2026, mo: 12, d: 18, h: 19, mi: 0 }, 'America/New_York'), Date.UTC(2026, 11, 19, 0, 0));

  const sunday = Date.UTC(2026, 11, 13, 12, 0); // Sunday 13 Dec 2026, noon UTC
  assert.deepEqual(parseDate('friday', 'UTC', sunday), { y: 2026, mo: 12, d: 18 });
  assert.deepEqual(parseDate('tomorrow', 'UTC', sunday), { y: 2026, mo: 12, d: 14 });
  assert.deepEqual(parseDate('sun', 'UTC', sunday, { h: 18, mi: 0 }), { y: 2026, mo: 12, d: 13 }, 'later today');
  assert.deepEqual(parseDate('sunday', 'UTC', sunday, { h: 9, mi: 0 }), { y: 2026, mo: 12, d: 20 }, 'already passed: next week');
  assert.throws(() => parseDate('2026-02-30', 'UTC', sunday), ScheduleError);

  // Written months, either way round, short or long, with or without a year.
  const dec20 = { y: 2026, mo: 12, d: 20 };
  for (const t of ['Dec 20', 'dec 20', 'December 20', 'december 20th', '20 Dec', '20 december', '20th of December', 'Dec. 20', 'Dec 20, 2026']) {
    assert.deepEqual(parseDate(t, 'UTC', sunday), dec20, t);
  }
  assert.deepEqual(parseDate('Jan 3', 'UTC', sunday), { y: 2027, mo: 1, d: 3 }, 'already gone this year: next year');
  assert.deepEqual(parseDate('Dec 13', 'UTC', sunday), { y: 2026, mo: 12, d: 13 }, 'today counts');
  assert.deepEqual(parseDate('5 march 2027', 'UTC', sunday), { y: 2027, mo: 3, d: 5 });
  assert.deepEqual(parseDate('sept 9', 'UTC', sunday), { y: 2027, mo: 9, d: 9 });
  assert.throws(() => parseDate('Feb 30', 'UTC', sunday), /doesn't exist/);
  for (const bad of ['dec', '12/20', 'dec 20 21', 'banana 20', 'de 20']) assert.throws(() => parseDate(bad, 'UTC', sunday), ScheduleError, bad);

  // Time zone menu: common zones from everywhere when nothing is typed (not 25 African zones), everyday names work.
  for (const [z] of COMMON_ZONES) assert.ok(isTimeZone(z), z);
  const empty = zoneChoices('', null, sunday);
  assert.equal(empty.length, COMMON_ZONES.length);
  assert.ok(empty.length <= 25);
  assert.ok(empty.some((c) => c.value === 'America/New_York') && empty.some((c) => c.value === 'Europe/London') && empty.some((c) => c.value === 'Australia/Sydney'));
  assert.ok(empty.every((c) => c.name.length <= 100 && /\d:\d\d [ap]m now/.test(c.name)));
  assert.match(empty.find((c) => c.value === 'Europe/London').name, /12:00 pm now/);
  assert.equal(zoneChoices('eastern', null, sunday)[0].value, 'America/New_York');
  assert.equal(zoneChoices('uk', null, sunday)[0].value, 'Europe/London');
  assert.equal(zoneChoices('new york', null, sunday)[0].value, 'America/New_York');
  assert.ok(zoneChoices('lagos', null, sunday).some((c) => c.value === 'Africa/Lagos'), 'any zone can still be found by name');
  const saved = zoneChoices('', 'Asia/Tokyo', sunday);
  assert.equal(saved[0].value, 'Asia/Tokyo');
  assert.match(saved[0].name, /saved/);
  assert.equal(saved.filter((c) => c.value === 'Asia/Tokyo').length, 1);
  assert.equal(parseWhen({ date: '2026-12-20', time: '7:30pm', tz: 'Europe/London', nowMs: sunday }), Date.UTC(2026, 11, 20, 19, 30) / 1000);
  assert.throws(() => parseWhen({ date: 'friday', time: '19:00', tz: 'Mars/Olympus', nowMs: sunday }), /time zone/);
});

test('remind is a menu: every choice is readable and within a week', () => {
  const opt = commandData.find((c) => c.name === 'gm').options
    .find((o) => o.name === 'schedule').options.find((o) => o.name === 'set').options.find((o) => o.name === 'remind');
  assert.ok(opt.choices.length >= 5);
  assert.ok(opt.choices.some((c) => c.value === 60 && /default/.test(c.name)));
  assert.ok(opt.choices.some((c) => c.value === 0));
  for (const c of opt.choices) assert.ok(c.value >= 0 && c.value <= 10080, c.name);
  assert.equal(humanMinutes(1440), '1 day');
  assert.equal(humanMinutes(120), '2 hours');
});

test('reminders: an early ping, then game time, then the next week', () => {
  const at = 1_000_000_000;
  const s = { guild_id: 'g1', at, timezone: 'UTC', repeat_days: 0, remind_minutes: 60, lead_sent: 0, start_sent: 0 };
  assert.equal(dueReminder(s, at - 7200).action, null);
  const lead = dueReminder(s, at - 3000);
  assert.equal(lead.action, 'lead');
  assert.equal(lead.next.lead_sent, 1);
  const start = dueReminder(lead.next, at + 30);
  assert.equal(start.action, 'start');
  assert.equal(start.next, null, 'a one-off game is done');
  assert.equal(dueReminder(s, at + 5 * 3600).action, 'skip', 'no late pings after the bot was off');

  const now = Math.floor(Date.now() / 1000);
  const weekly = { ...s, at: Math.floor((now - 60) / 60) * 60, repeat_days: 7, lead_sent: 1 };
  const w = dueReminder(weekly, now);
  assert.equal(w.action, 'start');
  assert.equal(w.next.at, weekly.at + 7 * 86400);
  assert.equal(w.next.lead_sent, 0);

  const msg = reminderText({ ...s, note: 'The heist' }, 'lead', { player_role_id: 'P', gm_role_id: 'G' });
  assert.match(msg, /^<@&P> <@&G> ⏰ \*\*Game in 1 hour\*\*/);
  assert.match(msg, /The heist/);
});

test('/schedule set, show and cancel', async () => {
  const db = openDb(':memory:');
  let r = await run(db, { command: 'schedule', sub: 'set', options: { date: 'tomorrow', time: '19:00' }, user: 'p1' });
  assert.match(r[0].content, /for the GM/);
  r = await run(db, { command: 'schedule', sub: 'set', options: { date: 'tomorrow', time: '19:00' }, gm: true });
  assert.match(r[0].content, /Which time zone/);
  r = await run(db, { command: 'schedule', sub: 'set', options: { date: '2020-01-01', time: '19:00', timezone: 'Europe/London' }, gm: true });
  assert.match(r[0].content, /in the past/);
  r = await run(db, { command: 'schedule', sub: 'set', options: { date: 'tomorrow', time: '7pm', timezone: 'Europe/London', repeat: '7', note: 'Bring snacks' }, gm: true });
  assert.match(r[0].content, /Next game:\*\* <t:\d+:F>/);
  assert.match(r[0].content, /every week/);
  assert.equal(db.getSettings('g1').timezone, 'Europe/London', 'time zone remembered');
  r = await run(db, { command: 'schedule', sub: 'set', options: { date: 'tomorrow', time: '8pm' }, gm: true });
  assert.match(r[0].content, /Next game/, 'no time zone needed the second time');
  r = await run(db, { command: 'schedule', sub: 'show' });
  assert.match(r[0].content, /shown in your own time zone/);
  r = await run(db, { command: 'schedule', sub: 'cancel', gm: true });
  assert.match(r[0].content, /cancelled/);
  r = await run(db, { command: 'schedule', sub: 'show' });
  assert.match(r[0].content, /No game is scheduled/);
});
