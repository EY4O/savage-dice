// Buttons that run a fight without typing commands:
//   • the "fight started" message: a menu to add NPCs, and Deal first round
//   • each turn: Next turn; Recover / Spend a Benny for someone Shaken or Stunned; NPC actions for the GM
//   • the end of a round: Deal next round, End fight
//   • a hero hit for Wounds: Soak with a Benny
// Who may click: the GM always; a player only for their own hero (their turn, their soak, their recovery).
// Every id carries the round/turn it was made for, so an old button can't skip someone's turn.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { EPHEMERAL, ephemeral, esc, formatTrait, gmFlags, isGm } from './util.js';
import { ATTRIBUTES, ATTRIBUTE_NAMES, statusLine } from './swade.js';
import { rollTraitFor, soak } from './actions.js';
import { addCondition, removeCondition, stampFrom } from './conditions.js';
import { syncCharacter } from './sheetsChannel.js';
import { entityFor, ensureTurnState, hasActed, markActed } from './turns.js';
import { advanceTurn, dealNextRound, endFight, setupPayload } from './commands/init.js';
import { npcAttack } from './commands/npc.js';
import { taskNextRound, taskRoll } from './commands/task.js';
import { traitOptions } from './rollPanel.js';
import { attackResult } from './commands/attack.js';
import { nudgeTutorial } from './gmTutorial.js';

export const PREFIX = 'cb:';
const has = (e, key) => (e.conditions ?? []).some((c) => c.key === key);
const button = (id, label, style = ButtonStyle.Secondary, emoji) => {
  const b = new ButtonBuilder().setCustomId(`${PREFIX}${id}`).setLabel(label).setStyle(style);
  return emoji ? b.setEmoji(emoji) : b;
};

// ---------- what to show ----------

/** Under "Encounter started!": pick NPCs to add (several at once), then deal. */
export function setupComponents(db, guildId, state) {
  const inFight = new Set(state.combatants.map((c) => c.key));
  const npcs = db.listNpcs(guildId).filter((n) => !inFight.has(`npc:${n.id}`) && !n.incapacitated).slice(0, 25);
  const rows = [];
  if (npcs.length) {
    rows.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`${PREFIX}add`).setPlaceholder('➕ Add NPCs to the fight…')
        .setMinValues(1).setMaxValues(npcs.length)
        .addOptions(npcs.map((n) => ({ label: `${n.wild_card ? '★ ' : ''}${n.name}`.slice(0, 100), value: String(n.id) }))),
    ));
  }
  rows.push(new ActionRowBuilder().addComponents(button(`deal:${state.round ?? 0}`, 'Deal the first round', ButtonStyle.Primary, '🃏')));
  return rows;
}

/** Buttons for where the fight is now: someone's turn, or the end of a round. */
export function turnComponents(db, state) {
  ensureTurnState(state);
  const round = state.round ?? 0;
  if (!state.order.length) return [];
  // Just dealt: start with the first card. End of the round: deal again.
  if (state.turn < 0) return [new ActionRowBuilder().addComponents(button(`next:${round}:${state.turn}`, `Start: ${state.order[0].name}`.slice(0, 80), ButtonStyle.Primary, '▶️'))];
  if (state.turn >= state.order.length) {
    return [new ActionRowBuilder().addComponents(
      button(`deal:${round}`, 'Deal next round', ButtonStyle.Primary, '🃏'),
      button(`end:${round}`, 'End the fight', ButtonStyle.Secondary, '🏁'),
    )];
  }
  const now = state.order[state.turn];
  const buttons = [button(`next:${round}:${state.turn}`, 'Next turn', ButtonStyle.Primary, '▶️')];
  const found = entityFor(db, now.key);
  // Each recovery roll is once per turn; spending a Benny is always possible while Shaken.
  const tried = (k) => state.tried?.[`${k}:${now.key}`] === state.tick;
  if (found) {
    const { e } = found;
    if (e.shaken && !tried('rs')) buttons.push(button(`rs:${now.key}:${state.tick}`, 'Recover from Shaken (Spirit)', ButtonStyle.Success, '😵'));
    if (e.shaken && !found.isNpc && e.bennies > 0) buttons.push(button(`rb:${now.key}:${state.tick}`, 'Spend a Benny to recover', ButtonStyle.Success, '🪙'));
    if (has(e, 'stunned') && !tried('rv')) buttons.push(button(`rv:${now.key}:${state.tick}`, 'Recover from Stunned (Vigor)', ButtonStyle.Success, '💫'));
  }
  if (found?.isNpc && !found.e.incapacitated) buttons.push(button(`npc:${found.e.id}`, `${found.e.name}'s actions (GM)`.slice(0, 80), ButtonStyle.Secondary, '🎩'));
  if (found && !found.isNpc && !found.e.incapacitated) buttons.push(button(`pc:${found.e.id}`, `${found.e.name}'s actions`.slice(0, 80), ButtonStyle.Secondary, '🗡️'));
  return [new ActionRowBuilder().addComponents(buttons.slice(0, 5))];
}

