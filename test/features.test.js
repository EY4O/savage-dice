// Edges & powers, conditions, Dramatic Tasks, advances, sessions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../src/db.js';
import { commands } from '../src/commands/index.js';
import { EDGES, EDGE_TYPES, findEdge, searchEdges, hasEdge } from '../src/edgeinfo.js';
import { POWERS, findPower, searchPowers } from '../src/powerinfo.js';
import { edgeEmbed, edgeListEmbed } from '../src/commands/edge.js';
import { powerEmbed, powerListEmbed } from '../src/commands/power.js';
import { resolveAttack, rollTraitFor } from '../src/actions.js';
import { addCondition } from '../src/conditions.js';
import { newTask, applyTaskRoll, advanceTaskRound } from '../src/dramatic.js';

function fake({ command, sub, options = {}, user = 'p1', gm = false, channel = 'table' }) {
  const replies = [];
  return {
    commandName: command,
    guildId: 'g1',
    channelId: channel,
    user: { id: user, username: user },
    member: { displayName: user, roles: [] },
    memberPermissions: { has: () => gm },
    replies,
    options: {
      getSubcommand: () => sub,
      getString: (n) => options[n] ?? null,
      getInteger: (n) => options[n] ?? null,
      getBoolean: (n) => options[n] ?? null,
      getUser: (n) => options[n] ?? null,
      get: (n) => (options[n] != null ? { value: options[n] } : null),
      getFocused: (full) => (full ? { name: options._focus, value: options[options._focus] ?? '' } : options[options._focus] ?? ''),
    },
    reply: async (p) => replies.push(p),
    followUp: async (p) => replies.push(p),
    respond: async (choices) => replies.push({ choices }),
  };
}
async function run(db, args) {
  const i = fake(args);
  await commands.get(args.command).execute(i, { db, client: {} });
  return i.replies;
}
const txt = (r) => [typeof r === 'string' ? r : r.content ?? '', ...(r.embeds ?? []).map((e) => JSON.stringify(e.toJSON()))].join('\n');
const embedSize = (e) => {
  const j = e.toJSON();
  return (j.title?.length ?? 0) + (j.description?.length ?? 0) + (j.footer?.text.length ?? 0)
    + (j.fields ?? []).reduce((s, f) => s + f.name.length + f.value.length, 0);
};
function assertEmbedOk(e, label) {
  const j = e.toJSON();
  assert.ok((j.description?.length ?? 0) <= 4096, `${label} description`);
  assert.ok((j.fields ?? []).length <= 25, `${label} field count`);
  for (const f of j.fields ?? []) assert.ok(f.value.length <= 1024 && f.value.length > 0, `${label} field ${f.name}`);
  assert.ok(embedSize(e) <= 6000, `${label} total ${embedSize(e)}`);
}

// ---------- edges & powers ----------

test('edge and power data is complete and fits Discord', () => {
  const ranks = ['Novice', 'Seasoned', 'Veteran', 'Heroic', 'Legendary', 'Master'];
  assert.ok(Object.keys(EDGES).length > 100);
  for (const e of Object.values(EDGES)) {
    assert.ok(EDGE_TYPES.includes(e.type), e.name);
    assert.ok(ranks.includes(e.rank), e.name);
    assert.ok(e.text.length > 10 && e.reqs, e.name);
    assertEmbedOk(edgeEmbed(e, 'You'), e.name);
  }
  for (const t of [undefined, ...EDGE_TYPES]) assertEmbedOk(edgeListEmbed(t), `list ${t}`);
  assert.ok(Object.keys(POWERS).length > 45);
  for (const p of Object.values(POWERS)) {
    assert.ok(ranks.includes(p.rank), p.name);
    assertEmbedOk(powerEmbed(p, 'You'), p.name);
  }
  assertEmbedOk(powerListEmbed(), 'power list');
});

test('edge and power search', () => {
  assert.equal(findEdge('level-headed').name, 'Level Headed');
  assert.ok(searchEdges('parry').includes('Block'));
  assert.equal(searchEdges('improved level')[0], 'Improved Level Headed');
  assert.ok(hasEdge('Alertness, Improved Block', 'Improved Block'));
  assert.ok(!hasEdge('Improved Block', 'Block'));
  assert.equal(findPower('speed').name, 'Sloth/Speed');
  assert.ok(searchPowers('wound').includes('Healing'));
});

