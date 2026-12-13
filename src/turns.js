// Turn bookkeeping for an encounter: which combatant is acting, and wearing off
// Distracted/Vulnerable when a turn ends. Used by /gm init next and /gm init deal.
import { expireAtTurnEnd, CONDITIONS, turnReminders } from './conditions.js';
import { esc } from './util.js';
import { syncCharacter } from './sheetsChannel.js';

/** The character or NPC behind a combatant key ("pc:12", "npc:3"); free-text groups have none. */
export function entityFor(db, key) {
  if (key.startsWith('pc:')) {
    const e = db.getById(Number(key.slice(3)));
    return e && { e, isNpc: false };
  }
  if (key.startsWith('npc:')) {
    const e = db.getNpcById(Number(key.slice(4)));
    return e && { e, isNpc: true };
  }
  return null;
}

export function ensureTurnState(state) {
  state.tick ??= 0;
  state.turn ??= -1;
  state.turnStarts ??= {};
  return state;
}

/** End one combatant's turn: remove conditions that were due to wear off. Returns a line or ''. */
export async function endTurn(ctx, state, key, { roundEnded = null } = {}) {
  const { db, client } = ctx;
  const found = entityFor(db, key);
  if (!found) return '';
  const turnStart = state.turnStarts?.[key] ?? null;
  const { kept, expired } = expireAtTurnEnd(found.e, { turnStart, roundEnded: turnStart == null ? roundEnded : null });
  if (!expired.length) return '';
  if (found.isNpc) db.updateNpc(found.e.id, { conditions: kept });
  else await syncCharacter(client, db, db.updateCharacter(found.e.id, { conditions: kept }));
  return `-# ${esc(found.e.name)} is no longer ${expired.map((c) => CONDITIONS[c.key].label).join(' or ')}.`;
}

/** End of a round (before dealing the next): everyone's turn is over. */
export async function endRound(ctx, state) {
  ensureTurnState(state);
  const lines = [];
  for (const c of state.combatants) {
    const line = await endTurn(ctx, state, c.key, { roundEnded: state.round });
    if (line) lines.push(line);
  }
  state.turn = -1;
  state.turnStarts = {};
  return lines;
}

/**
 * Note that a hero did something on their own turn (attacked, rolled, recovered), so
 * Next turn doesn't need to ask "are you sure?". Does nothing if it isn't their turn.
 */
export function markActed(db, guildId, key) {
  const state = db.getEncounter(guildId);
  if (!state || state.turn == null || state.turn < 0) return;
  const now = state.order?.[state.turn];
  if (!now || now.key !== key) return;
  state.acted = { ...(state.acted ?? {}), [key]: state.tick };
  db.saveEncounter(guildId, state);
}

/** Has the combatant whose turn it is done anything yet? (NPCs and groups: always yes, the GM runs them.) */
export function hasActed(state, key) {
  return !key?.startsWith('pc:') || state.acted?.[key] === state.tick;
}

/** Move to the next combatant. Returns the text to post. */
export async function nextTurn(ctx, state) {
  ensureTurnState(state);
  const out = [];
  if (state.turn >= 0 && state.order[state.turn]) {
    const line = await endTurn(ctx, state, state.order[state.turn].key);
    if (line) out.push(line);
  }
  state.turn += 1;
  if (state.turn >= state.order.length) {
    state.turn = state.order.length;
    out.unshift('🔚 **End of the round.** GM: deal the next one with the button below (or `/gm init deal`).');
    return out.join('\n');
  }
  state.tick += 1;
  const now = state.order[state.turn];
  state.turnStarts[now.key] = state.tick;
  const found = entityFor(ctx.db, now.key);
  const head = `▶️ **${esc(now.name)}**'s turn (\`${now.card.label}\`)`;
  const reminders = found ? turnReminders(found.e) : [];
  const upNext = state.order[state.turn + 1];
  return [head, ...reminders.map((r) => `   ${r}`), ...out, upNext ? `-# Next up: ${esc(upNext.name)}` : '-# Last one this round.'].join('\n');
}