/** A Next turn button, but only while it's `key`'s turn (for attack results). */
export function nextIfTurn(db, guildId, key) {
  const state = db.getEncounter(guildId);
  if (!state) return [];
  ensureTurnState(state);
  const now = state.order[state.turn];
  if (!now || now.key !== key) return [];
  return [new ActionRowBuilder().addComponents(button(`next:${state.round}:${state.turn}`, 'Next turn', ButtonStyle.Primary, '▶️'))];
}

/** "Soak with a Benny" for a hero who just took Wounds. */
export function soakRow({ charId, wounds }) {
  return new ActionRowBuilder().addComponents(button(`soak:${charId}:${wounds}`, `Soak ${wounds} Wound${wounds > 1 ? 's' : ''} with a Benny (Vigor)`, ButtonStyle.Success, '🛡️'));
}

/** The GM's private panel on an NPC's turn: attack someone, roll a skill, or move on. */
export function npcPanel(db, guildId, npc) {
  const state = db.getEncounter(guildId);
  const fightHeroes = (state?.combatants ?? []).filter((c) => c.key.startsWith('pc:')).map((c) => db.getById(Number(c.key.slice(3)))).filter(Boolean);
  const heroes = (fightHeroes.length ? fightHeroes : db.party(guildId)).filter((h) => !h.incapacitated).slice(0, 25);
  const rows = [];
  for (const [i, a] of npc.attacks.slice(0, 3).entries()) {
    if (!heroes.length) break;
    rows.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`${PREFIX}na:${npc.id}:${i}`)
        .setPlaceholder(`⚔️ Attack with ${a.name} (${a.damage})…`.slice(0, 150))
        .addOptions(heroes.map((h) => ({ label: h.name.slice(0, 100), value: String(h.id), description: statusLine(h).slice(0, 100) || undefined }))),
    ));
  }
  const traits = [
    ...ATTRIBUTES.map((a) => ({ label: `${ATTRIBUTE_NAMES[a]} ${npc[a]}`, value: ATTRIBUTE_NAMES[a] })),
    ...Object.entries(npc.skills ?? {}).map(([k, v]) => ({ label: `${k} ${v}`, value: k })),
  ].slice(0, 25).map((t) => ({ ...t, label: t.label.slice(0, 100), value: t.value.slice(0, 100) }));
  rows.push(new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`${PREFIX}nt:${npc.id}`).setPlaceholder('🎲 Roll something else (secret)…').addOptions(traits),
  ));
  const nextRow = nextIfTurn(db, guildId, `npc:${npc.id}`);
  if (nextRow.length) rows.push(...nextRow);
  const hint = heroes.length ? 'Pick a hero to attack (Shaken and Wounds are applied to their sheet), or roll a skill.' : 'No heroes to attack. Roll a skill, or move on.';
  return { content: `🎩 **${esc(npc.name)}'s turn.** What do they do? Say it out loud, then:\n-# ${hint}`, components: rows.slice(0, 5) };
}

