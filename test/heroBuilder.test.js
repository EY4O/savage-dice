import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { buttonHandlers, modalHandlers } from '../src/commands/index.js';
import {
  attributePointsSpent, builderCard, ensureBuilderCard, skillCost, skillPointsSpent,
} from '../src/heroBuilder.js';

const client = { channels: { fetch: async () => null } }; // no sheet channels in these tests

/** A fake click (button or menu) or form submit; records what the bot did. */
function click(db, customId, { user = 'p1', values, fields } = {}) {
  const out = { kind: null, payload: null };
  const i = {
    customId, guildId: 'g1', user: { id: user }, member: { roles: [] }, memberPermissions: { has: () => false },
    values,
    fields: fields && { getTextInputValue: (k) => fields[k] ?? '' },
    isFromMessage: () => true,
    reply: async (p) => Object.assign(out, { kind: 'reply', payload: p }),
    update: async (p) => Object.assign(out, { kind: 'update', payload: p }),
    showModal: async (m) => Object.assign(out, { kind: 'modal', payload: m.toJSON() }),
  };
  const run = fields
    ? (modalHandlers.get(customId) ?? modalHandlers.get(`${customId.split(':')[0]}:`))
    : buttonHandlers.find(([p]) => customId.startsWith(p))[1];
  return run(i, { db, client }).then(() => out);
}

const ids = (payload) => payload.components.flatMap((r) => (r.toJSON ? r.toJSON() : r).components.map((c) => c.custom_id));

test('skill costs: core skills free at d4, 2 points a step past the attribute', () => {
  const char = { agility: 'd6', smarts: 'd4', spirit: 'd4', strength: 'd4', vigor: 'd4', skills: {} };
  assert.equal(skillCost(char, 'Notice', 'd4'), 0, 'core skill');
  assert.equal(skillCost(char, 'Fighting', 'd4'), 1);
  assert.equal(skillCost(char, 'Fighting', 'd6'), 2, 'up to Agility d6: 1 a step');
  assert.equal(skillCost(char, 'Fighting', 'd8'), 4, 'past Agility: 2 a step');
  assert.equal(skillCost(char, 'Notice', 'd6'), 2, 'Notice past Smarts d4');
  assert.equal(attributePointsSpent(char), 1);
  assert.equal(skillPointsSpent({ ...char, skills: { Athletics: 'd4', Fighting: 'd6' } }), 2);
});

