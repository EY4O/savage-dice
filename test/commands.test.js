// End-to-end checks of the command handlers with fake Discord interactions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { commands, commandData, modalHandlers } from '../src/commands/index.js';
import { autocomplete } from '../src/util.js';

function fake(db, { command, sub, options = {}, user = 'u1', gm = false, channel = 'table', fields }) {
  const replies = [];
  const i = {
    commandName: command,
    guildId: 'g1',
    channelId: channel,
    user: { id: user, username: user, displayName: user, tag: user },
    member: { displayName: user, roles: [] },
    memberPermissions: { has: () => gm },
    replies,
    options: {
      getSubcommand: () => sub,
      getString: (n) => options[n] ?? null,
      getInteger: (n) => options[n] ?? null,
      getBoolean: (n) => options[n] ?? null,
      getUser: (n) => options[n] ?? null,
      getRole: (n) => options[n] ?? null,
      get: (n) => (options[n] != null ? { value: options[n] } : null),
      getFocused: (full) => (full ? { name: options._focus, value: options[options._focus] ?? '' } : options[options._focus] ?? ''),
    },
    fields: fields && { getTextInputValue: (k) => fields[k] ?? '' },
    reply: async (p) => replies.push(p),
    followUp: async (p) => replies.push(p),
    deferReply: async () => {},
    editReply: async (p) => replies.push(p),
    showModal: async (m) => replies.push({ modal: m }),
    respond: async (choices) => replies.push({ choices }),
  };
  return i;
}

const text = (r) => (typeof r === 'string' ? r : r.content ?? '');
const ctxFor = (db) => ({ db, client: {} });

async function run(db, args) {
  const i = fake(db, args);
  await commands.get(args.command).execute(i, ctxFor(db));
  return i.replies;
}

test('every command fits Discord limits', () => {
  for (const c of commandData) {
    const size = JSON.stringify(c).length;
    assert.ok(size < 8000, `${c.name} JSON is ${size} bytes`);
    const visible = (o) => (o.name?.length ?? 0) + (o.description?.length ?? 0)
      + (o.choices ?? []).reduce((s, ch) => s + ch.name.length + String(ch.value).length, 0)
      + (o.options ?? []).reduce((s, x) => s + visible(x), 0);
    assert.ok(visible(c) <= 4000, `${c.name} has ${visible(c)} characters of names/descriptions/choices (limit 4000)`);
  }
});

test('player flow: create sheet, skill, weapon, trait, attack, damage', async () => {
  const db = openDb(':memory:');
  let r = await run(db, { command: 'sheet', sub: 'create', options: { name: 'Red', agility: 'd8', strength: 'd8', vigor: 'd8', skills: 'Fighting d10, Shooting d8, Notice d6' } });
  assert.match(text(r[0]), /Created \*\*Red\*\*/);
  const red = db.getCharacter('g1', 'u1');
  assert.equal(red.skills.Fighting, 'd10');
  assert.equal(red.skills.Stealth, 'd4');

  r = await run(db, { command: 'sheet', sub: 'weapon-add', options: { weapon: 'Long sword', damage: 'Str + d8', ap: 0 } });
  assert.match(text(r[0]), /Long sword/);
  r = await run(db, { command: 'sheet', sub: 'skill', options: { skill: 'language (elvish)', die: 'd6' } });
  assert.equal(db.getCharacter('g1', 'u1').skills['language (elvish)'], 'd6');

  r = await run(db, { command: 'trait', options: { trait: 'Fighting', modifier: 1 } });
  assert.match(text(r[0]), /Red\*\* · Fighting/);
  assert.match(text(r[0]), /Wild d6/);
  r = await run(db, { command: 'trait', options: { trait: 'Thievery' } });
  assert.match(text(r[0]), /unskilled/);

  for (let k = 0; k < 20; k++) {
    r = await run(db, { command: 'attack', options: { weapon: 'long sword' } });
    assert.match(text(r[0]), /Long sword \(Fighting\)/);
  }
  r = await run(db, { command: 'damage', options: { formula: 'Str+d6', raise: true } });
  assert.match(text(r[0]), /Damage: 1d8 \[.*\] \+ 1d6 \[.*\] \+ 1d6/);
  r = await run(db, { command: 'roll', options: { dice: 'd8+1', wild: true } });
  assert.match(text(r[0]), /Wild d6/);
  r = await run(db, { command: 'roll', options: { dice: '2d6+d4' } });
  assert.match(text(r[0]), /= \*\*\d+\*\*/);
});

