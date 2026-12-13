// Savage Worlds Adventure Edition rules helpers.
import { DiceError } from './dice.js';
import { conditionText } from './conditions.js';

export const ATTRIBUTES = ['agility', 'smarts', 'spirit', 'strength', 'vigor'];
export const ATTRIBUTE_NAMES = {
  agility: 'Agility', smarts: 'Smarts', spirit: 'Spirit', strength: 'Strength', vigor: 'Vigor',
};

// Core rulebook skills and their linked attribute. Characters may also have
// setting skills (e.g. "Language (Elvish)", "Weird Science") stored by name.
export const SKILLS = {
  Academics: 'smarts', Athletics: 'agility', Battle: 'smarts', Boating: 'agility',
  'Common Knowledge': 'smarts', Driving: 'agility', Electronics: 'smarts', Faith: 'spirit',
  Fighting: 'agility', Focus: 'spirit', Gambling: 'smarts', Hacking: 'smarts', Healing: 'smarts',
  Intimidation: 'spirit', Language: 'smarts', Notice: 'smarts', Occult: 'smarts',
  Performance: 'spirit', Persuasion: 'spirit', Piloting: 'agility', Psionics: 'smarts',
  Repair: 'smarts', Research: 'smarts', Riding: 'agility', Science: 'smarts', Shooting: 'agility',
  Spellcasting: 'smarts', Stealth: 'agility', Survival: 'smarts', Taunt: 'smarts',
  Thievery: 'agility', 'Weird Science': 'smarts',
};
export const CORE_SKILLS = ['Athletics', 'Common Knowledge', 'Notice', 'Persuasion', 'Stealth'];

export const DIE_CHOICES = ['d4', 'd6', 'd8', 'd10', 'd12'];

/** "d8" -> {sides:8,bonus:0}; "d12+2" -> {sides:12,bonus:2}. Returns null if not a valid trait die. */
export function parseDie(text) {
  const m = /^\s*d?\s*(4|6|8|10|12)\s*(?:([+-])\s*(\d+))?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  return { sides: Number(m[1]), bonus: m[2] ? (m[2] === '-' ? -1 : 1) * Number(m[3]) : 0 };
}

export function dieLabel(die) {
  if (!die) return '—';
  return `d${die.sides}${die.bonus ? (die.bonus > 0 ? `+${die.bonus}` : die.bonus) : ''}`;
}

/** Half a die type, for Parry and Toughness: d8 -> 4, d12+2 -> 7. */
export function halfDie(die) {
  return die.sides / 2 + Math.floor(die.bonus / 2);
}

export function rank(advances) {
  if (advances >= 16) return 'Legendary';
  if (advances >= 12) return 'Heroic';
  if (advances >= 8) return 'Veteran';
  if (advances >= 4) return 'Seasoned';
  return 'Novice';
}

/** Find a skill by name, case-insensitive, in a {name: "d8"} map. */
export function findSkillKey(skills, name) {
  const lower = name.trim().toLowerCase();
  return Object.keys(skills).find((k) => k.toLowerCase() === lower) ?? null;
}

export function canonicalSkillName(name) {
  const lower = name.trim().toLowerCase();
  return Object.keys(SKILLS).find((k) => k.toLowerCase() === lower) ?? name.trim();
}

/** "Fighting d8, Language (Elvish) d6, shooting d12+1" -> {valid: {Fighting:'d8', ...}, invalid: [...]} */
export function parseSkillText(text) {
  const valid = {};
  const invalid = [];
  for (const part of String(text ?? '').split(/,(?![^(]*\))/)) {
    if (!part.trim()) continue;
    const m = /^(.+?)\s+(d\d+(?:\s*[+-]\s*\d+)?)\.?$/i.exec(part.trim());
    const die = m && parseDie(m[2]);
    if (die) valid[canonicalSkillName(m[1])] = dieLabel(die);
    else invalid.push(part.trim());
  }
  return { valid, invalid };
}

/**
 * Look up a trait (attribute or skill) on a character or NPC.
 * Unknown skills are rolled unskilled: d4 with -2.
 */
