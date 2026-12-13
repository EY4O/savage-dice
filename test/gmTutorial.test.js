import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { commands } from '../src/commands/index.js';
import { handleButton } from '../src/commands/tutorial.js';
import { stepPayload, gmKey } from '../src/gmTutorial.js';
import { GM_STEPS, SAMPLE_STAT_BLOCK } from '../src/gmTutorialContent.js';
import { parseStatBlock } from '../src/statblock.js';

function fake({ command = 'tutorial', sub, options = {}, user = 'gm', gm = true, customId, channelId = 'screen' }) {
  const replies = [];
  const i = {
    commandName: command, customId, guildId: 'g1', channelId,
    user: { id: user, username: user, tag: user },
    member: { displayName: user, roles: [] },
    memberPermissions: { has: () => gm },
    replies,
    options: {
      getSubcommand: () => sub,
      getString: (n) => options[n] ?? null,
      getInteger: (n) => options[n] ?? null,
      getBoolean: (n) => options[n] ?? null,
      getUser: () => null,
      getRole: () => null,
    },
    reply: async (p) => { replies.push(p); i.replied = true; },
    followUp: async (p) => replies.push(p),
    deferReply: async () => { i.deferred = true; },
    editReply: async (p) => replies.push(p),
    channel: { send: async (p) => replies.push(p) },
  };
  return i;
}
const ctx = (db) => ({ db, client: {} });
async function run(db, args) {
  const i = fake(args);
  await commands.get(args.command ?? 'tutorial').execute(i, ctx(db));
  return i.replies;
}
async function click(db, customId, args = {}) {
  const i = fake({ customId, ...args });
  await handleButton(i, ctx(db));
  return i.replies;
}
const txt = (r) => [typeof r === 'string' ? r : r.content ?? '', ...((r.embeds ?? []).map((e) => JSON.stringify(e.toJSON?.() ?? e)))].join('\n');

test('the sample stat block reads as a Wild Card ogre', () => {
  const { npc } = parseStatBlock(SAMPLE_STAT_BLOCK);
  assert.equal(npc.name, 'Practice Ogre');
  assert.equal(npc.wild_card, 1);
  assert.equal(npc.toughness, 11);
  assert.ok(npc.attacks.some((a) => /club/i.test(a.name)));
});

test('every GM step fits Discord limits, on both tracks; the quick tour skips the rules', () => {
  for (const track of ['new', 'quick']) {
    for (let step = 0; step < GM_STEPS.length; step++) {
      const e = stepPayload({ step, track }).embeds[0].toJSON();
      assert.ok(e.description.length <= 4096);
      for (const f of e.fields) assert.ok(f.value.length <= 1024, `${GM_STEPS[step].id} ${f.name}`);
      if (track === 'quick') assert.doesNotMatch(e.description, /rules behind it/);
    }
  }
  assert.match(stepPayload({ step: 2, track: 'new' }).embeds[0].toJSON().description, /rules behind it/);
});

test('players cannot start it; a running fight blocks it', async () => {
  const db = openDb(':memory:');
  let r = await run(db, { sub: 'gm', user: 'p1', gm: false });
  assert.match(r[0].content, /for the GM/);
  db.saveEncounter('g1', { round: 1, combatants: [], order: [] });
  r = await run(db, { sub: 'gm' });
  assert.match(r[0].content, /fight is running/);
});

