// Game actions shared by player and GM commands: trait rolls, attacks, damage, soak.
import { roll, traitRoll, DEFAULT_TN } from './dice.js';
import { getTrait, statusPenalty, resolveDamage, damageVsToughness, applyHit, describeHit, parryOf, toughnessOf } from './swade.js';
import { modifierNote } from './util.js';
import { conditionPenalty, conditionEffects } from './conditions.js';

/**
 * Trait roll for a character or NPC, with die bonus, unskilled, wound, fatigue and Distracted penalties applied.
 * extras: more labelled modifiers, e.g. [['target Vulnerable', 2]].
 */
export function rollTraitFor(entity, traitName, { modifier = 0, tn = DEFAULT_TN, wild = true, ignoreStatus = false, ignoreConditions = false, extras = [] } = {}) {
  const t = getTrait(entity, traitName);
  const status = ignoreStatus ? 0 : statusPenalty(entity);
  const distracted = ignoreConditions ? 0 : conditionPenalty(entity);
  const unskilled = t.unskilled ? -2 : 0;
  const extra = extras.reduce((s, [, v]) => s + v, 0);
  const total = t.die.bonus + unskilled + status + distracted + modifier + extra;
  const r = traitRoll(t.die.sides, { modifier: total, wild, tn });
  const note = modifierNote([
    ['die bonus', t.die.bonus],
    ['unskilled', unskilled],
    ['wounds/fatigue', status],
    ['Distracted', distracted],
    ...extras,
    ['situational', modifier],
  ]);
  return { label: t.label, r, note };
}

/** Roll damage: resolves "Str" from the attacker; a raise on the attack adds +d6. */
export function rollDamage(formula, strengthDie, { raise = false, bonus = 0 } = {}) {
  let expr = resolveDamage(formula, strengthDie);
  if (raise) expr += '+d6';
  if (bonus) expr += bonus > 0 ? `+${bonus}` : `${bonus}`;
  return { expr, ...roll(expr) };
}

/** Defensive numbers for a character or NPC. */
export function defenseOf(entity, isNpc) {
  return isNpc
    ? { parry: entity.parry, toughness: entity.toughness, armor: entity.armor, wild: Boolean(entity.wild_card) }
    : { parry: parryOf(entity), toughness: toughnessOf(entity), armor: entity.armor, wild: true };
}

/**
 * A full attack: skill roll vs TN (Parry for Fighting by default), then damage on a hit.
 * Returns everything a command needs to print and optionally apply.
 */
export function resolveAttack({ attacker, attackerWild, weapon, defender, defenderIsNpc, tn, modifier = 0, damageBonus = 0 }) {
  const def = defender ? defenseOf(defender, defenderIsNpc) : null;
  const skill = weapon.skill || 'Fighting';
  const target = tn ?? (def && /fighting/i.test(skill) ? def.parry : DEFAULT_TN);
  const extras = defender && conditionEffects(defender).vulnerable ? [['target Vulnerable', 2]] : [];
  const atk = rollTraitFor(attacker, skill, { modifier, tn: target, wild: attackerWild, extras });
  let dmg = null;
  let hit = null;
  if (atk.r.success) {
    dmg = rollDamage(weapon.damage, attacker.strength, { raise: atk.r.raises > 0, bonus: damageBonus });
    if (def) hit = damageVsToughness(dmg.total, def.toughness, def.armor, weapon.ap ?? 0);
  }
  return { atk, dmg, hit, def, target };
}

/** Apply a damage-vs-Toughness result to a character/NPC row; returns the DB fields to save and the new state. */
export function hitChanges(entity, hit, wildCard) {
  const next = applyHit({ shaken: Boolean(entity.shaken), wounds: entity.wounds, incapacitated: Boolean(entity.incapacitated) }, hit, wildCard);
  if (!next.changed) return { fields: {}, next, text: describeHit(hit, null, wildCard) };
  return {
    fields: { shaken: 1, wounds: next.wounds, incapacitated: next.incapacitated ? 1 : 0 },
    next,
    text: describeHit(hit, next, wildCard),
  };
}

/**
 * Soak roll: Vigor, ignoring the wounds being soaked. Each success and raise removes one of them.
 * Soaking every wound from the hit also removes the Shaken it caused.
 */
export function soak(char, incomingWounds) {
  const before = { ...char, wounds: Math.max(0, char.wounds - incomingWounds) };
  const res = rollTraitFor(before, 'Vigor');
  const successes = res.r.success ? 1 + res.r.raises : 0;
  const removed = Math.min(successes, incomingWounds, char.wounds + (char.incapacitated ? 1 : 0));
  const fields = { wounds: Math.max(0, char.wounds - removed) };
  if (removed > 0) fields.incapacitated = 0;
  if (removed >= incomingWounds) fields.shaken = 0;
  return { res, removed, fields };
}