export function getTrait(entity, name) {
  const lower = name.trim().toLowerCase();
  const attr = ATTRIBUTES.find((a) => a === lower || ATTRIBUTE_NAMES[a].toLowerCase() === lower);
  if (attr) return { label: ATTRIBUTE_NAMES[attr], die: parseDie(entity[attr]) ?? { sides: 4, bonus: 0 }, unskilled: false };
  const key = findSkillKey(entity.skills, name);
  if (key) return { label: key, die: parseDie(entity.skills[key]) ?? { sides: 4, bonus: 0 }, unskilled: false };
  return { label: `${canonicalSkillName(name)} (unskilled)`, die: { sides: 4, bonus: 0 }, unskilled: true };
}

/** Wound (max -3) plus Fatigue penalties. */
export function statusPenalty(entity) {
  return -Math.min(entity.wounds ?? 0, 3) - (entity.fatigue ?? 0);
}

/** Parry for a character: 2 + half Fighting (if any) + shield/weapon bonus. */
export function parryOf(char) {
  const key = findSkillKey(char.skills, 'Fighting');
  const fighting = key ? parseDie(char.skills[key]) : null;
  return 2 + (fighting ? halfDie(fighting) : 0) + (char.parry_bonus ?? 0);
}

/** Toughness for a character: 2 + half Vigor + Size + Armor. */
export function toughnessOf(char) {
  const vigor = parseDie(char.vigor) ?? { sides: 4, bonus: 0 };
  return 2 + halfDie(vigor) + (char.size ?? 0) + (char.armor ?? 0);
}

/**
 * Turn a damage formula into a dice expression: "Str+d6" with Strength d8 -> "d8+d6".
 * Also accepts plain dice ("2d6+1"). A d12+N Strength adds +N.
 */
export function resolveDamage(formula, strengthDie) {
  let expr = String(formula).replace(/\s+/g, '');
  if (/str/i.test(expr)) {
    const str = parseDie(strengthDie) ?? { sides: 4, bonus: 0 };
    const strExpr = `d${str.sides}${str.bonus ? (str.bonus > 0 ? `+${str.bonus}` : str.bonus) : ''}`;
    expr = expr.replace(/str(?:ength)?/gi, strExpr);
  }
  if (!/^[0-9d+\-]+$/i.test(expr)) throw new DiceError(`I can't read the damage \`${formula}\`. Try \`Str+d6\` or \`2d6+1\`.`);
  return expr;
}

/**
 * Compare damage to Toughness. AP reduces only the armor part.
 * Success = Shaken; each raise = 1 Wound.
 */
export function damageVsToughness(damage, toughness, armor = 0, ap = 0) {
  const effective = toughness - Math.min(ap, armor);
  if (damage < effective) return { effective, shaken: false, wounds: 0 };
  return { effective, shaken: true, wounds: Math.floor((damage - effective) / 4) };
}

/**
 * Apply a damage result to someone's state.
 * Already Shaken + another Shaken result = a Wound. Wild Cards can take 3 Wounds;
 * a 4th means Incapacitated. Any Wound takes an Extra out.
 */
export function applyHit(state, hit, wildCard = true) {
  if (!hit.shaken) return { ...state, gained: 0, changed: false };
  const gained = hit.wounds > 0 ? hit.wounds : state.shaken ? 1 : 0;
  const total = (state.wounds ?? 0) + gained;
  const incapacitated = wildCard ? total > 3 : gained > 0;
  return {
    shaken: true,
    wounds: Math.min(total, 3),
    incapacitated: Boolean(state.incapacitated) || incapacitated,
    gained,
    changed: true,
  };
}

export function describeHit(hit, applied, wildCard = true) {
  if (!hit.shaken) return 'No effect';
  if (applied?.incapacitated) return wildCard ? '☠️ **Incapacitated!**' : '☠️ **Out of the fight!**';
  const gained = applied ? applied.gained : hit.wounds;
  if (gained > 0) return `🩸 **Shaken + ${gained} Wound${gained > 1 ? 's' : ''}**`;
  return '😵 **Shaken**';
}

/** "Wounds 1 · Fatigue 0 · Shaken · Distracted". */
export function statusLine(e, { wildCard = true } = {}) {
  const parts = [];
  if (e.incapacitated) parts.push('☠️ Incapacitated');
  if (e.shaken) parts.push('😵 Shaken');
  if (wildCard) parts.push(`🩸 Wounds ${e.wounds}/3`);
  parts.push(`😮‍💨 Fatigue ${e.fatigue}/2`);
  const cond = conditionText(e);
  if (cond) parts.push(cond);
  return parts.join(' · ');
}
