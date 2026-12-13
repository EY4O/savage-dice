import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { commands } from '../src/commands/index.js';
import { handleButton, stepPayload } from '../src/commands/tutorial.js';
import { STEPS, HEROES } from '../src/tutorialContent.js';
import { getTrait, parseDie } from '../src/swade.js';

function fake({ command = 'tutorial', sub, options = {}, user = 'p1', gm = false, customId }) {
  const replies = [];
  return {
    commandName: command,
    customId,
    guildId: 'g1',
    channelId: 'table',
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
  };
}
const ctx = (db) => ({ db, client: {} });
async function slash(db, args) {
  const i = fake(args);
  await commands.get(args.command ?? 'tutorial').execute(i, ctx(db));
  return i.replies;
}
async function click(db, customId, user = 'p1') {
  const i = fake({ customId, user });
  await handleButton(i, ctx(db));
  return i.replies;
}
const txt = (r) => (typeof r === 'string' ? r : [r.content ?? '', ...(r.embeds ?? []).map((e) => JSON.stringify(e.toJSON()))].join('\n'));
const buttonIds = (r) => r.components.flatMap((row) => row.toJSON().components.map((c) => c.custom_id));

test('practice heroes are valid sheets with a working main weapon', () => {
  for (const h of HEROES) {
    for (const a of ['agility', 'smarts', 'spirit', 'strength', 'vigor']) assert.ok(parseDie(h.sheet[a]), `${h.id} ${a}`);
    const w = h.sheet.weapons.find((x) => x.name === h.weapon);
    assert.ok(w, `${h.id} has its main weapon`);
    assert.equal(getTrait(h.sheet, w.skill).unskilled, false, `${h.id} has the skill for ${w.name}`);
    assert.ok(h.button.length <= 80);
  }
});

test('every step fits Discord limits', () => {
  const db = openDb(':memory:');
  for (let step = 0; step < STEPS.length; step++) {
    const p = stepPayload(db, { step, heroes: {}, npcIds: [] });
    const e = p.embeds[0].toJSON();
    assert.ok(e.description.length <= 4096);
    for (const f of e.fields) assert.ok(f.value.length <= 1024 && f.value.length > 0, `${STEPS[step].id} ${f.name}`);
    for (const row of p.components) assert.ok(row.toJSON().components.length <= 5);
  }
});

test('a full practice game: heroes, steps, the fight, and tidying up', async () => {
  const db = openDb(':memory:');
  // p2 already has a real character: it must come back afterwards.
  const real = db.createCharacter('g1', 'p2', { name: 'Real Hero' });

  let r = await slash(db, { sub: 'start' });
  assert.match(txt(r[0]), /Goblin Bridge/);
  assert.ok(buttonIds(r[0]).includes('tut:hero:sellsword'));
  r = await slash(db, { sub: 'start', user: 'p2' });
  assert.match(r[0].content, /already running/);

  r = await click(db, 'tut:next:0');
  assert.match(r[0].content, /Pick at least one hero/);

  r = await click(db, 'tut:hero:sellsword', 'p1');
  assert.match(r[0].content, /will play \*\*Brannoc/);
  assert.ok(r[1].flags, 'the sheet is shown privately');
  r = await click(db, 'tut:hero:sellsword', 'p2');
  assert.match(r[0].content, /already picked/);
  r = await slash(db, { sub: 'hero', options: { hero: 'mage' }, user: 'p2' });
  assert.match(r[0].content, /will play \*\*Ilsa/);
  assert.equal(db.getCharacter('g1', 'p2').name, 'Ilsa', 'the practice hero is active');

  r = await click(db, 'tut:next:0', 'p2');
  assert.match(r[0].content, /Only whoever started/);
  r = await click(db, 'tut:next:0', 'p1');
  assert.match(txt(r[0]), /Meet your hero/);
  r = await click(db, 'tut:next:0', 'p1');
  assert.match(r[0].content, /already done/);

  // Play along: the commands the steps ask for work with the practice heroes.
  let s = await slash(db, { command: 'trait', options: { trait: 'Notice' } });
  assert.match(s[0].content, /Brannoc\*\* · Notice/);

  await click(db, 'tut:next:1'); // notice
  await click(db, 'tut:next:2'); // bridge
  r = await click(db, 'tut:next:3'); // fight!
  assert.match(r[0].content, /Round 1/);
  const enc = db.getEncounter('g1');
  assert.equal(enc.combatants.length, 4, '2 heroes + 2 goblins');
  const goblins = db.listNpcs('g1');
  assert.equal(goblins.length, 2);

  // Attack a goblin with foe: the bot rolls vs Parry 5 and applies the damage.
  for (let k = 0; k < 30 && !db.getNpcById(goblins[0].id).incapacitated; k++) {
    s = await slash(db, { command: 'attack', options: { weapon: 'Long sword', foe: String(goblins[0].id) } });
    assert.ok(s[0].content.includes(`Long sword (Fighting) → ${goblins[0].name} (TN 5)`), s[0].content);
  }
  assert.equal(db.getNpcById(goblins[0].id).incapacitated, 1, 'a sword eventually drops a goblin');
  s = await slash(db, { command: 'attack', options: { weapon: 'Long sword', foe: String(goblins[0].id) } });
  assert.match(s[0].content, /already out of the fight/);

  r = await click(db, 'tut:next:4'); // goblins strike back
  assert.ok(r[0].content.includes(goblins[1].name), 'the standing goblin attacks');
  assert.ok(!r[0].content.includes(`${goblins[0].name}** jabs`), 'a downed goblin does not attack');
  r = await click(db, 'tut:next:5'); // round two
  assert.match(r[0].content, /Round 2/);
  assert.equal(db.getEncounter('g1').combatants.length, 3, 'the downed goblin left the fight');
  r = await click(db, 'tut:next:6'); // victory
  assert.match(txt(r[0]), /Victory/);
  assert.ok(buttonIds(r[0]).includes('tut:end'));

  r = await click(db, 'tut:end', 'p2');
  assert.match(r[0].content, /Only whoever started/);
  r = await click(db, 'tut:end', 'p1');
  assert.match(txt(r[0]), /2 practice heroes and 2 goblins removed/);
  assert.equal(db.listNpcs('g1').length, 0);
  assert.equal(db.getEncounter('g1'), null);
  assert.equal(db.getTutorial('g1'), null);
  assert.equal(db.getCharacter('g1', 'p1'), null, 'p1 had no character before');
  assert.equal(db.getCharacter('g1', 'p2').id, real.id, "p2's real character is active again");
});

test('the GM can end a practice game someone else started; a fight blocks starting one', async () => {
  const db = openDb(':memory:');
  db.saveEncounter('g1', { round: 1, combatants: [], order: [] });
  let r = await slash(db, { sub: 'start' });
  assert.match(r[0].content, /A fight is running/);
  db.endEncounter('g1');
  await slash(db, { sub: 'start' });
  await slash(db, { sub: 'hero', options: { hero: 'thief' } });
  r = await slash(db, { sub: 'end', user: 'gm', gm: true });
  assert.match(txt(r[0]), /1 practice hero and 0 goblins/);
  r = await slash(db, { sub: 'next' });
  assert.match(r[0].content, /No practice game/);
});
