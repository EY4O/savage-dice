import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';

test('characters: defaults, active, update, delete', () => {
  const db = openDb(':memory:');
  const a = db.createCharacter('g1', 'u1', { name: 'Red', agility: 'd8' });
  assert.equal(a.active, 1, 'first character is active');
  assert.equal(a.bennies, 3);
  assert.equal(a.skills.Notice, 'd4', 'core skills start at d4');
  assert.deepEqual(a.weapons, []);

  const b = db.createCharacter('g1', 'u1', { name: 'Blue' });
  assert.equal(db.getCharacter('g1', 'u1').name, 'Red');
  assert.equal(db.getCharacter('g1', 'u1', 'blue').name, 'Blue');
  db.setActive(b);
  assert.equal(db.getCharacter('g1', 'u1').name, 'Blue');

  const u = db.updateCharacter(b.id, { wounds: 2, skills: { Fighting: 'd8' }, weapons: [{ name: 'Sword', damage: 'Str+d8' }] });
  assert.equal(u.wounds, 2);
  assert.equal(u.skills.Fighting, 'd8');
  assert.equal(u.weapons[0].name, 'Sword');

  assert.throws(() => db.createCharacter('g1', 'u1', { name: 'RED' }), /UNIQUE/);
  assert.throws(() => db.updateCharacter(b.id, { 'x"; DROP TABLE characters; --': 1 }), /Bad column/);

  db.deleteCharacter(db.getById(b.id));
  assert.equal(db.getCharacter('g1', 'u1').name, 'Red', 'active passes to the remaining character');
});

test('party is every player\'s active character', () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'u1', { name: 'A' });
  db.createCharacter('g1', 'u1', { name: 'B' });
  db.createCharacter('g1', 'u2', { name: 'C' });
  db.createCharacter('g2', 'u3', { name: 'D' });
  assert.deepEqual(db.party('g1').map((c) => c.name), ['A', 'C']);
});

test('npcs and settings and encounters', () => {
  const db = openDb(':memory:');
  const n = db.createNpc('g1', { name: 'Orc', wild_card: 0, skills: { Fighting: 'd8' }, attacks: [{ name: 'Axe', damage: 'Str+d8' }] });
  assert.equal(db.getNpc('g1', 'orc').id, n.id);
  assert.equal(db.updateNpc(n.id, { shaken: 1 }).shaken, 1);
  db.deleteNpc(n.id);
  assert.equal(db.listNpcs('g1').length, 0);

  assert.equal(db.getSettings('g1').gm_bennies, 0);
  db.setSetting('g1', 'gm_bennies', 4);
  db.setSetting('g1', 'dm_screen_channel_id', 'c1');
  assert.equal(db.getSettings('g1').gm_bennies, 4);
  assert.equal(db.getSettings('g1').dm_screen_channel_id, 'c1');
  assert.throws(() => db.setSetting('g1', 'nope', 1));

  assert.equal(db.getEncounter('g1'), null);
  db.saveEncounter('g1', { round: 2 });
  assert.equal(db.getEncounter('g1').round, 2);
  db.endEncounter('g1');
  assert.equal(db.getEncounter('g1'), null);
});
