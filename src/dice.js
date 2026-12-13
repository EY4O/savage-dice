// Dice for Savage Worlds Adventure Edition.
//
// roll(expr):  generic expressions such as "2d6+1", "d8+d6", "3d6-2". By default
//              every die "aces" (explodes): roll its max and you roll again and add.
// traitRoll(): a Trait roll: one trait die plus, for Wild Cards, a d6 Wild Die.
//              Take the higher, add modifiers, compare to the Target Number (4).
//              Each full 4 over the TN is a raise. Two natural 1s = Critical Failure.

export const LIMITS = { maxDice: 50, maxSides: 100, maxTerms: 20, maxAces: 50 };
export const DEFAULT_TN = 4;

export class DiceError extends Error {}

function defaultRng(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

/** Roll one die; if `ace` it keeps rolling and adding while it shows its max. */
export function rollDie(sides, { ace = true, rng = defaultRng } = {}) {
  const faces = [rng(sides)];
  while (ace && faces[faces.length - 1] === sides && faces.length <= LIMITS.maxAces) faces.push(rng(sides));
  return { faces, total: faces.reduce((a, b) => a + b, 0), natural: faces[0] };
}

/** "6+6+2" for an aced die, "4" for a plain one. */
export function showDie(d) {
  return d.faces.length > 1 ? `${d.faces.join('+')}💥` : String(d.total);
}

function tokenize(expr) {
  const clean = String(expr).toLowerCase().replace(/\s+/g, '');
  if (!clean) throw new DiceError('Empty dice expression.');
  if (!/^[0-9d+\-]+$/.test(clean)) {
    throw new DiceError(`Unexpected characters in \`${expr}\`. Try something like \`2d6+1\`.`);
  }
  const parts = clean.match(/[+-]?[^+-]+/g) ?? [];
  if (parts.join('') !== clean || /[+-]$/.test(clean)) {
    throw new DiceError(`Couldn't read \`${expr}\`. Try something like \`2d6+1\`.`);
  }
  if (parts.length > LIMITS.maxTerms) throw new DiceError(`Too many terms (max ${LIMITS.maxTerms}).`);
  return parts.map((p) => ({ sign: p.startsWith('-') ? -1 : 1, text: p.replace(/^[+-]/, '') }));
}

function parseTerm(text) {
  if (/^\d+$/.test(text)) return { type: 'flat', value: Number(text) };
  const m = /^(\d*)d(\d+)$/.exec(text);
  if (!m) throw new DiceError(`\`${text}\` isn't a dice term I understand.`);
  const count = m[1] === '' ? 1 : Number(m[1]);
  const sides = Number(m[2]);
  if (count < 1 || count > LIMITS.maxDice) throw new DiceError(`Dice count must be 1–${LIMITS.maxDice}.`);
  if (sides < 2 || sides > LIMITS.maxSides) throw new DiceError(`Dice sides must be 2–${LIMITS.maxSides}.`);
  return { type: 'dice', count, sides };
}

/**
 * Roll a generic expression. Damage rolls in SWADE use this (all dice ace).
 * @param {string} expr
 * @param {{ace?: boolean, rng?: (sides:number)=>number}} [opts]
 */
export function roll(expr, opts = {}) {
  const ace = opts.ace ?? true;
  const rng = opts.rng ?? defaultRng;
  let total = 0;
  let dice = 0;
  const pieces = [];
  for (const t of tokenize(expr).map((t) => ({ ...t, ...parseTerm(t.text) }))) {
    const sign = pieces.length === 0 ? (t.sign < 0 ? '-' : '') : t.sign < 0 ? ' - ' : ' + ';
    if (t.type === 'flat') {
      total += t.sign * t.value;
      pieces.push(`${sign}${t.value}`);
      continue;
    }
    dice += t.count;
    if (dice > LIMITS.maxDice) throw new DiceError(`Too many dice in one roll (max ${LIMITS.maxDice}).`);
    const rolled = Array.from({ length: t.count }, () => rollDie(t.sides, { ace, rng }));
    total += t.sign * rolled.reduce((s, d) => s + d.total, 0);
    pieces.push(`${sign}${t.count}d${t.sides} [${rolled.map(showDie).join(', ')}]`);
  }
  return { total, breakdown: pieces.join('') };
}

/** Successes and raises against a target number. */
export function grade(total, tn = DEFAULT_TN) {
  if (total < tn) return { success: false, raises: 0 };
  return { success: true, raises: Math.floor((total - tn) / 4) };
}

/**
 * A SWADE Trait roll.
 * @param {number} sides     trait die (4..12); unskilled rolls use 4 with a -2 modifier
 * @param {object} [opts]
 * @param {number} [opts.modifier]  total of all modifiers (d12+N bonus, wounds, situational)
 * @param {boolean} [opts.wild]     Wild Card: also roll a d6 Wild Die and take the higher
 * @param {number} [opts.tn]        target number, default 4
 */
export function traitRoll(sides, { modifier = 0, wild = true, tn = DEFAULT_TN, rng = defaultRng } = {}) {
  const trait = rollDie(sides, { rng });
  const wildDie = wild ? rollDie(6, { rng }) : null;
  const useWild = wildDie && wildDie.total > trait.total;
  const best = useWild ? wildDie : trait;
  const total = best.total + modifier;
  const critFail = Boolean(wildDie) && trait.natural === 1 && wildDie.natural === 1;
  const g = critFail ? { success: false, raises: 0 } : grade(total, tn);

  const mark = (d, chosen) => (chosen ? `**${showDie(d)}**` : `~~${showDie(d)}~~`);
  let breakdown = `d${sides} [${wildDie ? mark(trait, !useWild) : showDie(trait)}]`;
  if (wildDie) breakdown += ` · Wild d6 [${mark(wildDie, useWild)}]`;
  if (modifier) breakdown += ` ${modifier > 0 ? '+' : '-'} ${Math.abs(modifier)}`;

  return { total, tn, critFail, ...g, breakdown, trait, wildDie };
}

/** "Failure", "Success", "Success with 2 raises", "CRITICAL FAILURE". */
export function outcomeText(r) {
  if (r.critFail) return '💀 **CRITICAL FAILURE** (snake eyes)';
  if (!r.success) return '❌ Failure';
  if (r.raises === 0) return '✅ Success';
  return `🌟 Success with **${r.raises} raise${r.raises > 1 ? 's' : ''}**`;
}

export function fmtMod(n) {
  return n >= 0 ? `+${n}` : `${n}`;
}