test('/edge shows whether you have it; /power shows your Power Points', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'p1', { name: 'Red', edges: 'Alertness', max_pp: 10, power_points: 7 });
  let r = await run(db, { command: 'edge', options: { edge: 'alertness' } });
  assert.match(txt(r[0]), /Red\*\* has this Edge/);
  assert.ok(r[0].flags, 'private by default');
  r = await run(db, { command: 'edge', options: { edge: 'Frenzy' } });
  assert.match(txt(r[0]), /doesn't have it yet/);
  r = await run(db, { command: 'edge', options: { type: 'Combat' } });
  assert.match(txt(r[0]), /Combat Edges/);
  r = await run(db, { command: 'power', options: { power: 'bolt', share: true } });
  assert.equal(r[0].flags, undefined);
  assert.match(txt(r[0]), /7\/10 Power Points/);
  r = await run(db, { command: 'power', options: { power: 'zzzz' } });
  assert.match(r[0].content, /No power matches/);
});

// ---------- conditions ----------

test('Distracted gives -2 to your rolls; Vulnerable gives +2 to attacks against you', () => {
  const red = { name: 'Red', agility: 'd8', skills: { Fighting: 'd8' }, wounds: 0, fatigue: 0, conditions: addCondition({}, 'distracted', { round: null, tick: null }) };
  assert.match(rollTraitFor(red, 'Fighting').note, /Distracted -2/);
  const orc = { name: 'Orc', parry: 5, toughness: 7, armor: 1, wild_card: 0, conditions: addCondition({}, 'vulnerable', { round: null, tick: null }) };
  const res = resolveAttack({ attacker: { ...red, conditions: [] }, attackerWild: true, weapon: { name: 'Sword', skill: 'Fighting', damage: 'Str+d8' }, defender: orc, defenderIsNpc: true });
  assert.match(res.atk.note, /target Vulnerable \+2/);
  assert.equal(res.target, 5);
});

test('/condition: players change their own characters; NPCs are GM-only', async () => {
  const db = openDb(':memory:');
  const red = db.createCharacter('g1', 'p1', { name: 'Red' });
  db.createCharacter('g1', 'p2', { name: 'Blue' });
  const orc = db.createNpc('g1', { name: 'Orc' });

  let r = await run(db, { command: 'condition', sub: 'add', options: { condition: 'entangled' } });
  assert.match(r[0].content, /Red\*\* is \*\*Entangled/);
  assert.deepEqual(db.getById(red.id).conditions.map((c) => c.key), ['entangled']);

  r = await run(db, { command: 'condition', sub: 'add', options: { condition: 'prone', target: 'Blue' } });
  assert.match(r[0].content, /Only the GM/);
  r = await run(db, { command: 'condition', sub: 'add', options: { condition: 'stunned', npc: String(orc.id) } });
  assert.match(r[0].content, /Only the GM/);
  r = await run(db, { command: 'condition', sub: 'add', options: { condition: 'stunned', npc: String(orc.id) }, user: 'gm', gm: true });
  assert.ok(r[0].flags, 'NPC results are private to the GM outside #dm-screen');
  assert.ok(db.getNpcById(orc.id).conditions.some((c) => c.key === 'stunned'));

  // Break free until it works: Entangled goes away.
  for (let k = 0; k < 50 && db.getById(red.id).conditions.length; k++) {
    await run(db, { command: 'condition', sub: 'break-free' });
  }
  assert.equal(db.getById(red.id).conditions.length, 0);

  // Recover from Stunned until it works: then Distracted + Vulnerable.
  for (let k = 0; k < 50 && db.getNpcById(orc.id).conditions.some((c) => c.key === 'stunned'); k++) {
    await run(db, { command: 'condition', sub: 'recover', options: { npc: String(orc.id) }, user: 'gm', gm: true });
  }
  assert.deepEqual(db.getNpcById(orc.id).conditions.map((c) => c.key).sort(), ['distracted', 'vulnerable']);

  r = await run(db, { command: 'condition', sub: 'show' });
  assert.doesNotMatch(r[0].content, /Orc/, 'players only see NPCs that are in the fight');
  r = await run(db, { command: 'condition', sub: 'show', user: 'gm', gm: true });
  assert.match(r[0].content, /Orc/);
});