test('status: damage, soak, recover, set', async () => {
  const db = openDb(':memory:');
  await run(db, { command: 'sheet', sub: 'create', options: { name: 'Red', vigor: 'd6', strength: 'd6' } });
  // Toughness 5. 13 damage = 2 raises = Shaken + 2 Wounds.
  let r = await run(db, { command: 'status', sub: 'damage', options: { amount: 13 } });
  assert.match(text(r[0]), /Shaken \+ 2 Wounds/);
  let red = db.getCharacter('g1', 'u1');
  assert.equal(red.wounds, 2);
  assert.equal(red.shaken, 1);

  r = await run(db, { command: 'status', sub: 'soak', options: { wounds: 2 } });
  red = db.getCharacter('g1', 'u1');
  assert.equal(red.bennies, 2, 'soaking spends a Benny');
  assert.match(text(r[0]), /Soak \(Vigor\)/);

  await run(db, { command: 'status', sub: 'set', options: { shaken: true, wounds: 1 } });
  r = await run(db, { command: 'status', sub: 'recover', options: { benny: true } });
  red = db.getCharacter('g1', 'u1');
  assert.equal(red.shaken, 0);
  assert.equal(red.bennies, 1);

  r = await run(db, { command: 'status', sub: 'damage', options: { amount: 2 } });
  assert.match(text(r[0]), /No effect/);
});

const ORC = `★ Orc Boss
Attributes: Agility d6, Smarts d6, Spirit d8, Strength d10, Vigor d10
Skills: Fighting d10, Intimidation d8, Notice d6, Shooting d6
Pace: 6; Parry: 7; Toughness: 10 (3)
Edges: Level Headed
Gear: Chain shirt (+3), great axe (Str+d10, AP 2), throwing axe (Range 3/6/12, Damage Str+d6)`;

test('GM flow: import NPC, attack a player and apply, party trait, hidden output', async () => {
  const db = openDb(':memory:');
  db.setSetting('g1', 'dm_screen_channel_id', 'screen');
  await run(db, { command: 'sheet', sub: 'create', options: { name: 'Red', vigor: 'd6', skills: 'Fighting d4' } });
  await run(db, { command: 'sheet', sub: 'create', user: 'u2', options: { name: 'Blue', spirit: 'd10' } });

  // Players can't use GM tools.
  let r = await run(db, { command: 'npc', sub: 'list' });
  assert.match(text(r[0]), /for the GM/);

  r = await run(db, { command: 'npc', sub: 'import', gm: true });
  assert.ok(r[0].modal, 'import opens a modal');
  const modal = fake(db, { command: 'npc', gm: true, channel: 'screen', fields: { name: '', statblock: ORC } });
  await modalHandlers.get('npc-import')(modal, ctxFor(db));
  assert.match(text(modal.replies[0]), /Imported \*\*Orc Boss\*\*.*Wild Card/);
  assert.equal(modal.replies[0].flags, undefined, 'visible in the DM screen channel');
  const orc = db.getNpc('g1', 'orc boss');
  assert.equal(orc.attacks.length, 2);
  assert.equal(orc.bennies, 2);

  // Autocomplete for attacks of the chosen NPC
  const ac = fake(db, { command: 'npc', gm: true, options: { _focus: 'attack', npc: String(orc.id), attack: 'axe' } });
  await autocomplete(ac, db);
  assert.equal(ac.replies[0].choices.length, 2);

  const red = db.getCharacter('g1', 'u1');
  let applied = false;
  for (let k = 0; k < 40 && !applied; k++) {
    r = await run(db, { command: 'npc', sub: 'attack', gm: true, channel: 'table', options: { npc: String(orc.id), attack: 'Great axe', target: String(red.id), apply: true, reveal: true } });
    assert.equal(r[0].flags !== undefined, true, 'hidden outside the DM screen');
    assert.match(text(r[0]), /Parry 4/);
    assert.ok(r.length === 2, 'reveal posts a public line');
    applied = /Applied/.test(text(r[0]));
  }
  assert.ok(applied, 'the orc eventually hits and applies damage');
  assert.equal(db.getCharacter('g1', 'u1').shaken, 1);

  r = await run(db, { command: 'dm', sub: 'trait', gm: true, channel: 'screen', options: { trait: 'Spirit', modifier: -2 } });
  assert.match(text(r[0]), /Red\*\*.*Spirit/s);
  assert.match(text(r[0]), /Blue\*\*.*Spirit/s);

  r = await run(db, { command: 'npc', sub: 'damage', gm: true, options: { npc: String(orc.id), amount: 11, ap: 2 } });
  assert.match(text(r[0]), /vs Toughness 8/);
  assert.equal(db.getNpc('g1', 'orc boss').wounds, 0, '11 vs 8 is Shaken, no raise');
  r = await run(db, { command: 'npc', sub: 'damage', gm: true, options: { npc: String(orc.id), amount: 9 } });
  assert.equal(db.getNpc('g1', 'orc boss').wounds, 0, 'below Toughness 10');
  r = await run(db, { command: 'npc', sub: 'damage', gm: true, options: { npc: String(orc.id), amount: 10 } });
  assert.equal(db.getNpc('g1', 'orc boss').wounds, 1, 'Shaken again = Wound');

  r = await run(db, { command: 'npc', sub: 'copy', gm: true, options: { npc: 'Orc Boss', new_name: 'Orc Boss 2' } });
  assert.equal(db.getNpc('g1', 'orc boss 2').wounds, 0);
});

