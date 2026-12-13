import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import * as initCmd from '../src/commands/init.js';
import * as taskCmd from '../src/commands/task.js';
import * as statusCmd from '../src/commands/status.js';
import { handleComponent, nextIfTurn, turnComponents } from '../src/combatButtons.js';
import { addCondition } from '../src/conditions.js';
import { gmKey, handleGmButton, startGmTutorial, tutorialNudge } from '../src/gmTutorial.js';

const HERO = {
  name: 'Red', agility: 'd8', smarts: 'd6', spirit: 'd6', strength: 'd8', vigor: 'd8', bennies: 3,
  skills: { Fighting: 'd8', Notice: 'd6', Repair: 'd6' },
  weapons: [{ name: 'Long sword', skill: 'Fighting', damage: 'Str+d8', ap: 0, range: '' }],
};

function fake({ sub, options = {}, user = 'p1', gm = false, customId, values, message }) {
  const replies = [];
  return {
    customId, values, message, guildId: 'g1', channelId: 'table',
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
    reply: async (p) => replies.push(p),
    followUp: async (p) => replies.push(p),
    update: async (p) => replies.push({ updated: true, ...p }),
  };
}
async function exec(mod, db, args) {
  const i = fake(args);
  await mod.execute(i, { db, client: {} });
  return i.replies;
}
async function click(db, customId, args = {}) {
  const i = fake({ customId, ...args });
  await handleComponent(i, { db, client: {} });
  return i.replies;
}
const ids = (rows = []) => rows.flatMap((row) => (row.toJSON?.() ?? row).components.map((c) => c.custom_id));
const text = (r) => r?.content ?? '';

function setup() {
  const db = openDb(':memory:');
  const hero = db.createCharacter('g1', 'p1', HERO);
  const bandit = db.createNpc('g1', {
    name: 'Bandit', parry: 5, toughness: 5, skills: { Fighting: 'd6', Notice: 'd4' },
    attacks: [{ name: 'Club', skill: 'Fighting', damage: 'Str+d4' }],
  });
  return { db, hero, bandit };
}

/** Deal round 1 by button, then put the hero's card first so the test knows the order. */
async function dealHeroFirst(db, bandit) {
  await exec(initCmd, db, { sub: 'start', gm: true });
  await click(db, 'cb:add', { gm: true, values: [String(bandit.id)] });
  await click(db, 'cb:deal:0', { gm: true });
  const s = db.getEncounter('g1');
  s.order.sort((a) => (a.key.startsWith('pc:') ? -1 : 1));
  db.saveEncounter('g1', s);
}

test('starting a fight: add NPCs from a menu and deal with a button (GM only)', async () => {
  const { db, bandit } = setup();
  const [start] = await exec(initCmd, db, { sub: 'start', gm: true });
  assert.deepEqual(ids(start.components), ['cb:add', 'cb:deal:0']);

  const refused = await click(db, 'cb:add', { values: [String(bandit.id)] });
  assert.match(text(refused[0]), /Only the GM/);
  const added = await click(db, 'cb:add', { gm: true, values: [String(bandit.id)] });
  assert.ok(added[0].updated);
  assert.match(added[0].content, /Bandit/);
  assert.ok(db.getEncounter('g1').combatants.some((c) => c.key === `npc:${bandit.id}`));
  assert.deepEqual(ids(added[0].components), ['cb:deal:0'], 'nobody left to add, so no menu');

  assert.match(text((await click(db, 'cb:deal:0'))[0]), /Only the GM/);
  const dealt = await click(db, 'cb:deal:0', { gm: true });
  assert.deepEqual(dealt[0].components, [], 'the old buttons go away');
  assert.match(dealt[1].content, /Round 1/);
  assert.deepEqual(ids(dealt[1].components), ['cb:next:1:-1']);
  assert.match(text((await click(db, 'cb:deal:0', { gm: true }))[0]), /already dealt/);
});

