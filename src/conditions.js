// SWADE conditions beyond Shaken/Wounds/Fatigue, and when they wear off.
//
// A condition on a character or NPC is stored as {key, round, tick}:
//   round: the encounter round it was applied in (null if no fight was running)
//   tick:  the encounter's turn counter when it was applied (null if no fight was running)
// Distracted and Vulnerable last "until the end of the victim's next turn". With /gm init next the
// bot knows when each turn starts, so it removes them exactly then. With only /gm init deal, it
// removes them at the end of the round after the one they were applied in (never too early).
// Without a fight running, nothing wears off by itself: remove it with /condition remove.

export const CONDITIONS = {
  distracted: { label: 'Distracted', emoji: '😖', timed: true, text: '−2 to all Trait rolls until the end of their next turn.' },
  vulnerable: { label: 'Vulnerable', emoji: '🎯', timed: true, text: 'Attacks and Tests against them get +2 until the end of their next turn.' },
  stunned: { label: 'Stunned', emoji: '💫', timed: false, text: "Knocked down, can't move or act, and counts as Distracted and Vulnerable. At the start of their turn they roll Vigor to recover (`/condition recover`)." },
  entangled: { label: 'Entangled', emoji: '🕸️', timed: false, text: "Can't move, and counts as Distracted. Break free with an Athletics or Strength roll (`/condition break-free`)." },
  bound: { label: 'Bound', emoji: '⛓️', timed: false, text: "Can't move or do anything except try to break free, and counts as Distracted and Vulnerable (`/condition break-free`)." },
  prone: { label: 'Prone', emoji: '🛌', timed: false, text: 'Lying down: harder to hit from far away, easier to hit up close, and worse at fighting. Standing up costs 2 Pace.' },
};
export const CONDITION_KEYS = Object.keys(CONDITIONS);

const list = (entity) => (Array.isArray(entity?.conditions) ? entity.conditions : []);
export const has = (entity, key) => list(entity).some((c) => c.key === key);

/** What the conditions add up to: Stunned, Entangled and Bound count as Distracted; Stunned and Bound as Vulnerable. */
export function conditionEffects(entity) {
  const keys = new Set(list(entity).map((c) => c.key));
  return {
    distracted: ['distracted', 'stunned', 'entangled', 'bound'].some((k) => keys.has(k)),
    vulnerable: ['vulnerable', 'stunned', 'bound'].some((k) => keys.has(k)),
  };
}

/** Penalty from conditions on the entity's own Trait rolls. */
export function conditionPenalty(entity) {
  return conditionEffects(entity).distracted ? -2 : 0;
}

/** A stamp saying when a condition was applied, from the running encounter (if any). */
export function stampFrom(encounter) {
  if (!encounter || !encounter.round) return { round: null, tick: null };
  return { round: encounter.round, tick: encounter.tick ?? 0 };
}

/** Add (or refresh) a condition. Returns the new list. */
export function addCondition(entity, key, stamp) {
  return [...list(entity).filter((c) => c.key !== key), { key, ...stamp }];
}

export function removeCondition(entity, key) {
  return list(entity).filter((c) => c.key !== key);
}

/**
 * The victim's turn just ended. turnStart: the tick when that turn began (null if unknown).
 * roundEnded: the round that is ending (only used when turnStart is unknown).
 * Returns {kept, expired}.
 */
export function expireAtTurnEnd(entity, { turnStart = null, roundEnded = null } = {}) {
  const kept = [];
  const expired = [];
  for (const c of list(entity)) {
    const timed = CONDITIONS[c.key]?.timed && c.round != null;
    const over = timed && (turnStart != null ? c.tick < turnStart : roundEnded != null && c.round < roundEnded);
    (over ? expired : kept).push(c);
  }
  return { kept, expired };
}

/** "😖 Distracted · 🕸️ Entangled" (empty string if none). */
export function conditionText(entity) {
  return list(entity).map((c) => `${CONDITIONS[c.key]?.emoji ?? ''} ${CONDITIONS[c.key]?.label ?? c.key}`).join(' · ');
}

/** Reminders for the start of someone's turn. */
export function turnReminders(entity) {
  const out = [];
  if (entity.shaken) out.push('😵 Shaken: roll Spirit to recover (`/status recover`), or spend a Benny.');
  if (has(entity, 'stunned')) out.push('💫 Stunned: roll Vigor to recover (`/condition recover`).');
  if (has(entity, 'bound') || has(entity, 'entangled')) out.push('🕸️ Held: try to break free (`/condition break-free`).');
  return out;
}
