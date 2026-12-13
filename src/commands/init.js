import { SlashCommandBuilder } from 'discord.js';
import { newDeckState, dealRound, initiativeTraits } from '../deck.js';
import { ephemeral, esc, findNpc, requireGm } from '../util.js';
import { syncCharacter } from '../sheetsChannel.js';
import { endRound, ensureTurnState, nextTurn } from '../turns.js';
import { CONDITIONS } from '../conditions.js';
import { advanceTaskRound } from '../dramatic.js';
import { nudgeTutorial, roundOver, setupComponents, turnComponents } from '../combatButtons.js';

export const data = new SlashCommandBuilder()
  .setName('init')
  .setDescription('Action Deck initiative: deal cards each round')
  .addSubcommand((s) => s.setName('start').setDescription('GM: start an encounter with a fresh deck')
    .addBooleanOption((o) => o.setName('party').setDescription("Add every player's active character (default True)")))
  .addSubcommand((s) => s.setName('add').setDescription('GM: add an NPC, a group of Extras, or anyone else')
    .addStringOption((o) => o.setName('npc').setDescription('An NPC from /npc').setAutocomplete(true))
    .addStringOption((o) => o.setName('label').setDescription('Or a free name, e.g. "Goblin archers" (a group shares one card)').setMaxLength(50))
    .addStringOption((o) => o.setName('edges').setDescription('Initiative Edges, e.g. Level Headed, Quick (NPCs use their stat block)').setMaxLength(100)))
  .addSubcommand((s) => s.setName('remove').setDescription('GM: remove a combatant')
    .addStringOption((o) => o.setName('combatant').setDescription('Who').setRequired(true).setAutocomplete(true)))
  .addSubcommand((s) => s.setName('deal').setDescription('GM: deal the next round'))
  .addSubcommand((s) => s.setName('next').setDescription("GM: next person's turn (reminds them of Shaken/Stunned, wears off conditions)"))
  .addSubcommand((s) => s.setName('show').setDescription('Show this round\'s order'))
  .addSubcommand((s) => s.setName('end').setDescription('GM: end the encounter'));

export function orderText(state) {
  if (!state.order.length) return `**Encounter**: ${state.combatants.length} combatant(s). Deal with \`/gm init deal\`.`;
  const lines = state.order.map((o, i) => {
    const joker = o.card.joker ? ' ← **Joker!** Act any time, +2 to Trait and damage rolls' : '';
    const notes = o.notes.length ? `\n   -# ${o.notes.join('; ')}` : '';
    const now = state.turn === i ? ' ◀️ **now**' : '';
    return `${i + 1}. \`${o.card.label.padEnd(4)}\` **${esc(o.name)}**${now}${joker}${notes}`;
  });
  const footer = state.reshuffle ? '\n🔀 A Joker was dealt: the deck is reshuffled before next round.' : '';
  return `🃏 **Round ${state.round}**\n${lines.join('\n')}${footer}`;
}

/** Fresh initiative traits for a combatant from its sheet (edges may have changed since it was added). */
function refreshTraits(db, c) {
  if (c.key.startsWith('pc:')) {
    const ch = db.getById(Number(c.key.slice(3)));
    return ch ? { ...c, name: ch.name, traits: initiativeTraits(`${ch.edges}, ${ch.hindrances}`) } : null;
  }
  if (c.key.startsWith('npc:')) {
    const n = db.getNpcById(Number(c.key.slice(4)));
    return n ? { ...c, name: n.name, traits: initiativeTraits(`${n.edges}, ${n.hindrances}`) } : null;
  }
  return c;
}

export async function execute(interaction, ctx) {
  const { db, client } = ctx;
  const sub = interaction.options.getSubcommand();
  const o = interaction.options;
  const guildId = interaction.guildId;

  if (sub === 'show') {
    const state = db.getEncounter(guildId);
    if (!state) return interaction.reply(ephemeral('No encounter running.'));
    return interaction.reply({ content: orderText(state), allowedMentions: { parse: [] } });
  }

  if (!(await requireGm(interaction, db))) return;

  if (sub === 'start') {
    const state = newDeckState();
    if (o.getBoolean('party') ?? true) {
      state.combatants = db.party(guildId).map((c) => ({ key: `pc:${c.id}`, name: c.name }));
    }
    db.saveEncounter(guildId, state);
    return interaction.reply({ ...setupPayload(db, guildId, state), allowedMentions: { parse: [] } });
  }

  const state = db.getEncounter(guildId);
  if (!state) return interaction.reply(ephemeral('No encounter running. Start one with `/gm init start`.'));

  if (sub === 'add') {
    let entry;
    if (o.getString('npc')) {
      const npc = findNpc(interaction, db, o.getString('npc'));
      if (!npc) return interaction.reply(ephemeral('No NPC by that name.'));
      entry = { key: `npc:${npc.id}`, name: npc.name };
    } else if (o.getString('label')) {
      const label = o.getString('label').trim();
      entry = { key: `x:${label.toLowerCase()}`, name: label, traits: initiativeTraits(o.getString('edges') ?? '') };
    } else {
      return interaction.reply(ephemeral('Pick an `npc` or type a `label`.'));
    }
    if (state.combatants.some((c) => c.key === entry.key)) return interaction.reply(ephemeral(`**${esc(entry.name)}** is already in the fight.`));
    state.combatants.push(entry);
    db.saveEncounter(guildId, state);
    return interaction.reply(ephemeral(`➕ Added **${esc(entry.name)}**. They'll get a card next deal.`));
  }

  if (sub === 'remove') {
    const key = o.getString('combatant', true);
    const before = state.combatants.length;
    state.combatants = state.combatants.filter((c) => c.key !== key && c.name.toLowerCase() !== key.toLowerCase());
    state.order = state.order.filter((x) => state.combatants.some((c) => c.key === x.key));
    if (state.combatants.length === before) return interaction.reply(ephemeral('Nobody by that name in the fight.'));
    db.saveEncounter(guildId, state);
    return interaction.reply(ephemeral('➖ Removed.'));
  }

  if (sub === 'end') {
    await interaction.reply(await endFight(ctx, guildId));
    return nudgeTutorial(interaction, db);
  }

  if (sub === 'next') {
    const r = await advanceTurn(ctx, guildId);
    if (r.error) return interaction.reply(ephemeral(r.error));
    await interaction.reply({ ...r.payload, allowedMentions: { parse: [] } });
    if (roundOver(db.getEncounter(guildId))) await nudgeTutorial(interaction, db);
    return;
  }

  const r = await dealNextRound(ctx, guildId);
  if (r.error) return interaction.reply(ephemeral(r.error));
  return interaction.reply({ ...r.payload, allowedMentions: { parse: [] } });
}