test('initiative and bennies', async () => {
  const db = openDb(':memory:');
  await run(db, { command: 'sheet', sub: 'create', options: { name: 'Red', edges: 'Quick' } });
  await run(db, { command: 'sheet', sub: 'create', user: 'u2', options: { name: 'Blue' } });
  const m = fake(db, { command: 'npc', gm: true, fields: { statblock: ORC } });
  await modalHandlers.get('npc-import')(m, ctxFor(db));

  let r = await run(db, { command: 'init', sub: 'start' });
  assert.match(text(r[0]), /for the GM/);
  r = await run(db, { command: 'init', sub: 'start', gm: true });
  assert.match(text(r[0]), /Red.*Blue|Blue.*Red/);
  await run(db, { command: 'init', sub: 'add', gm: true, options: { npc: 'Orc Boss' } });
  await run(db, { command: 'init', sub: 'add', gm: true, options: { label: 'Goblin archers' } });
  for (let round = 1; round <= 30; round++) {
    r = await run(db, { command: 'init', sub: 'deal', gm: true });
    assert.match(text(r[0]), new RegExp(`Round ${round}`));
    const order = db.getEncounter('g1').order;
    assert.equal(order.length, 4);
    const quick = order.find((o) => o.name === 'Red');
    assert.ok(quick.card.joker || quick.card.value > 5);
  }
  r = await run(db, { command: 'init', sub: 'show' });
  assert.match(text(r[0]), /Round 30/);

  await run(db, { command: 'benny', sub: 'reset', gm: true });
  assert.equal(db.getCharacter('g1', 'u1').bennies, 3);
  assert.equal(db.getSettings('g1').gm_bennies, 2);
  await run(db, { command: 'benny', sub: 'spend' });
  assert.equal(db.getCharacter('g1', 'u1').bennies, 2);
  const blue = db.getCharacter('g1', 'u2');
  await run(db, { command: 'benny', sub: 'give', gm: true, options: { target: String(blue.id), amount: 2 } });
  assert.equal(db.getCharacter('g1', 'u2').bennies, 5);
  r = await run(db, { command: 'benny', sub: 'show' });
  assert.match(text(r[0]), /GM pool/);
  r = await run(db, { command: 'init', sub: 'end', gm: true });
  assert.equal(db.getEncounter('g1'), null);
});