test('a GM walks through every step, trying the commands, and it all gets tidied up', async () => {
  const db = openDb(':memory:');
  const real = db.createCharacter('g1', 'gm', { name: 'Gwen' }); // the GM's own hero
  const realNpc = db.createNpc('g1', { name: 'Practice Squad Leader' }); // made before: must survive
  db.setSetting('g1', 'dm_screen_channel_id', 'screen');

  let r = await run(db, { sub: 'gm', options: { track: 'new' } });
  assert.match(txt(r[0]), /welcome behind the screen/);
  assert.equal(r[0].flags, undefined, 'shown openly in #dm-screen');
  assert.equal(db.getCharacter('g1', 'gm').name, 'Practice Hero', 'practice hero is active');
  assert.ok(db.getNpc('g1', 'Practice Bandit'));

  // Elsewhere, it's private.
  r = await run(db, { sub: 'gm', channelId: 'table' });
  assert.ok(r[0].flags, 'outside #dm-screen only the GM sees it');
  assert.match(r[0].content, /on the welcome/);

  const next = async (n) => (await click(db, `tut:gmn:${n}`))[0];
  let page = await next(0);
  assert.match(txt(page), /Your private screen/);
  r = await run(db, { command: 'dm', sub: 'roll', options: { dice: '2d6' } });
  assert.match(txt(r[0]), /2d6/);

  page = await next(1);
  assert.match(txt(page), /Practice Ogre/, 'shows the stat block to paste');
  db.createNpc('g1', { ...parseStatBlock(SAMPLE_STAT_BLOCK).npc }); // what /npc import does
  r = await run(db, { command: 'npc', sub: 'copy', options: { npc: 'Practice Bandit', new_name: 'Practice Bandit 2' } });
  assert.ok(db.getNpc('g1', 'Practice Bandit 2'));

  page = await next(2);
  assert.match(txt(page), /Start a fight/);
  await run(db, { command: 'init', sub: 'start', options: { party: false } });
  await run(db, { command: 'init', sub: 'add', options: { npc: 'Practice Bandit' } });
  await run(db, { command: 'init', sub: 'add', options: { label: 'Practice Hero' } });
  await run(db, { command: 'init', sub: 'deal' });
  assert.equal(db.getEncounter('g1').combatants.length, 2);

  page = await next(3);
  r = await run(db, { command: 'npc', sub: 'attack', options: { npc: 'Practice Bandit', attack: 'Cudgel', target: 'Practice Hero', apply: true } });
  assert.match(txt(r[0]), /Cudgel/);
  r = await run(db, { command: 'attack', options: { weapon: 'Short sword', foe: 'Practice Bandit' } });
  assert.match(txt(r[0]), /Short sword \(Fighting\) → Practice Bandit/);
  r = await run(db, { command: 'condition', sub: 'add', options: { condition: 'vulnerable', npc: 'Practice Bandit' } });
  assert.match(txt(r[0]), /Vulnerable/i);

  page = await next(4);
  r = await run(db, { command: 'benny', sub: 'give', options: { target: 'Practice Hero', reason: 'Practice' } });
  assert.match(txt(r[0]), /Practice Hero/);

  // Back and forward again.
  page = (await click(db, 'tut:gmb:5'))[0];
  assert.match(txt(page), /Attacks, damage/);
  page = await next(4);

  page = await next(5);
  assert.match(txt(page), /Dramatic Tasks/);
  await run(db, { command: 'task', sub: 'start', options: { name: 'Practice vault', tokens: 3, rounds: 2, skills: 'Thievery' } });
  r = await run(db, { command: 'task', sub: 'roll', options: { trait: 'Thievery' } });
  assert.match(txt(r[0]), /Thievery/);

  page = await next(6);
  r = await run(db, { command: 'advance', sub: 'skills', options: { skill: 'Fighting' } });
  assert.match(txt(r[0]), /Fighting/);

  page = await next(7);
  assert.match(txt(page), /Between sessions/);
  page = await next(8);
  assert.match(txt(page), /Leading the player tutorial/);
  assert.ok(page.components[0].toJSON().components.some((c) => c.custom_id === 'tut:gme'));
  r = await click(db, 'tut:gmn:8');
  assert.match(r[0].content, /already done/);

  // A player can't press the GM's buttons.
  r = await click(db, 'tut:gme', { user: 'p1', gm: false });
  assert.match(r[0].content, /for GMs/);

  r = await click(db, 'tut:gme');
  const out = txt(r[0]);
  assert.match(out, /ready to run a game/);
  assert.match(out, /practice fight/);
  assert.match(out, /Dramatic Task/);
  assert.match(out, /3 practice NPCs/, 'bandit, its copy and the ogre');
  assert.match(out, /Gwen\*\* is your active character again/);
  assert.equal(db.getEncounter('g1'), null);
  assert.equal(db.getTask('g1'), null);
  assert.deepEqual(db.listNpcs('g1').map((n) => n.id), [realNpc.id], 'NPCs made before the tutorial stay');
  assert.equal(db.getCharacter('g1', 'gm', 'Practice Hero'), null);
  assert.equal(db.getCharacter('g1', 'gm').id, real.id);
  assert.equal(db.getTutorial(gmKey('g1')), null);
  r = await click(db, 'tut:gmn:0');
  assert.match(r[0].content, /is over/);
});

test('/tutorial gm-end stops it any time; it does not touch a players\' tutorial', async () => {
  const db = openDb(':memory:');
  await run(db, { sub: 'start', user: 'p1', gm: false });
  await run(db, { sub: 'gm', options: { track: 'quick' } });
  let r = await run(db, { sub: 'gm-end' });
  assert.match(txt(r[0]), /Practice Hero/);
  assert.ok(db.getTutorial('g1'), 'the players\' tutorial is still running');
  r = await run(db, { sub: 'gm-end' });
  assert.match(r[0].content, /No GM tutorial/);
});