// ---- shared by the slash commands and the fight buttons (combatButtons.js) ----

/** The "fight started" message: who's in, a menu to add NPCs, and a Deal button. */
export function setupPayload(db, guildId, state) {
  const names = state.combatants.map((c) => `**${esc(c.name)}**`).join(', ') || 'Nobody yet';
  return {
    content: `⚔️ **Encounter started!** In the fight: ${names}.\n-# Add foes with the menu below (or \`/gm init add\`), then deal the first round.`,
    components: setupComponents(db, guildId, state),
  };
}

/** Deal the next round. Returns {error} or {payload} (the order, with buttons). */
export async function dealNextRound(ctx, guildId) {
  const { db, client } = ctx;
  const state = db.getEncounter(guildId);
  if (!state) return { error: 'No encounter running. Start one with `/gm init start`.' };
  ensureTurnState(state);
  // The round that's ending is over for everyone, then deal the next.
  state.combatants = state.combatants.map((c) => refreshTraits(db, c)).filter(Boolean);
  if (!state.combatants.length) return { error: 'Nobody in the fight. Use `/gm init add`.' };
  const expired = state.round ? await endRound(ctx, state) : [];
  const order = dealRound(state);
  db.saveEncounter(guildId, state);
  db.bumpStat(guildId, 'rounds');
  if (order.some((x) => x.card.joker)) db.bumpStat(guildId, 'jokers');

  let msg = orderText(state);
  if (expired.length) msg += `\n${expired.join('\n')}`;
  const taskLine = advanceTaskRound(db, guildId, state.round);
  if (taskLine) msg += `\n${taskLine}`;
  const jokers = order.filter((x) => x.card.joker);
  if (jokers.length) {
    // A Joker gives every player character a Benny, and each Wild Card NPC in the fight one too.
    const pcs = state.combatants.filter((c) => c.key.startsWith('pc:'));
    for (const c of pcs) {
      const ch = db.getById(Number(c.key.slice(3)));
      if (ch) await syncCharacter(client, db, db.updateCharacter(ch.id, { bennies: ch.bennies + 1 }));
    }
    for (const c of state.combatants.filter((x) => x.key.startsWith('npc:'))) {
      const n = db.getNpcById(Number(c.key.slice(4)));
      if (n?.wild_card) db.updateNpc(n.id, { bennies: n.bennies + 1 });
    }
    msg += `\n🪙 Joker! Every player character gets a Benny${pcs.length ? ` (${pcs.map((c) => esc(c.name)).join(', ')})` : ''}.`;
  }
  return { payload: { content: msg.slice(0, 2000), components: turnComponents(db, state) } };
}

/** Next person's turn. Returns {error} or {payload} (whose turn, with buttons). */
export async function advanceTurn(ctx, guildId) {
  const { db } = ctx;
  const state = db.getEncounter(guildId);
  if (!state) return { error: 'No encounter running. Start one with `/gm init start`.' };
  ensureTurnState(state);
  if (!state.order.length) return { error: 'Deal a round first with `/gm init deal`.' };
  const text = await nextTurn(ctx, state);
  db.saveEncounter(guildId, state);
  return { payload: { content: text.slice(0, 2000), components: turnComponents(db, state) }, state };
}

/** End the fight; short-lived conditions (Distracted, Vulnerable) from it go too. */
export async function endFight(ctx, guildId) {
  const { db, client } = ctx;
  db.endEncounter(guildId);
  for (const c of db.listCharacters(guildId)) {
    const kept = c.conditions.filter((x) => !(CONDITIONS[x.key]?.timed && x.round != null));
    if (kept.length !== c.conditions.length) await syncCharacter(client, db, db.updateCharacter(c.id, { conditions: kept }));
  }
  for (const n of db.listNpcs(guildId)) {
    const kept = n.conditions.filter((x) => !(CONDITIONS[x.key]?.timed && x.round != null));
    if (kept.length !== n.conditions.length) db.updateNpc(n.id, { conditions: kept });
  }
  return '🏁 **Encounter over.** Distracted and Vulnerable from the fight are cleared.';
}
