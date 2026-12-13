import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.js';
import { commands, commandData, autocompleteOverrides } from '../src/commands/index.js';
import { MOVED } from '../src/commands/gm.js';
import { backupIfDue, listBackups, makeBackup } from '../src/backup.js';
import { itemsOf } from '../src/commands/gear.js';
import { sheetEmbed } from '../src/sheetEmbed.js';
import { ARCHETYPES, generateNpcs, makeNpc } from '../src/npcGenerator.js';
import { GM_STEPS } from '../src/gmTutorialContent.js';

function fake({ command, group = null, sub, options = {}, user = 'p1', gm = false, users = {} }) {
  const replies = [];
  return {
    commandName: command, guildId: 'g1', channelId: 'table', guild: { name: 'Test' },
    user: { id: user, username: user, tag: user },
    member: { displayName: user, roles: [] },
    memberPermissions: { has: () => gm },
    replies,
    options: {
      getSubcommandGroup: () => group,
      getSubcommand: () => sub,
      getString: (n) => options[n] ?? null,
      getInteger: (n) => options[n] ?? null,
      getBoolean: (n) => options[n] ?? null,
      getUser: (n) => users[n] ?? null,
      getRole: () => null,
    },
    reply: async (p) => replies.push(p),
    followUp: async (p) => replies.push(p),
    deferReply: async () => {},
    editReply: async (p) => replies.push(p),
    showModal: async () => {},
  };
}
async function run(db, args, ctx = {}) {
  const i = fake(args);
  await commands.get(args.command).execute(i, { db, client: {}, ...ctx });
  return i.replies;
}
const text = (r) => (typeof r === 'string' ? r : r.content ?? '');
const sequence = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };

// ---------- /gm ----------

test('/gm holds every GM-only subcommand; players only see their own parts', () => {
  const byName = Object.fromEntries(commandData.map((c) => [c.name, c]));
  const gm = byName.gm;
  for (const [cmd, subs] of Object.entries(MOVED)) {
    const group = gm.options.find((o) => o.name === cmd);
    assert.deepEqual(group.options.map((o) => o.name).sort(), [...subs].sort(), `/gm ${cmd}`);
    assert.ok(group.options.every((o) => !/^GM:/i.test(o.description)), 'no "GM:" tag needed under /gm');
    const left = byName[cmd].options.map((o) => o.name);
    assert.ok(left.length && subs.every((s) => !left.includes(s)), `/${cmd} keeps only player parts: ${left}`);
  }
  assert.deepEqual(byName.init.options.map((o) => o.name), ['show']);
  assert.deepEqual(byName.benny.options.map((o) => o.name).sort(), ['show', 'spend']);
  assert.ok(!byName.tutorial.options.some((o) => o.name.startsWith('gm')), 'the GM tutorial moved to /gm tutorial');
  assert.deepEqual(gm.options.find((o) => o.name === 'tutorial').options.map((o) => o.name), ['start', 'end']);
});

test('/gm runs the original commands, and refuses players', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'p1', { name: 'Red' });
  let r = await run(db, { command: 'gm', group: 'benny', sub: 'give', options: { target: 'Red' } });
  assert.match(text(r[0]), /for the GM/);
  r = await run(db, { command: 'gm', group: 'benny', sub: 'give', options: { target: 'Red' }, user: 'gm', gm: true });
  assert.match(text(r[0]), /Red/);
  assert.equal(db.getCharacter('g1', 'p1').bennies, 4);
  r = await run(db, { command: 'gm', group: 'tutorial', sub: 'start', options: { track: 'quick' }, user: 'gm', gm: true });
  assert.match(JSON.stringify(r[0].embeds[0].toJSON()), /Quick tour/);
  r = await run(db, { command: 'gm', group: 'tutorial', sub: 'end', user: 'gm', gm: true });
  assert.match(text(r[0]), /Tidied up/);
  r = await run(db, { command: 'gm', group: 'init', sub: 'start', user: 'gm', gm: true });
  assert.ok(db.getEncounter('g1'));
});

test('the GM tutorial teaches the /gm names', () => {
  const all = JSON.stringify(GM_STEPS);
  assert.match(all, /\/gm init start/);
  assert.match(all, /\/gm benny give/);
  assert.doesNotMatch(all, /[^m] \/init (start|deal|end)/);
});