/** The player's private panel on their hero's turn: attack a foe with a weapon, roll a skill, or move on. */
export function heroPanel(db, guildId, char) {
  const state = db.getEncounter(guildId);
  const foes = (state?.combatants ?? []).filter((c) => c.key.startsWith('npc:'))
    .map((c) => db.getNpcById(Number(c.key.slice(4)))).filter((n) => n && !n.incapacitated).slice(0, 24);
  // Foes' Parry and Toughness stay hidden; the bot works the hit out. "Something else" rolls vs 4.
  const targets = [...foes.map((n) => ({ label: n.name.slice(0, 100), value: String(n.id) })), { label: 'Something else (vs 4)', value: 'none' }];
  const rows = [];
  for (const [i, w] of char.weapons.slice(0, 3).entries()) {
    rows.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`${PREFIX}ha:${char.id}:${i}`)
        .setPlaceholder(`⚔️ Attack with ${w.name} (${w.damage})…`.slice(0, 150)).addOptions(targets),
    ));
  }
  rows.push(new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`${PREFIX}ht:${char.id}`).setPlaceholder('🎲 Roll a skill or attribute…').addOptions(traitOptions(char).slice(0, 25)),
  ));
  rows.push(...nextIfTurn(db, guildId, `pc:${char.id}`));
  const hint = char.weapons.length ? 'Pick a weapon and who to hit, or roll a skill (Notice, Athletics, Intimidation…).' : 'No weapons on your sheet (add them with `/sheet weapon-add`). Roll a skill, or move on.';
  return { content: `🗡️ **${esc(char.name)}'s turn.** What do you do? Tell the table, then:\n-# ${hint} Results are posted for everyone.`, components: rows.slice(0, 5) };
}

/** Everyone in the round has had their turn. */
export const roundOver = (state) => Boolean(state?.order?.length && state.turn >= state.order.length);

export { nudgeTutorial };

// ---------- who may click ----------

function ownerOf(db, key) {
  if (!key?.startsWith('pc:')) return null;
  return db.getById(Number(key.slice(3)))?.user_id ?? null;
}

function mayAct(interaction, db, key) {
  return isGm(interaction, db) || ownerOf(db, key) === interaction.user.id;
}

/** Take the clicked message's buttons away (or swap them), then post the result as a new message. */
async function swapAndPost(interaction, components, payload) {
  await interaction.update({ components });
  if (payload) await interaction.followUp({ ...payload, allowedMentions: { parse: [] } });
}

const withoutRow = (message, prefix) => (message?.components ?? [])
  .map((row) => row.toJSON?.() ?? row)
  .filter((row) => !(row.components ?? []).some((c) => (c.custom_id ?? '').startsWith(prefix)));

// ---------- clicks ----------

