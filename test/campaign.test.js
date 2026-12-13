import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { commands } from '../src/commands/index.js';
import { autocompleteCampaign } from '../src/commands/campaign.js';

function fake({ sub, options = {}, user = 'gm', gm = true, channel = 'table' }) {
  const replies = [];
  return {
    commandName: 'campaign',
    guildId: 'g1',
    channelId: channel,
    user: { id: user },
    member: { roles: [] },
    memberPermissions: { has: () => gm },
    replies,
    options: {
      getSubcommand: () => sub,
      getString: (n) => options[n] ?? null,
      getFocused: () => options.typed ?? '',
    },
    reply: async (p) => replies.push(p),
    followUp: async (p) => replies.push(p),
    respond: async (choices) => replies.push({ choices }),
  };
}

async function run(db, args) {
  const i = fake(args);
  await commands.get('campaign').execute(i, { db, client: {} });
  return i.replies;
}

const txt = (r) => [r.content ?? '', ...(r.embeds ?? []).map((e) => JSON.stringify(e.toJSON()))].join('\n');

function seed(db) {
  const red = db.createCharacter('g1', 'p1', { name: 'Red', max_pp: 10 });
  db.updateCharacter(red.id, { wounds: 2, shaken: 1, bennies: 0, power_points: 3 });
  db.createCharacter('g1', 'p2', { name: 'Blue' });
  db.createNpc('g1', { name: 'Orc Boss', wild_card: 1 });
  db.saveEncounter('g1', { round: 3 });
}

test('players cannot start a campaign', async () => {
  const db = openDb(':memory:');
  const r = await run(db, { sub: 'new', options: { name: 'X' }, gm: false, user: 'p1' });
  assert.match(r[0].content, /for the GM/);
  assert.equal(db.currentCampaign('g1'), null);
});

test('new campaign retires heroes and NPCs, saves them, and posts a welcome', async () => {
  const db = openDb(':memory:');
  seed(db);
  const r = await run(db, { sub: 'new', options: { name: 'The Sunken Crown', pitch: 'Pirates and drowned gods.' } });

  assert.equal(r[0].flags, undefined, 'welcome is public');
  assert.match(txt(r[0]), /The Sunken Crown/);
  assert.match(txt(r[0]), /Pirates and drowned gods/);
  assert.match(txt(r[0]), /sheet create/);
  assert.ok(r[1].flags, 'GM summary is private');
  assert.match(r[1].content, /2 character\(s\) retired/);

  assert.equal(db.listCharacters('g1').length, 0);
  assert.equal(db.listNpcs('g1').length, 0);
  assert.equal(db.getEncounter('g1'), null, 'fight ended');
  assert.equal(db.listArchived('g1').length, 2);
  assert.equal(db.listArchived('g1', 'npc').length, 1);
  assert.equal(db.currentCampaign('g1').name, 'The Sunken Crown');
  assert.equal(db.getSettings('g1').gm_bennies, 0);

  // A player can reuse a retired hero's name right away.
  db.createCharacter('g1', 'p1', { name: 'Red' });
});

test('keep heroes: healed, Bennies and Power Points reset', async () => {
  const db = openDb(':memory:');
  seed(db);
  await run(db, { sub: 'new', options: { name: 'Book Two', heroes: 'keep', npcs: 'keep' } });
  const red = db.getCharacter('g1', 'p1');
  assert.deepEqual([red.wounds, red.shaken, red.bennies, red.power_points], [0, 0, 3, 10]);
  assert.equal(db.getNpc('g1', 'Orc Boss').bennies, 2);
  assert.equal(db.getSettings('g1').gm_bennies, 2);
});

test('second campaign closes the first; history and restore', async () => {
  const db = openDb(':memory:');
  await run(db, { sub: 'new', options: { name: 'First' } });
  db.createCharacter('g1', 'p1', { name: 'Red', concept: 'Sky pirate', agility: 'd10' });
  await run(db, { sub: 'new', options: { name: 'Second' } });

  let r = await run(db, { sub: 'history', gm: false, user: 'p1' });
  assert.match(r[0].content, /\*\*Second\*\*.*now playing/);
  assert.match(r[0].content, /\*\*First\*\*.* to .*1 hero saved/);

  const ac = fake({ sub: 'restore', options: { typed: 're' } });
  await autocompleteCampaign(ac, db);
  const [choice] = ac.replies[0].choices;
  assert.equal(choice.name, 'Red (from First)');

  r = await run(db, { sub: 'restore', options: { hero: choice.value } });
  assert.match(r[0].content, /Red\*\* is back/);
  const red = db.getCharacter('g1', 'p1');
  assert.equal(red.agility, 'd10');
  assert.equal(red.concept, 'Sky pirate');
  assert.equal(red.active, 1);
  assert.equal(db.listArchived('g1').length, 0);

  r = await run(db, { sub: 'info', gm: false, user: 'p2' });
  assert.match(txt(r[0]), /Second/);
  assert.match(txt(r[0]), /Red/);
});

test('restore refuses a name clash and junk ids', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'p1', { name: 'Red' });
  await run(db, { sub: 'new', options: { name: 'One' } });
  db.createCharacter('g1', 'p1', { name: 'Red' });
  const id = String(db.listArchived('g1')[0].id);
  let r = await run(db, { sub: 'restore', options: { hero: id } });
  assert.match(r[0].content, /already has a character called/);
  r = await run(db, { sub: 'restore', options: { hero: 'abc' } });
  assert.match(r[0].content, /Pick a saved hero/);
});

test('info with no campaign tells the GM how to start one', async () => {
  const db = openDb(':memory:');
  const r = await run(db, { sub: 'info', gm: false });
  assert.match(txt(r[0]), /campaign new/);
});