test('Next turn: the GM or the acting hero\'s player, and never twice from an old message', async () => {
  const { db, hero, bandit } = setup();
  await dealHeroFirst(db, bandit);

  assert.match(text((await click(db, 'cb:next:1:-1', { user: 'p2' }))[0]), /Only the GM or \*\*Red\*\*'s player/);
  const first = await click(db, 'cb:next:1:-1', { user: 'p1' });
  assert.match(first[1].content, /Red\*\*'s turn/);
  assert.ok(ids(first[1].components).includes('cb:next:1:0'));
  assert.match(text((await click(db, 'cb:next:1:-1', { user: 'p1' }))[0]), /already moved on/);

  // An attack result on your own turn gets a Next turn button; not on someone else's.
  assert.equal(nextIfTurn(db, 'g1', `pc:${hero.id}`).length, 1);
  assert.equal(nextIfTurn(db, 'g1', `npc:${bandit.id}`).length, 0);

  // Red hasn't done anything: Next turn asks first, privately.
  const [ask] = await click(db, 'cb:next:1:0', { user: 'p1' });
  assert.ok(ask.flags);
  assert.match(ask.content, /hasn't done anything this turn/);
  assert.deepEqual(ids(ask.components), ['cb:next:1:0:ok', 'cb:keep']);
  assert.equal(db.getEncounter('g1').turn, 0, 'nothing moved yet');
  const [kept] = await click(db, 'cb:keep', { user: 'p1' });
  assert.ok(kept.updated);
  assert.deepEqual(kept.components, []);

  const second = await click(db, 'cb:next:1:0:ok', { user: 'p1' });
  assert.ok(second[0].updated, 'the question closes');
  assert.match(second[1].content, /Bandit\*\*'s turn/);
  assert.ok(ids(second[1].components).includes(`cb:npc:${bandit.id}`), 'the GM gets the NPC\'s actions');
  assert.match(text((await click(db, 'cb:next:1:1', { user: 'p1' }))[0]), /Only the GM/, 'a player can\'t end the NPC\'s turn');

  const end = await click(db, 'cb:next:1:1', { gm: true });
  assert.match(end[1].content, /End of the round/);
  assert.deepEqual(ids(end[1].components), ['cb:deal:1', 'cb:end:1']);
  const over = await click(db, 'cb:end:1', { gm: true });
  assert.match(over[1].content, /Encounter over/);
  assert.equal(db.getEncounter('g1'), null);
});

test('an NPC\'s turn: the GM picks an attack and a hero, or rolls a skill', async () => {
  const { db, hero, bandit } = setup();
  await dealHeroFirst(db, bandit);
  await click(db, 'cb:next:1:-1', { gm: true });
  await click(db, 'cb:next:1:0:ok', { gm: true });

  assert.match(text((await click(db, `cb:npc:${bandit.id}`))[0]), /for the GM/);
  const [panel] = await click(db, `cb:npc:${bandit.id}`, { gm: true });
  assert.ok(panel.flags, 'only the GM sees the panel');
  assert.deepEqual(ids(panel.components), [`cb:na:${bandit.id}:0`, `cb:nt:${bandit.id}`, 'cb:next:1:1']);
  const heroes = panel.components[0].toJSON().components[0].options.map((o) => o.value);
  assert.deepEqual(heroes, [String(hero.id)]);

  const attack = await click(db, `cb:na:${bandit.id}:0`, { gm: true, values: [String(hero.id)] });
  assert.match(attack[0].content, /Club → Red/);
  assert.match(attack[1].content, /Bandit\*\* attacks \*\*Red\*\* with Club/);
  assert.ok(ids(attack[1].components).includes('cb:next:1:1'));

  const roll = await click(db, `cb:nt:${bandit.id}`, { gm: true, values: ['Notice'] });
  assert.match(roll[0].content, /Bandit/);
  assert.match(roll[0].content, /Notice/);
});

test('Shaken at the start of a turn: Recover (Spirit) once, or spend a Benny', async () => {
  const { db, hero, bandit } = setup();
  db.updateCharacter(hero.id, { shaken: 1, bennies: 2 });
  await dealHeroFirst(db, bandit);
  const turn = await click(db, 'cb:next:1:-1', { gm: true });
  const tick = db.getEncounter('g1').tick;
  assert.deepEqual(ids(turn[1].components), ['cb:next:1:0', `cb:rs:pc:${hero.id}:${tick}`, `cb:rb:pc:${hero.id}:${tick}`, `cb:pc:${hero.id}`]);

  assert.match(text((await click(db, `cb:rs:pc:${hero.id}:${tick}`, { user: 'p2' }))[0]), /Only the GM or \*\*Red\*\*'s player/);
  const rolled = await click(db, `cb:rs:pc:${hero.id}:${tick}`, { user: 'p1' });
  assert.match(rolled[1].content, /Recover from Shaken \(Spirit\)/);
  assert.ok(!ids(rolled[0].components).includes(`cb:rs:pc:${hero.id}:${tick}`), 'one Spirit roll per turn');
  assert.match(text((await click(db, `cb:rs:pc:${hero.id}:${tick}`, { user: 'p1' }))[0]), /Already tried|isn't Shaken/);

  // Whatever the roll did, a Benny still works while Shaken.
  db.updateCharacter(hero.id, { shaken: 1 });
  const before = db.getById(hero.id).bennies;
  const benny = await click(db, `cb:rb:pc:${hero.id}:${tick}`, { user: 'p1' });
  assert.match(benny[1].content, /spends a Benny/);
  assert.equal(db.getById(hero.id).shaken, 0);
  assert.equal(db.getById(hero.id).bennies, before - 1);
  assert.deepEqual(ids(benny[0].components), ['cb:next:1:0', `cb:pc:${hero.id}`]);
});

test('a hero\'s turn: their player opens an actions panel to attack a foe or roll a skill', async () => {
  const { db, hero, bandit } = setup();
  await dealHeroFirst(db, bandit);
  const turn = await click(db, 'cb:next:1:-1', { gm: true });
  assert.deepEqual(ids(turn[1].components), ['cb:next:1:0', `cb:pc:${hero.id}`]);

  assert.match(text((await click(db, `cb:pc:${hero.id}`, { user: 'p2' }))[0]), /Only \*\*Red\*\*'s player/);
  const [panel] = await click(db, `cb:pc:${hero.id}`, { user: 'p1' });
  assert.ok(panel.flags, 'only the player sees the panel');
  assert.deepEqual(ids(panel.components), [`cb:ha:${hero.id}:0`, `cb:ht:${hero.id}`, 'cb:next:1:0']);
  const targets = panel.components[0].toJSON().components[0].options.map((o) => o.value);
  assert.deepEqual(targets, [String(bandit.id), 'none']);
  assert.ok(!JSON.stringify(panel).includes('Parry'), 'the foe\'s numbers stay hidden');

  const attack = await click(db, `cb:ha:${hero.id}:0`, { user: 'p1', values: [String(bandit.id)] });
  assert.ok(!attack[0].flags, 'the attack is posted for everyone');
  assert.match(attack[0].content, /Long sword \(Fighting\) → Bandit/);
  assert.deepEqual(ids(attack[0].components), ['cb:next:1:0']);
  const plain = await click(db, `cb:ha:${hero.id}:0`, { user: 'p1', values: ['none'] });
  assert.match(plain[0].content, /Long sword/);

  const roll = await click(db, `cb:ht:${hero.id}`, { user: 'p1', values: ['Notice'] });
  assert.match(roll[0].content, /Notice/);
  // Red has acted, so Next turn goes straight on with no question.
  const next = await click(db, 'cb:next:1:0', { user: 'p1' });
  assert.match(next[1].content, /Bandit\*\*'s turn/);
  assert.match(text((await click(db, `cb:ht:${hero.id}`, { user: 'p2', values: ['Notice'] }))[0]), /Only/);
});

test('Stunned on an NPC\'s turn: the GM rolls Vigor to recover', async () => {
  const { db, bandit } = setup();
  db.updateNpc(bandit.id, { conditions: addCondition({ conditions: [] }, 'stunned', null) });
  await dealHeroFirst(db, bandit);
  await click(db, 'cb:next:1:-1', { gm: true });
  const turn = await click(db, 'cb:next:1:0:ok', { gm: true });
  const tick = db.getEncounter('g1').tick;
  const rv =`cb:rv:npc:${bandit.id}:${tick}`;
  assert.ok(ids(turn[1].components).includes(rv));
  assert.match(text((await click(db, rv, { user: 'p1' }))[0]), /Only the GM/);
  const res = await click(db, rv, { gm: true });
  assert.match(res[1].content, /Recover from Stunned \(Vigor\)/);
  assert.ok(!ids(turnComponents(db, db.getEncounter('g1'))).includes(rv));
});

test('taking Wounds offers Soak with a Benny to that hero\'s player', async () => {
  const { db, hero } = setup();
  const [hit] = await exec(statusCmd, db, { sub: 'damage', options: { amount: 14 }, user: 'p1' });
  const soakId = ids(hit.components)[0];
  assert.match(soakId, new RegExp(`^cb:soak:${hero.id}:\\d$`));
  const wounded = db.getById(hero.id);
  assert.ok(wounded.wounds > 0);

  assert.match(text((await click(db, soakId, { user: 'p2', message: hit }))[0]), /Only \*\*Red\*\*'s player/);
  const soaked = await click(db, soakId, { user: 'p1', message: hit });
  assert.deepEqual(soaked[0].components, [], 'the soak button is used up');
  assert.match(soaked[1].content, /Soak \(Vigor\), spent a Benny/);
  assert.equal(db.getById(hero.id).bennies, wounded.bennies - 1);
});

test('GM tutorial: the end of a round or fight shows the GM a "next tutorial step" prompt right there', async () => {
  const db = openDb(':memory:');
  const gm = { user: 'gm1', gm: true };
  await startGmTutorial(fake(gm), { db, client: {} }, 'new');
  const tut = db.getTutorial(gmKey('g1'));
  tut.step = 3; // "Step 3: Start a fight" (the welcome is step 0)
  db.saveTutorial(gmKey('g1'), tut);

  await exec(initCmd, db, { sub: 'start', ...gm });
  await click(db, 'cb:deal:0', gm);
  await click(db, 'cb:next:1:-1', gm);
  // Only the Practice Hero is in: ending their turn ends the round.
  const end = await click(db, 'cb:next:1:0:ok', gm);
  assert.match(end[1].content, /End of the round/);
  const nudge = end[2];
  assert.ok(nudge.flags, 'only the GM sees it');
  assert.match(nudge.content, /Step 3: Start a fight/);
  assert.deepEqual(ids(nudge.components), ['tut:gmn:3', 'tut:gms:3']);

  // Players ending a round don't get it; neither does anyone when no tutorial is running.
  assert.equal(tutorialNudge(db, 'g1', 'p1'), null);

  // "Show again" repeats the step; "Next" moves on, right here.
  const again = fake({ ...gm, customId: 'tut:gms:3' });
  await handleGmButton(again, { db, client: {} });
  const shown = again.replies[0].embeds[0].toJSON();
  assert.match(shown.title, /Step 3/);
  assert.match(shown.footer.text, /^Step 3 of 9/, 'the footer matches the title');
  assert.equal(db.getTutorial(gmKey('g1')).step, 3);
  const next = fake({ ...gm, customId: 'tut:gmn:3' });
  await handleGmButton(next, { db, client: {} });
  assert.match(next.replies[0].embeds[0].toJSON().title, /Step 4/);

  // Ending the fight shows it too.
  const over = await click(db, 'cb:end:1', gm);
  assert.match(over[1].content, /Encounter over/);
  assert.match(over[2].content, /Step 4:/);
});

test('GM tutorial: a task round, a finished task, or ending the task shows the prompt too', async () => {
  const db = openDb(':memory:');
  const gm = { user: 'gm1', gm: true };
  await startGmTutorial(fake(gm), { db, client: {} }, 'new');
  const tut = db.getTutorial(gmKey('g1'));
  tut.step = 6; // "Step 6: Dramatic Tasks"
  db.saveTutorial(gmKey('g1'), tut);
  const heroId = tut.heroId;

  await exec(taskCmd, db, { sub: 'start', options: { name: 'Practice vault', tokens: 3, rounds: 3 }, ...gm });
  const round = await click(db, 'cb:tn:1', gm);
  assert.match(round[1].content, /Practice vault/);
  assert.match(round[2].content, /Step 6: Dramatic Tasks/);
  assert.deepEqual(ids(round[2].components), ['tut:gmn:6', 'tut:gms:6']);

  // A roll that doesn't finish the task: no prompt. One that does: the prompt.
  const t = db.getTask('g1');
  t.tokens = 0;
  db.saveTask('g1', t);
  let rolled;
  for (let i = 0; i < 40 && db.getTask('g1').status === 'active'; i += 1) {
    rolled = await click(db, `cb:tp:${heroId}`, { ...gm, values: ['Agility'] });
    if (db.getTask('g1').status === 'active') assert.equal(rolled.length, 2, 'no prompt mid-task');
  }
  assert.notEqual(db.getTask('g1').status, 'active');
  assert.match(rolled[2].content, /Step 6/);

  const [ended, prompt] = await exec(taskCmd, db, { sub: 'end', ...gm });
  assert.match(ended.content, /Stopped tracking/);
  assert.match(prompt.content, /Step 6/);
});

test('Dramatic Tasks: Roll for the task opens your own trait menu; the GM moves the round on', async () => {
  const { db, hero } = setup();
  const [start] = await exec(taskCmd, db, { sub: 'start', options: { name: 'Fix the cart', skills: 'Repair' }, gm: true });
  assert.deepEqual(ids(start.components), ['cb:tr', 'cb:tn:1']);

  const [menu] = await click(db, 'cb:tr', { user: 'p1' });
  assert.ok(menu.flags, 'the menu is private');
  assert.match(menu.content, /Repair/);
  assert.deepEqual(ids(menu.components), [`cb:tp:${hero.id}`]);
  assert.match(text((await click(db, 'cb:tr', { user: 'p9' }))[0]), /no active character/);

  assert.match(text((await click(db, `cb:tp:${hero.id}`, { user: 'p2', values: ['Repair'] }))[0]), /not your hero/);
  const rolled = await click(db, `cb:tp:${hero.id}`, { user: 'p1', values: ['Repair'] });
  assert.match(rolled[1].content, /Repair for "Fix the cart"/);
  assert.equal(db.getTask('g1').rolls.length, 1);

  assert.match(text((await click(db, 'cb:tn:1', { user: 'p1' }))[0]), /Only the GM/);
  if (db.getTask('g1').status === 'active') {
    const next = await click(db, 'cb:tn:1', { gm: true, message: start });
    assert.equal(db.getTask('g1').round, 2);
    assert.match(next[1].content, /Fix the cart/);
    assert.match(text((await click(db, 'cb:tn:1', { gm: true }))[0]), /already moved on/);
  }
});