test('/gm autocomplete uses the source command\'s completions', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'p1', { name: 'Red' });
  let got;
  const i = {
    guildId: 'g1', user: { id: 'gm' }, member: { roles: [] }, memberPermissions: { has: () => true },
    options: { getSubcommandGroup: () => 'benny', getSubcommand: () => 'give', getFocused: () => ({ name: 'target', value: 're' }), get: () => null },
    respond: async (list) => { got = list; },
  };
  await autocompleteOverrides.get('gm')(i, db);
  assert.equal(got[0].name, 'Red');
});

// ---------- backups ----------

test('backups: a daily copy when due, manual ones kept apart, old ones pruned', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'savage-dice-'));
  try {
    const dbPath = join(dir, 'bot.db');
    const db = openDb(dbPath);
    db.createCharacter('g1', 'p1', { name: 'Red' });
    const made = backupIfDue(db, dbPath);
    assert.ok(made && existsSync(made.path));
    const copy = openDb(made.path);
    assert.equal(copy.getCharacter('g1', 'p1').name, 'Red', 'the backup is a working database');
    copy.raw.close();
    assert.equal(backupIfDue(db, dbPath), null, 'not again within a day');

    // 20 more daily backups: only 14 are kept.
    for (let d = 1; d <= 20; d++) makeBackup(db, dbPath, { now: new Date(2030, 0, d, 12, 0) });
    const daily = listBackups(dbPath);
    assert.equal(daily.length, 14);
    assert.equal(daily[0].name, 'bot-2030-01-20_1200.db', 'newest kept');
    assert.equal(daily.at(-1).name, 'bot-2030-01-07_1200.db', 'oldest ones pruned');
    // Manual backups don't push daily ones out.
    for (let n = 0; n < 8; n++) makeBackup(db, dbPath, { kind: 'manual' });
    assert.equal(listBackups(dbPath, 'manual').length, 5);
    assert.equal(listBackups(dbPath).length, 14);

    const r = await run(db, { command: 'gm', sub: 'backup', user: 'gm', gm: true }, { dbPath });
    assert.match(text(r[0]), /Saved \*\*manual-.*\.db\*\*/);
    assert.match(text(r[0]), /Daily backups: 14 kept/);
    db.raw.close();
  } finally {
    // Best effort: a failed check above leaves the database open, and Windows won't delete open files.
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* left in the temp folder */ }
  }
});

test('an in-memory database is never backed up', () => {
  const db = openDb(':memory:');
  assert.equal(backupIfDue(db, ':memory:'), null);
  assert.throws(() => makeBackup(db, ':memory:'), /memory/);
});

// ---------- gear and money ----------

test('gear: add, stack, buy, sell, remove; money; shown on the sheet', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'p1', { name: 'Red', gear: 'Rope, Torches x5, 2 Rations' });
  assert.deepEqual(itemsOf(db.getCharacter('g1', 'p1')), [
    { name: 'Rope', qty: 1 }, { name: 'Torches', qty: 5 }, { name: 'Rations', qty: 2 },
  ], 'old free-text gear is read into a list');

  let r = await run(db, { command: 'gear', sub: 'money', options: { set: 500 } });
  assert.match(text(r[0]), /Red\*\* now has \$500/);
  r = await run(db, { command: 'gear', sub: 'add', options: { item: 'Healing potion', qty: 2, cost: 100, note: '1 dose each' } });
  assert.match(text(r[0]), /2 × \*\*Healing potion\*\*\. Paid \$100\. \*\*Red\*\* has \$400/);
  r = await run(db, { command: 'gear', sub: 'add', options: { item: 'healing potion' } });
  assert.match(text(r[0]), /now 3/);
  r = await run(db, { command: 'gear', sub: 'remove', options: { item: 'Torches', qty: 2 } });
  assert.match(text(r[0]), /3 left/);
  r = await run(db, { command: 'gear', sub: 'remove', options: { item: 'Rope', sold_for: 5 } });
  assert.match(text(r[0]), /Sold for \$5\. \*\*Red\*\* has \$405/);
  r = await run(db, { command: 'gear', sub: 'money', options: { change: -20, reason: 'Ferry' } });
  assert.match(text(r[0]), /spent \$20, now \$385 \(Ferry\)/);

  const red = db.getCharacter('g1', 'p1');
  assert.equal(red.gear, '', 'the old text is replaced by the list');
  assert.deepEqual(red.items.map((i) => `${i.name}:${i.qty}`), ['Torches:3', 'Rations:2', 'Healing potion:3']);
  const fields = sheetEmbed(red).toJSON().fields;
  assert.equal(fields.find((f) => f.name === '💰 Money').value, '$385');
  assert.match(fields.find((f) => f.name === '🎒 Gear').value, /Healing potion ×3 \(1 dose each\)/);

  r = await run(db, { command: 'gear', sub: 'remove', options: { item: 'Lantern' } });
  assert.match(text(r[0]), /no "Lantern"/);
  r = await run(db, { command: 'gear', sub: 'list' });
  assert.match(text(r[0]), /Torches ×3/);
});