export async function handleComponent(interaction, ctx) {
  const { db, client } = ctx;
  const guildId = interaction.guildId;
  const [, kind, ...rest] = interaction.customId.split(':');
  const state = db.getEncounter(guildId);

  if (kind === 'keep') return interaction.update({ content: '👍 Turn not ended. Go ahead and act.', components: [] });

  if (kind === 'soak') {
    const [charId, wounds] = rest.map(Number);
    const char = db.getById(charId);
    if (!char || char.guild_id !== guildId) return interaction.reply(ephemeral('That hero is gone.'));
    if (char.user_id !== interaction.user.id && !isGm(interaction, db)) return interaction.reply(ephemeral(`Only **${esc(char.name)}**'s player (or the GM) can soak for them.`));
    if (char.bennies < 1) return interaction.reply(ephemeral(`**${esc(char.name)}** has no Bennies left.`));
    if (!char.wounds) return interaction.reply(ephemeral(`**${esc(char.name)}** has no Wounds to soak.`));
    const { res, removed, fields } = soak(char, wounds);
    fields.bennies = char.bennies - 1;
    const updated = db.updateCharacter(char.id, fields);
    await syncCharacter(client, db, updated);
    const result = removed ? `🛡️ Soaked **${removed}** Wound${removed > 1 ? 's' : ''}${fields.shaken === 0 ? ' and the Shaken' : ''}!` : 'No Wounds soaked.';
    return swapAndPost(interaction, withoutRow(interaction.message, `${PREFIX}soak`), {
      content: `${formatTrait({ who: char.name, label: 'Soak (Vigor), spent a Benny', r: res.r, note: res.note })}\n${result}\n${statusLine(updated)} · 🪙 ${updated.bennies}`,
    });
  }

  if (kind === 'add') {
    if (!isGm(interaction, db)) return interaction.reply(ephemeral('Only the GM can add to the fight.'));
    if (!state) return interaction.reply(ephemeral('This fight is over. Start one with `/gm init start`.'));
    for (const id of interaction.values.map(Number)) {
      const n = db.getNpcById(id);
      if (n && n.guild_id === guildId && !state.combatants.some((c) => c.key === `npc:${id}`)) state.combatants.push({ key: `npc:${id}`, name: n.name });
    }
    db.saveEncounter(guildId, state);
    return interaction.update(setupPayload(db, guildId, state));
  }

  if (kind === 'npc') {
    if (!isGm(interaction, db)) return interaction.reply(ephemeral('That\'s for the GM: they decide what the NPC does.'));
    const npc = db.getNpcById(Number(rest[0]));
    if (!npc || npc.guild_id !== guildId) return interaction.reply(ephemeral('That NPC is gone.'));
    return interaction.reply({ ...npcPanel(db, guildId, npc), flags: EPHEMERAL });
  }

  if (kind === 'na') {
    if (!isGm(interaction, db)) return interaction.reply(ephemeral('That\'s for the GM.'));
    const npc = db.getNpcById(Number(rest[0]));
    const weapon = npc?.attacks[Number(rest[1])];
    const target = db.getById(Number(interaction.values[0]));
    if (!npc || !weapon || !target) return interaction.reply(ephemeral('That attack or hero is gone.'));
    const r = await npcAttack(ctx, npc, weapon, target, { apply: true });
    if (r.error) return interaction.reply(ephemeral(r.error));
    // The GM sees the numbers; the table sees what happened, with Soak and Next turn buttons.
    await interaction.reply({ content: r.out.slice(0, 2000), flags: gmFlags(interaction, db), allowedMentions: { parse: [] } });
    const components = [...(r.soak ? [soakRow(r.soak)] : []), ...nextIfTurn(db, guildId, `npc:${npc.id}`)];
    await interaction.followUp({ content: r.publicLine.slice(0, 2000), components, allowedMentions: { parse: [] } });
    return;
  }

  if (kind === 'nt') {
    if (!isGm(interaction, db)) return interaction.reply(ephemeral('That\'s for the GM.'));
    const npc = db.getNpcById(Number(rest[0]));
    if (!npc) return interaction.reply(ephemeral('That NPC is gone.'));
    const { label, r, note } = rollTraitFor(npc, interaction.values[0], { wild: Boolean(npc.wild_card) });
    return interaction.reply({ content: `🎩 ${formatTrait({ who: npc.name, label, r, note })}`, flags: gmFlags(interaction, db), allowedMentions: { parse: [] } });
  }

  // ---- a hero's turn ----
  if (kind === 'pc' || kind === 'ha' || kind === 'ht') {
    const char = db.getById(Number(rest[0]));
    if (!char || char.guild_id !== guildId) return interaction.reply(ephemeral('That hero is gone.'));
    if (char.user_id !== interaction.user.id && !isGm(interaction, db)) return interaction.reply(ephemeral(`Only **${esc(char.name)}**'s player (or the GM) can do that.`));
    if (kind === 'pc') return interaction.reply({ ...heroPanel(db, guildId, char), flags: EPHEMERAL });

    markActed(db, guildId, `pc:${char.id}`);
    const next = nextIfTurn(db, guildId, `pc:${char.id}`);
    if (kind === 'ht') {
      const res = rollTraitFor(char, interaction.values[0]);
      return interaction.reply({ content: formatTrait({ who: char.name, label: res.label, r: res.r, note: res.note }), components: next, allowedMentions: { parse: [] } });
    }
    const weapon = char.weapons[Number(rest[1])];
    if (!weapon) return interaction.reply(ephemeral('That weapon is gone from the sheet.'));
    let foe = null;
    if (interaction.values[0] !== 'none') {
      foe = db.getNpcById(Number(interaction.values[0]));
      const inFight = foe && (state?.combatants ?? []).some((c) => c.key === `npc:${foe.id}`);
      if (!inFight) return interaction.reply(ephemeral('That foe isn\'t in the fight any more.'));
      if (foe.incapacitated) return interaction.reply(ephemeral(`**${esc(foe.name)}** is already out of the fight.`));
    }
    const { content, error } = attackResult(db, char, weapon, { foe });
    if (error) return interaction.reply(ephemeral(error));
    return interaction.reply({ content, components: next, allowedMentions: { parse: [] } });
  }

  // ---- Dramatic Tasks ----
  if (kind === 'tr') {
    // Roll for the task: pick one of your own traits from a private menu.
    const char = db.getCharacter(guildId, interaction.user.id);
    if (!char) return interaction.reply(ephemeral('You have no active character yet. Make one with `/sheet create`.'));
    const task = db.getTask(guildId);
    if (task?.status !== 'active') return interaction.reply(ephemeral('No Dramatic Task running.'));
    const hint = task.skills ? ` The GM suggested: ${esc(task.skills)}.` : '';
    return interaction.reply({
      content: `🎲 **${esc(char.name)}**: which trait do you use for "${esc(task.name)}"?${hint}\n-# Your roll is posted for everyone.`,
      components: [new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId(`${PREFIX}tp:${char.id}`).setPlaceholder('Pick a skill or attribute…').addOptions(traitOptions(char).slice(0, 25)),
      )],
      flags: EPHEMERAL,
    });
  }

  if (kind === 'tp') {
    const char = db.getById(Number(rest[0]));
    if (!char || (char.user_id !== interaction.user.id && !isGm(interaction, db))) return interaction.reply(ephemeral('That\'s not your hero.'));
    const r = taskRoll(db, guildId, char, interaction.values[0]);
    if (r.error) return interaction.reply(ephemeral(r.error));
    await swapAndPost(interaction, [], r.payload);
    if (db.getTask(guildId)?.status !== 'active') await nudgeTutorial(interaction, db); // won or lost
    return;
  }

  if (kind === 'tn') {
    if (!isGm(interaction, db)) return interaction.reply(ephemeral('Only the GM moves the task on.'));
    const task = db.getTask(guildId);
    if (task?.status !== 'active' || task.round !== Number(rest[0])) return interaction.reply(ephemeral('That round has already moved on (or the task is over).'));
    await swapAndPost(interaction, withoutRow(interaction.message, `${PREFIX}tn`), taskNextRound(db, guildId));
    return nudgeTutorial(interaction, db);
  }

  // Everything below belongs to the fight that's running now.
  if (!state) return interaction.reply(ephemeral('This fight is over.'));
  ensureTurnState(state);
  const round = Number(rest[0]);

  if (kind === 'deal' || kind === 'end') {
    if (!isGm(interaction, db)) return interaction.reply(ephemeral('Only the GM can do that.'));
    if (round !== (state.round ?? 0)) return interaction.reply(ephemeral('That round is already dealt. Use the newest message.'));
    if (kind === 'end') {
      await swapAndPost(interaction, [], { content: await endFight(ctx, guildId) });
      return nudgeTutorial(interaction, db);
    }
    const r = await dealNextRound(ctx, guildId);
    if (r.error) return interaction.reply(ephemeral(r.error));
    return swapAndPost(interaction, [], r.payload);
  }

  if (kind === 'next') {
    const turn = Number(rest[1]);
    if (round !== state.round || turn !== state.turn) return interaction.reply(ephemeral('That turn has already moved on. Use the newest message.'));
    const actor = state.order[Math.max(turn, 0)];
    if (!mayAct(interaction, db, actor?.key)) return interaction.reply(ephemeral(`Only the GM or **${esc(actor?.name ?? 'that hero')}**'s player can pass this turn.`));
    // A hero who hasn't done anything yet: check before throwing their turn away.
    const confirmed = rest[2] === 'ok';
    if (turn >= 0 && !confirmed && !hasActed(state, actor.key)) {
      return interaction.reply({
        content: `✋ **${esc(actor.name)}** hasn't done anything this turn. End it anyway?\n-# To act first, press **${esc(actor.name)}'s actions** on the turn message.`,
        components: [new ActionRowBuilder().addComponents(
          button(`next:${round}:${turn}:ok`, 'Yes, end the turn', ButtonStyle.Danger),
          button('keep', 'No, go back', ButtonStyle.Secondary),
        )],
        flags: EPHEMERAL,
      });
    }
    const r = await advanceTurn(ctx, guildId);
    if (r.error) return interaction.reply(ephemeral(r.error));
    if (confirmed) {
      // Pressed on the private "are you sure?" message: close it, then post the next turn for everyone.
      await interaction.update({ content: `⏭️ Ended **${esc(actor.name)}**'s turn.`, components: [] });
      await interaction.followUp({ ...r.payload, allowedMentions: { parse: [] } });
    } else {
      await swapAndPost(interaction, [], r.payload);
    }
    if (roundOver(db.getEncounter(guildId))) await nudgeTutorial(interaction, db);
    return;
  }

  if (kind === 'rs' || kind === 'rb' || kind === 'rv') {
    // rest: ["pc"|"npc", id, tick]
    const key = `${rest[0]}:${rest[1]}`;
    const tick = Number(rest[2]);
    const now = state.order[state.turn];
    if (!now || now.key !== key || state.tick !== tick) return interaction.reply(ephemeral('That turn is over.'));
    if (!mayAct(interaction, db, key)) return interaction.reply(ephemeral(`Only the GM or **${esc(now.name)}**'s player can do that.`));
    if (kind !== 'rb' && state.tried?.[`${kind}:${key}`] === tick) return interaction.reply(ephemeral('Already tried this turn.'));
    const found = entityFor(db, key);
    if (!found) return interaction.reply(ephemeral('They\'re gone.'));
    const { e, isNpc } = found;
    const save = async (fields) => (isNpc ? db.updateNpc(e.id, fields) : syncCharacter(client, db, db.updateCharacter(e.id, fields)));
    const wild = isNpc ? Boolean(e.wild_card) : true;
    let content;

    if (kind === 'rb') {
      if (e.bennies < 1 || !e.shaken) return interaction.reply(ephemeral('No Benny to spend, or not Shaken any more.'));
      await save({ shaken: 0, bennies: e.bennies - 1 });
      content = `🪙 **${esc(e.name)}** spends a Benny and shakes it off! They can act this turn.`;
    } else if (kind === 'rs') {
      if (!e.shaken) return interaction.reply(ephemeral(`**${esc(e.name)}** isn't Shaken.`));
      const res = rollTraitFor(e, 'Spirit', { wild });
      content = formatTrait({ who: e.name, label: 'Recover from Shaken (Spirit)', r: res.r, note: res.note });
      if (res.r.success) {
        await save({ shaken: 0 });
        content += '\n💪 No longer Shaken, and can act this turn.';
      } else {
        content += `\n😵 Still Shaken (free actions only this turn).${!isNpc && e.bennies > 0 ? ' A Benny would still shake it off.' : ''}`;
      }
    } else {
      if (!has(e, 'stunned')) return interaction.reply(ephemeral(`**${esc(e.name)}** isn't Stunned.`));
      const res = rollTraitFor(e, 'Vigor', { wild });
      content = formatTrait({ who: e.name, label: 'Recover from Stunned (Vigor)', r: res.r, note: res.note });
      if (res.r.success) {
        const stamp = stampFrom(state);
        let list = removeCondition(e, 'stunned');
        list = addCondition({ conditions: list }, 'distracted', stamp);
        list = addCondition({ conditions: list }, 'vulnerable', stamp);
        await save({ conditions: list });
        content += '\n💫 No longer Stunned, but still 😖 Distracted and 🎯 Vulnerable until the end of their next turn. They can act now.';
      } else {
        content += '\n💫 Still Stunned: no moving or acting this turn.';
      }
    }
    state.tried = { ...(state.tried ?? {}), [`${kind}:${key}`]: tick };
    state.acted = { ...(state.acted ?? {}), [key]: tick };
    db.saveEncounter(guildId, state);
    return swapAndPost(interaction, turnComponents(db, state), { content });
  }

  return interaction.reply(ephemeral('That button doesn\'t do anything any more.'));
}
