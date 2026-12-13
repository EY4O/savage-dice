import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDie, dieLabel, halfDie, rank, getTrait, statusPenalty, parryOf, toughnessOf,
  resolveDamage, damageVsToughness, applyHit,
} from '../src/swade.js';
import { newDeckState, dealRound, cardInfo, initiativeTraits } from '../src/deck.js';
import { parseStatBlock } from '../src/statblock.js';

test('die parsing and half die', () => {
  assert.deepEqual(parseDie('d8'), { sides: 8, bonus: 0 });
  assert.deepEqual(parseDie('D12 + 2'), { sides: 12, bonus: 2 });
  assert.equal(parseDie('d7'), null);
  assert.equal(dieLabel(parseDie('d12+1')), 'd12+1');
  assert.equal(halfDie(parseDie('d12+2')), 7);
});

test('rank from advances', () => {
  assert.equal(rank(0), 'Novice');
  assert.equal(rank(4), 'Seasoned');
  assert.equal(rank(15), 'Heroic');
  assert.equal(rank(16), 'Legendary');
});

const hero = {
  agility: 'd8', smarts: 'd6', spirit: 'd6', strength: 'd8', vigor: 'd8',
  skills: { Fighting: 'd10', Notice: 'd6' }, wounds: 2, fatigue: 1, armor: 2, size: 0, parry_bonus: 1,
};

test('traits, unskilled and penalties', () => {
  assert.deepEqual(getTrait(hero, 'fighting').die, { sides: 10, bonus: 0 });
  assert.equal(getTrait(hero, 'Vigor').label, 'Vigor');
  const unskilled = getTrait(hero, 'stealth');
  assert.equal(unskilled.unskilled, true);
  assert.equal(unskilled.label, 'Stealth (unskilled)');
  assert.equal(statusPenalty(hero), -3);
  assert.equal(statusPenalty({ wounds: 3, fatigue: 2 }), -5);
});

test('derived Parry and Toughness', () => {
  assert.equal(parryOf(hero), 8); // 2 + 5 + 1 shield
  assert.equal(toughnessOf(hero), 8); // 2 + 4 + 2 armor
  assert.equal(parryOf({ skills: {} }), 2);
});

test('damage formulas', () => {
  assert.equal(resolveDamage('Str+d6', 'd8'), 'd8+d6');
  assert.equal(resolveDamage('str + d8 + 1', 'd12+1'), 'd12+1+d8+1');
  assert.equal(resolveDamage('2d6', 'd4'), '2d6');
  assert.throws(() => resolveDamage('Str*2', 'd6'));
});

test('damage vs toughness with AP', () => {
  assert.deepEqual(damageVsToughness(5, 6), { effective: 6, shaken: false, wounds: 0 });
  assert.deepEqual(damageVsToughness(6, 6), { effective: 6, shaken: true, wounds: 0 });
  assert.deepEqual(damageVsToughness(14, 6), { effective: 6, shaken: true, wounds: 2 });
  assert.equal(damageVsToughness(9, 11, 3, 2).effective, 9); // AP 2 strips 2 of 3 armor
  assert.equal(damageVsToughness(9, 11, 1, 4).effective, 10); // AP can't remove more than the armor
});

test('applying hits: shaken twice wounds, wild cards vs extras', () => {
  const fresh = { shaken: false, wounds: 0, incapacitated: false };
  const s1 = applyHit(fresh, { shaken: true, wounds: 0 });
  assert.equal(s1.shaken, true);
  assert.equal(s1.wounds, 0);
  const s2 = applyHit(s1, { shaken: true, wounds: 0 });
  assert.equal(s2.wounds, 1, 'shaken again becomes a wound');
  const big = applyHit({ shaken: false, wounds: 2 }, { shaken: true, wounds: 2 });
  assert.equal(big.wounds, 3);
  assert.equal(big.incapacitated, true);
  const extra = applyHit(fresh, { shaken: true, wounds: 1 }, false);
  assert.equal(extra.incapacitated, true);
  assert.equal(applyHit(fresh, { shaken: false, wounds: 0 }).changed, false);
});

test('action deck: order, jokers, reshuffle', () => {
  assert.ok(cardInfo(51).score > cardInfo(50).score); // A♠ > K♠
  assert.ok(cardInfo(12 + 39).score > cardInfo(12 + 26).score); // A♠ > A♥
  assert.ok(cardInfo(52).score > cardInfo(51).score);

  const state = newDeckState();
  state.combatants = [{ key: 'a', name: 'A' }, { key: 'b', name: 'B' }, { key: 'c', name: 'C' }];
  for (let r = 0; r < 40; r++) {
    const order = dealRound(state);
    assert.equal(order.length, 3);
    for (let i = 1; i < order.length; i++) assert.ok(order[i - 1].card.score > order[i].card.score);
    const ids = new Set([...state.deck, ...state.discard, ...order.map((o) => o.card.id)]);
    assert.equal(ids.size, 54, 'no card lost or duplicated');
  }
});

test('initiative edges', () => {
  assert.deepEqual(initiativeTraits('Quick Draw, Level Headed'), {
    improvedLevelHeaded: false, levelHeaded: true, quick: false, hesitant: false,
  });
  const state = newDeckState();
  state.combatants = [{ key: 'q', name: 'Q', traits: initiativeTraits('Quick') }];
  for (let r = 0; r < 60; r++) {
    const [o] = dealRound(state);
    assert.ok(o.card.joker || o.card.value > 5, 'Quick never keeps a 5 or lower');
  }
});

const ORC = `★ Orc Chieftain
Attributes: Agility d6, Smarts d6, Spirit d8, Strength d12+1, Vigor d10
Skills: Athletics d8, Fighting d10, Intimidation d10, Language (Goblin) d6, notice d6, Shooting d6
Pace: 6; Parry: 8; Toughness: 11 (3)
Edges: Brawny, Command, Level Headed
Gear: Plate chest (+3), battle axe (Str+d8, AP 1), short bow (Range 12/24/48, Damage 2d6)
Special Abilities:
• Infravision: Halves penalties for dark lighting.
• Tusks: Str+d4.`;

test('stat block: wild card orc', () => {
  const { npc, found } = parseStatBlock(ORC);
  assert.equal(npc.name, 'Orc Chieftain');
  assert.equal(npc.wild_card, 1);
  assert.equal(npc.strength, 'd12+1');
  assert.equal(npc.skills.Notice, 'd6', 'skill names are normalised');
  assert.equal(npc.skills['Language (Goblin)'], 'd6');
  assert.deepEqual([npc.pace, npc.parry, npc.toughness, npc.armor], [6, 8, 11, 3]);
  assert.match(npc.edges, /Level Headed/);
  assert.deepEqual(npc.attacks, [
    { name: 'Battle axe', skill: 'Fighting', damage: 'Str+d8', ap: 1 },
    { name: 'Short bow', skill: 'Shooting', damage: '2d6', ap: 0, range: '12/24/48' },
    { name: 'Tusks', skill: 'Fighting', damage: 'Str+d4', ap: 0 },
  ]);
  assert.ok(found.includes('attributes'));
});

test('stat block: extra with missing parts gets defaults', () => {
  const { npc } = parseStatBlock('Zombie\nAttributes: Agility d6, Smarts d4, Spirit d4, Strength d6, Vigor d6\nSkills: Fighting d6', 'Shambler');
  assert.equal(npc.name, 'Shambler');
  assert.equal(npc.wild_card, 0);
  assert.equal(npc.parry, 5);
  assert.equal(npc.toughness, 5);
});