test('only the owner (or a GM, handing out loot) changes gear', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'p1', { name: 'Red' });
  const p1 = { id: 'p1', username: 'p1' };
  let r = await run(db, { command: 'gear', sub: 'add', options: { item: 'Gem' }, user: 'p2', users: { player: p1 } });
  assert.match(text(r[0]), /Only the GM/);
  r = await run(db, { command: 'gear', sub: 'add', options: { item: 'Gem' }, user: 'gm', gm: true, users: { player: p1 } });
  assert.match(text(r[0]), /Red\*\* got \*\*Gem\*\*/);
});

// ---------- NPC generator ----------

test('generated NPCs have sensible stats, names and quirks', () => {
  for (const kind of Object.keys(ARCHETYPES)) {
    const n = makeNpc(kind, { rng: sequence(0.1, 0.9, 0.5, 0.3) });
    assert.ok(n.parry >= 2 && n.toughness >= 4, kind);
    assert.ok(n.attacks.length, kind);
    assert.match(n.notes, /Made by \/npc generate/);
  }
  const captain = makeNpc('captain');
  assert.equal(captain.wild_card, 1);
  assert.equal(captain.bennies, 2);
  const wolf = makeNpc('wolf');
  assert.equal(wolf.name, 'Wolf');
  assert.equal(wolf.pace, 8);
  assert.match(makeNpc('merchant').notes, /: .*; wants /, 'people get a quirk and a want');
});

test('/npc generate makes a numbered group without clashing names', async () => {
  const db = openDb(':memory:');
  db.createNpc('g1', { name: 'Bandit 1' });
  const made = generateNpcs(db, 'g1', { kind: 'bandit', count: 3 });
  assert.deepEqual(made.map((n) => n.name), ['Bandit 2', 'Bandit 3', 'Bandit 4']);
  const r = await run(db, { command: 'npc', sub: 'generate', options: { kind: 'wolf', count: 2 }, user: 'gm', gm: true });
  assert.match(text(r[0]), /Made 2 NPCs: \*\*Wolf 1\*\*, \*\*Wolf 2\*\*/);
  assert.match(text(r[0]), /\/gm init add/);
  const one = await run(db, { command: 'npc', sub: 'generate', options: { kind: 'guard', name: 'Sergeant Pell', wild_card: true }, user: 'gm', gm: true });
  assert.match(text(one[0]), /★ \*\*Sergeant Pell\*\*/);
  const players = await run(db, { command: 'npc', sub: 'generate', options: { kind: 'wolf' } });
  assert.match(text(players[0]), /for the GM/);
});

// ---------- feedback ----------

test('/feedback is saved, shown to GMs, and rate-limited', async () => {
  const db = openDb(':memory:');
  let r = await run(db, { command: 'feedback', options: { text: 'The /attack reply is hard to read', kind: 'bug' } });
  assert.match(text(r[0]), /Thanks, your bug was sent/);
  assert.equal(r[0].flags, 64, 'only the sender sees the thanks');
  for (let i = 0; i < 4; i++) await run(db, { command: 'feedback', options: { text: `idea ${i}` } });
  r = await run(db, { command: 'feedback', options: { text: 'one too many' } });
  assert.match(text(r[0]), /wait a bit/);
  assert.equal(db.listFeedback('g1', 25).length, 5);

  r = await run(db, { command: 'gm', sub: 'feedback', user: 'gm', gm: true });
  assert.match(text(r[0]), /Latest feedback/);
  assert.match(text(r[0]), /🐞 Bug from <@p1>.*hard to read/);
  r = await run(db, { command: 'gm', sub: 'feedback', user: 'p1' });
  assert.match(text(r[0]), /for the GM/);
});