test('Distracted wears off at the end of the victim\'s next turn (/init next), or by the next deal', async () => {
  const db = openDb(':memory:');
  const red = db.createCharacter('g1', 'p1', { name: 'Red' });
  const blue = db.createCharacter('g1', 'p2', { name: 'Blue' });
  const gm = { user: 'gm', gm: true };
  await run(db, { command: 'init', sub: 'start', ...gm });
  await run(db, { command: 'init', sub: 'deal', ...gm });
  // Fix the order: Blue first, then Red.
  const enc = db.getEncounter('g1');
  enc.order.sort((a) => (a.key === `pc:${blue.id}` ? -1 : 1));
  db.saveEncounter('g1', enc);

  // Before anyone acts, Red becomes Distracted. Red's turn this round is their "next turn".
  await run(db, { command: 'condition', sub: 'add', options: { condition: 'distracted' } });
  let r = await run(db, { command: 'init', sub: 'next', ...gm }); // Blue's turn
  assert.match(r[0].content, /Blue\*\*'s turn/);
  assert.equal(db.getById(red.id).conditions.length, 1);
  await run(db, { command: 'init', sub: 'next', ...gm }); // Red's turn
  // During Red's own turn, Blue gets Vulnerable: lasts until the end of Blue's next turn (next round).
  await run(db, { command: 'condition', sub: 'add', options: { condition: 'vulnerable', target: String(blue.id) }, ...gm });
  r = await run(db, { command: 'init', sub: 'next', ...gm }); // end of Red's turn
  assert.match(r[0].content, /End of the round/);
  assert.match(r[0].content, /Red is no longer Distracted/);
  assert.equal(db.getById(red.id).conditions.length, 0);
  assert.equal(db.getById(blue.id).conditions.length, 1, 'Blue keeps Vulnerable: their next turn is next round');

  // No /init next this time: the deal after next round clears it at the latest.
  await run(db, { command: 'init', sub: 'deal', ...gm });
  assert.equal(db.getById(blue.id).conditions.length, 1);
  await run(db, { command: 'init', sub: 'deal', ...gm });
  assert.equal(db.getById(blue.id).conditions.length, 0);

  // Ending the fight clears short-lived conditions; Prone (no timer) stays.
  await run(db, { command: 'condition', sub: 'add', options: { condition: 'vulnerable' } });
  await run(db, { command: 'condition', sub: 'add', options: { condition: 'prone' } });
  await run(db, { command: 'init', sub: 'end', ...gm });
  assert.deepEqual(db.getById(red.id).conditions.map((c) => c.key), ['prone']);
});

test('/init next reminds Shaken and Stunned characters', async () => {
  const db = openDb(':memory:');
  const red = db.createCharacter('g1', 'p1', { name: 'Red' });
  db.updateCharacter(red.id, { shaken: 1, conditions: [{ key: 'stunned', round: null, tick: null }] });
  await run(db, { command: 'init', sub: 'start', user: 'gm', gm: true });
  await run(db, { command: 'init', sub: 'deal', user: 'gm', gm: true });
  const r = await run(db, { command: 'init', sub: 'next', user: 'gm', gm: true });
  assert.match(r[0].content, /Shaken: roll Spirit/);
  assert.match(r[0].content, /Stunned: roll Vigor/);
  const show = await run(db, { command: 'init', sub: 'show' });
  assert.match(show[0].content, /◀️ \*\*now\*\*/);
});

// ---------- Dramatic Tasks ----------

test('task tokens: success 1, each raise 1 more, Critical Failure ruins it', () => {
  const t = newTask({ name: 'Bomb', need: 4 });
  applyTaskRoll(t, 'Red', 'Repair', { total: 9, success: true, raises: 1, critFail: false });
  assert.equal(t.tokens, 2);
  applyTaskRoll(t, 'Blue', 'Repair', { total: 2, success: false, raises: 0, critFail: false });
  assert.equal(t.tokens, 2);
  const line = applyTaskRoll(t, 'Red', 'Repair', { total: 4, success: true, raises: 1, critFail: false });
  assert.equal(t.status, 'won');
  assert.match(line, /complete/);
  const u = newTask({ name: 'Bomb' });
  applyTaskRoll(u, 'Red', 'Repair', { total: 1, success: false, raises: 0, critFail: true });
  assert.equal(u.status, 'lost');
});

test('task rounds follow /init deal, and run out', async () => {
  const db = openDb(':memory:');
  db.saveTask('g1', newTask({ name: 'Seal the portal', rounds: 2 }));
  assert.match(advanceTaskRound(db, 'g1', 1), /Round \*\*1\*\* of 2/);
  assert.match(advanceTaskRound(db, 'g1', 2), /last round/);
  assert.match(advanceTaskRound(db, 'g1', 3), /Failed.*time ran out/);
  // Started mid-fight in round 5: round 5 is task round 1.
  db.saveTask('g1', newTask({ name: 'Climb', rounds: 3, encounterRound: 5 }));
  assert.match(advanceTaskRound(db, 'g1', 6), /Round \*\*2\*\* of 3/);
});

test('/task: start, roll with a Club complication, show, end', async () => {
  const db = openDb(':memory:');
  const red = db.createCharacter('g1', 'p1', { name: 'Red', skills: { Repair: 'd8' } });
  let r = await run(db, { command: 'task', sub: 'start', options: { name: 'Defuse the bomb', tokens: 20, rounds: 3, modifier: -1 } });
  assert.match(r[0].content, /for the GM/);
  r = await run(db, { command: 'task', sub: 'start', options: { name: 'Defuse the bomb', tokens: 20, rounds: 3, modifier: -1 }, user: 'gm', gm: true });
  assert.match(r[0].content, /Defuse the bomb.*\n.*Round \*\*1\*\* of 3/s);

  db.saveEncounter('g1', { round: 1, order: [{ key: `pc:${red.id}`, name: 'Red', card: { label: '5♣', joker: false }, notes: [] }], combatants: [] });
  // Rolls are random (a Critical Failure would end the task), so put it back to active between rolls.
  const reopen = () => { const t = db.getTask('g1'); t.status = 'active'; db.saveTask('g1', t); };
  r = await run(db, { command: 'task', sub: 'roll', options: { trait: 'Repair' } });
  assert.match(r[0].content, /complication/);
  assert.match(r[0].content, /task difficulty -1, ♣ complication -2/);
  reopen();
  r = await run(db, { command: 'task', sub: 'roll', options: { trait: 'Repair' } });
  assert.match(r[0].content, /already rolled this round/);
  reopen();

  r = await run(db, { command: 'task', sub: 'tokens', options: { change: 30 }, user: 'gm', gm: true });
  assert.match(r[0].content, /Done!/);
  r = await run(db, { command: 'task', sub: 'roll', options: { trait: 'Repair' } });
  assert.match(r[0].content, /already over/);
  r = await run(db, { command: 'task', sub: 'end', user: 'gm', gm: true });
  assert.equal(db.getTask('g1'), null);
});

// ---------- advances ----------

test('/advance: edge, attribute, skills, rank up, warnings, log and undo', async () => {
  const db = openDb(':memory:');
  const red = db.createCharacter('g1', 'p1', { name: 'Red', agility: 'd8', smarts: 'd8', skills: { Fighting: 'd8', Notice: 'd4', Stealth: 'd4' }, edges: 'Alertness' });

  let r = await run(db, { command: 'advance', sub: 'edge', options: { edge: 'block' } });
  assert.match(r[0].content, /advance \*\*#1\*\* \(Novice\): new Edge \*\*Block/);
  assert.match(r[0].content, /Block needs Seasoned/);
  assert.equal(db.getById(red.id).edges, 'Alertness, Block');
  r = await run(db, { command: 'advance', sub: 'edge', options: { edge: 'Block' } });
  assert.match(r[0].content, /already has/);

  r = await run(db, { command: 'advance', sub: 'attribute', options: { attribute: 'agility' } });
  assert.match(r[0].content, /Agility d8 → \*\*d10/);
  r = await run(db, { command: 'advance', sub: 'attribute', options: { attribute: 'vigor' } });
  assert.match(r[0].content, /already raised at Novice/);

  r = await run(db, { command: 'advance', sub: 'skills', options: { skill: 'Notice', second: 'Stealth' } });
  assert.match(r[0].content, /Notice d4 → \*\*d6\*\*, Stealth d4 → \*\*d6/);
  assert.match(r[0].content, /Rank up! Red is now Seasoned/);
  assert.doesNotMatch(r[0].content, /⚠️/, 'two skills below their attributes: no warning');
  r = await run(db, { command: 'advance', sub: 'skills', options: { skill: 'Fighting' } });
  assert.match(r[0].content, /Fighting is below its attribute/, 'Agility is d10 now, so Fighting d8 alone gets a warning');
  r = await run(db, { command: 'advance', sub: 'undo' });
  r = await run(db, { command: 'advance', sub: 'skills', options: { skill: 'Healing', second: 'Riding' } });
  assert.match(r[0].content, /learned \*\*Healing d4\*\*, learned \*\*Riding d4/);

  let c = db.getById(red.id);
  assert.equal(c.advances, 5);
  assert.equal(c.skills.Healing, 'd4');
  r = await run(db, { command: 'advance', sub: 'log' });
  assert.match(txt(r[0]), /#5/);

  // Undo #5 (Healing/Riding), #4 (Notice/Stealth), #3 (Vigor, taken despite the warning), #2 (Agility).
  for (let k = 0; k < 4; k++) await run(db, { command: 'advance', sub: 'undo' });
  c = db.getById(red.id);
  assert.equal(c.advances, 1);
  assert.equal(c.vigor, 'd4');
  assert.equal(c.agility, 'd8');
  assert.equal(c.skills.Notice, 'd4');
  assert.equal(c.skills.Healing, undefined);
  assert.equal(c.edges, 'Alertness, Block');

  r = await run(db, { command: 'advance', sub: 'edge', options: { edge: 'Block' }, user: 'p2' });
  assert.match(r[0].content, /no active character/);
});

// ---------- sessions ----------

test('/session: start resets Bennies, notes, stats, recap hides GM notes', async () => {
  const db = openDb(':memory:');
  const red = db.createCharacter('g1', 'p1', { name: 'Red' });
  db.updateCharacter(red.id, { bennies: 0 });
  let r = await run(db, { command: 'session', sub: 'note', options: { text: 'x' } });
  assert.match(r[0].content, /No session is running/);

  r = await run(db, { command: 'session', sub: 'start', options: { title: 'The heist' }, user: 'gm', gm: true });
  assert.match(r[0].content, /Session 1: The heist begins/);
  assert.equal(db.getById(red.id).bennies, 3);

  await run(db, { command: 'session', sub: 'note', options: { text: 'Red stole the signet ring' } });
  r = await run(db, { command: 'session', sub: 'note', options: { text: 'secret', gm_only: true } });
  assert.match(r[0].content, /Only the GM/);
  await run(db, { command: 'session', sub: 'note', options: { text: 'The duke is a vampire', gm_only: true }, user: 'gm', gm: true });
  await run(db, { command: 'benny', sub: 'spend' });
  await run(db, { command: 'benny', sub: 'spend' });

  r = await run(db, { command: 'session', sub: 'end', user: 'gm', gm: true });
  const pub = txt(r[0]);
  assert.match(pub, /signet ring/);
  assert.doesNotMatch(pub, /vampire/);
  assert.match(pub, /Bennies spent: \*\*2/);
  assert.ok(r[1].flags);
  assert.match(txt(r[1]), /vampire/);

  r = await run(db, { command: 'session', sub: 'start', user: 'gm', gm: true });
  assert.match(r[0].content, /Session 2 begins/);
  r = await run(db, { command: 'session', sub: 'recap', options: { number: 1 } });
  assert.match(txt(r[0]), /The heist/);
});

// ---------- upgrading an existing database ----------

test('an older database gets the new columns on start-up', () => {
  const dir = mkdtempSync(join(tmpdir(), 'swbot-'));
  const path = join(dir, 'old.db');
  try {
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE characters (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, name TEXT NOT NULL,
      concept TEXT NOT NULL DEFAULT '', advances INTEGER NOT NULL DEFAULT 0, agility TEXT NOT NULL DEFAULT 'd4', smarts TEXT NOT NULL DEFAULT 'd4',
      spirit TEXT NOT NULL DEFAULT 'd4', strength TEXT NOT NULL DEFAULT 'd4', vigor TEXT NOT NULL DEFAULT 'd4', skills TEXT NOT NULL DEFAULT '{}',
      pace INTEGER NOT NULL DEFAULT 6, parry_bonus INTEGER NOT NULL DEFAULT 0, armor INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0,
      wounds INTEGER NOT NULL DEFAULT 0, fatigue INTEGER NOT NULL DEFAULT 0, shaken INTEGER NOT NULL DEFAULT 0, incapacitated INTEGER NOT NULL DEFAULT 0,
      bennies INTEGER NOT NULL DEFAULT 3, power_points INTEGER NOT NULL DEFAULT 0, max_pp INTEGER NOT NULL DEFAULT 0, edges TEXT NOT NULL DEFAULT '',
      hindrances TEXT NOT NULL DEFAULT '', gear TEXT NOT NULL DEFAULT '', weapons TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 0, summary_message_id TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (guild_id, user_id, name COLLATE NOCASE));
      INSERT INTO characters (guild_id, user_id, name, active) VALUES ('g1', 'p1', 'Old Red', 1);`);
    old.close();
    const db = openDb(path);
    const c = db.getCharacter('g1', 'p1');
    assert.equal(c.name, 'Old Red');
    assert.deepEqual(c.conditions, []);
    assert.deepEqual(c.advance_log, []);
    db.raw.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