test('make a hero with buttons: name, attributes, skills, gear, done', async () => {
  const db = openDb(':memory:');

  // No hero yet: the button opens the name form.
  let r = await click(db, 'hb:start');
  assert.equal(r.kind, 'modal');
  assert.equal(r.payload.custom_id, 'hbm:new');

  r = await click(db, 'hbm:new', { fields: { name: 'Brin', concept: 'Grizzled ranger' } });
  const char = db.getCharacter('g1', 'p1');
  assert.equal(char.name, 'Brin');
  assert.equal(char.concept, 'Grizzled ranger');
  assert.equal(char.money, 500);
  assert.ok(char.active);
  assert.match(r.payload.content, /step 1 of 3/);
  assert.match(r.payload.content, /5 of 5 raises/);

  // Attributes: spend all 5, then the menu is off.
  for (const a of ['agility', 'agility', 'vigor', 'smarts', 'spirit']) r = await click(db, `hb:ra:${char.id}`, { values: [a] });
  let c = db.getById(char.id);
  assert.deepEqual([c.agility, c.vigor, c.smarts, c.spirit, c.strength], ['d8', 'd6', 'd6', 'd6', 'd4']);
  assert.match(r.payload.content, /All 5 raises spent/);
  r = await click(db, `hb:ra:${char.id}`, { values: ['strength'] });
  assert.equal(db.getById(char.id).strength, 'd4', 'no sixth raise');

  // Start over, then raise again.
  await click(db, `hb:rs:a:${char.id}`);
  assert.equal(attributePointsSpent(db.getById(char.id)), 0);
  await click(db, `hb:ra:${char.id}`, { values: ['agility'] });

  // Skills.
  r = await click(db, `hb:go:skills:${char.id}`);
  assert.match(r.payload.content, /12 of 12 points/);
  assert.ok(ids(r.payload).includes(`hb:rk:${char.id}:0`));
  r = await click(db, `hb:rk:${char.id}:0`, { values: ['Fighting'] }); // new: 1
  r = await click(db, `hb:rk:${char.id}:0`, { values: ['Fighting'] }); // d6, Agility d6: 1
  r = await click(db, `hb:rk:${char.id}:0`, { values: ['Fighting'] }); // d8, past Agility: 2
  c = db.getById(char.id);
  assert.equal(c.skills.Fighting, 'd8');
  assert.equal(c.skills.Notice, 'd4', 'core skills kept');
  assert.match(r.payload.content, /8 of 12 points/);
  r = await click(db, `hb:rk:${char.id}:1`, { values: ['Not a skill'] });
  assert.equal(skillPointsSpent(db.getById(char.id)), 4, 'unknown skill ignored');

  // Gear: a weapon, armor, other things.
  r = await click(db, `hb:go:gear:${char.id}`);
  assert.match(r.payload.content, /step 3 of 3/);
  r = await click(db, `hb:wa:${char.id}`, { values: ['Long sword'] });
  r = await click(db, `hb:wa:${char.id}`, { values: ['Bow'] });
  c = db.getById(char.id);
  assert.deepEqual(c.weapons.map((w) => w.name), ['Long sword', 'Bow']);
  assert.equal(c.weapons[1].range, '12/24/48');
  assert.equal(c.weapons[0].hint, undefined, 'menu hints are not saved');
  await click(db, `hb:wr:${char.id}`, { values: ['1'] });
  assert.deepEqual(db.getById(char.id).weapons.map((w) => w.name), ['Long sword']);
  await click(db, `hb:ar:${char.id}`, { values: ['2'] });
  assert.equal(db.getById(char.id).armor, 2);
  r = await click(db, `hb:og:${char.id}`);
  assert.equal(r.kind, 'modal');
  r = await click(db, `hbm:gear:${char.id}`, { fields: { items: 'Rope, Torch x5' } });
  assert.deepEqual(db.getById(char.id).items, [{ name: 'Rope', qty: 1 }, { name: 'Torch', qty: 5 }]);
  assert.match(r.payload.content, /Torch ×5/);

  // Done: the sheet, with roll menus.
  r = await click(db, `hb:go:done:${char.id}`);
  assert.match(r.payload.content, /ready to play/);
  assert.equal(r.payload.embeds.length, 1);
  assert.ok(ids(r.payload).some((id) => id.startsWith('roll:')));

  // Pressing the button again offers to keep going or start a new one.
  r = await click(db, 'hb:start');
  assert.equal(r.kind, 'reply');
  assert.match(r.payload.content, /already have \*\*Brin\*\*/);
  assert.deepEqual(ids(r.payload), [`hb:go:attr:${char.id}`, 'hb:new']);

  // Someone else can't change Brin.
  r = await click(db, `hb:ra:${char.id}`, { user: 'p2', values: ['strength'] });
  assert.match(r.payload.content, /someone else's hero/);

  // Show my hero.
  r = await click(db, 'hb:mine');
  assert.match(r.payload.content, /Brin/);
  r = await click(db, 'hb:mine', { user: 'p3' });
  assert.match(r.payload.content, /don't have a hero yet/);
});

test('a same-name hero is refused; a second hero becomes the active one', async () => {
  const db = openDb(':memory:');
  await click(db, 'hbm:new', { fields: { name: 'Brin' } });
  let r = await click(db, 'hbm:new', { fields: { name: 'brin' } });
  assert.match(r.payload.content, /already have a hero called/);
  await click(db, 'hbm:new', { fields: { name: 'Vera' } });
  assert.equal(db.getCharacter('g1', 'p1').name, 'Vera');
});

test('the Make my hero card goes in #how-to-play once, and is edited after', async () => {
  const db = openDb(':memory:');
  const sent = [];
  const msgs = new Map();
  const howto = {
    send: async (p) => { const m = { id: `m${sent.length}`, ...p, edit: async (q) => Object.assign(m, q) }; sent.push(m); msgs.set(m.id, m); return m; },
    messages: { fetch: async (id) => { if (!msgs.has(id)) throw new Error('Unknown Message'); return msgs.get(id); } },
  };
  const c = { channels: { fetch: async (id) => (id === 'howto' ? howto : null) } };
  assert.equal(await ensureBuilderCard(c, db, 'g1'), null, 'no #how-to-play: nothing');
  db.setSetting('g1', 'howto_channel_id', 'howto');
  await ensureBuilderCard(c, db, 'g1');
  await ensureBuilderCard(c, db, 'g1');
  assert.equal(sent.length, 1);
  assert.deepEqual(ids(builderCard()), ['hb:start', 'hb:mine']);
  msgs.clear(); // someone deleted it
  await ensureBuilderCard(c, db, 'g1');
  assert.equal(sent.length, 2);
});
