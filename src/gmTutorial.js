// /gm tutorial start: the GM's private, hands-on tour (see gmTutorialContent.js for the words).
// State lives in the tutorials table under "<guild>:gm", separate from the players' tutorial.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { GM_STEPS, PRACTICE_BANDIT, PRACTICE_HERO, SAMPLE_STAT_BLOCK } from './gmTutorialContent.js';
import { ephemeral, esc, gmFlags, isGm } from './util.js';
import { removeCharacterSummary, syncCharacter } from './sheetsChannel.js';

export const GM_PREFIX = 'tut:gm';
export const gmKey = (guildId) => `${guildId}:gm`;
const PRACTICE = /^practice\b/i;

export function stepPayload(state) {
  const step = GM_STEPS[state.step];
  // A blank string is a gap, a line that is only bold text is a heading, the rest are bullets.
  const body = step.how.map((x) => (x === '' || /^\*\*[^*]+\*\*$/.test(x) ? x : `• ${x}`));
  if (state.track === 'new' && step.rules?.length) body.push('', '**📘 The rules behind it**', ...step.rules.map((x) => `• ${x}`));
  const embed = new EmbedBuilder().setTitle(step.title).setColor(0xc9a227).setDescription(body.join('\n').slice(0, 4096));
  embed.addFields({ name: '👉 Try it', value: step.todo.join('\n').slice(0, 1024) });
  if (step.showStatBlock) embed.addFields({ name: '📋 Stat block to paste', value: `\`\`\`\n${SAMPLE_STAT_BLOCK}\n\`\`\`` });
  embed.setFooter({ text: `Step ${state.step + 1} of ${GM_STEPS.length} · ${state.track === 'new' ? 'New GM track' : 'Quick tour'} · /gm tutorial end stops any time` });

  const last = state.step === GM_STEPS.length - 1;
  const buttons = [];
  if (state.step > 0) buttons.push(new ButtonBuilder().setCustomId(`${GM_PREFIX}b:${state.step}`).setLabel('Back').setStyle(ButtonStyle.Secondary));
  buttons.push(last
    ? new ButtonBuilder().setCustomId(`${GM_PREFIX}e`).setLabel('Finish and tidy up').setEmoji('✅').setStyle(ButtonStyle.Success)
    : new ButtonBuilder().setCustomId(`${GM_PREFIX}n:${state.step}`).setLabel('Next').setStyle(ButtonStyle.Primary));
  if (!last) buttons.push(new ButtonBuilder().setCustomId(`${GM_PREFIX}e`).setLabel('Stop').setStyle(ButtonStyle.Secondary));
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(buttons)] };
}

/** Start: refuse if a real fight or Dramatic Task is on; make the practice hero and bandit. */
export async function startGmTutorial(interaction, ctx, track) {
  const { db, client } = ctx;
  const guildId = interaction.guildId;
  const existing = db.getTutorial(gmKey(guildId));
  if (existing) {
    return interaction.reply({ content: `You're on step ${existing.step + 1}. Carry on below, or \`/gm tutorial end\` to stop.`, ...stepPayload(existing), flags: gmFlags(interaction, db) });
  }
  if (db.getEncounter(guildId)) return interaction.reply(ephemeral('A fight is running. The practice uses its own fight, so end that one first (`/gm init end`).'));
  if (db.getTask(guildId)) return interaction.reply(ephemeral('A Dramatic Task is running. End it first (`/gm task end`).'));
  const userId = interaction.user.id;
  if (db.getCharacter(guildId, userId, PRACTICE_HERO.name)) return interaction.reply(ephemeral('You already have a "Practice Hero". Delete it (`/sheet delete name:Practice Hero confirm:True`) and start again.'));

  const prev = db.getCharacter(guildId, userId);
  const npcMax = Math.max(0, ...db.listNpcs(guildId).map((n) => n.id));
  const hero = db.createCharacter(guildId, userId, PRACTICE_HERO);
  db.setActive(hero);
  let bandit = db.getNpc(guildId, PRACTICE_BANDIT.name);
  if (!bandit) bandit = db.createNpc(guildId, PRACTICE_BANDIT);
  const state = { step: 0, track, gmId: userId, heroId: hero.id, prevActiveId: prev?.id ?? null, npcMax };
  db.saveTutorial(gmKey(guildId), state);
  await syncCharacter(client, db, db.getById(hero.id));
  const where = gmFlags(interaction, db) ? '\n-# Tip: run this in #dm-screen so other GMs can follow along and players never see it.' : '';
  return interaction.reply({ ...stepPayload(state), content: where || undefined, flags: gmFlags(interaction, db) });
}

/** Tidy up everything the practice made; give the GM their own character back. */
export async function cleanUpGm(ctx, guildId, state) {
  const { db, client } = ctx;
  const done = [];
  if (db.getEncounter(guildId)) {
    db.endEncounter(guildId);
    done.push('the practice fight');
  }
  if (db.getTask(guildId)) {
    db.endTask(guildId);
    done.push('the Dramatic Task');
  }
  const npcs = db.listNpcs(guildId).filter((n) => PRACTICE.test(n.name) && (n.id > state.npcMax || n.name === PRACTICE_BANDIT.name));
  for (const n of npcs) db.deleteNpc(n.id);
  if (npcs.length) done.push(`${npcs.length} practice NPC${npcs.length === 1 ? '' : 's'}`);
  const hero = db.getById(state.heroId);
  if (hero) {
    await removeCharacterSummary(client, db, hero);
    db.deleteCharacter(hero);
    done.push('the Practice Hero');
  }
  const prev = state.prevActiveId ? db.getById(state.prevActiveId) : null;
  if (prev) db.setActive(prev);
  db.endTutorial(gmKey(guildId));
  return `🧹 Tidied up ${done.length ? done.join(', ') : 'everything'}.${prev ? ` **${esc(prev.name)}** is your active character again.` : ''}`;
}

export async function endGmTutorial(interaction, ctx) {
  const state = ctx.db.getTutorial(gmKey(interaction.guildId));
  if (!state) return interaction.reply(ephemeral('No GM tutorial is running. Start one with `/gm tutorial start`.'));
  return interaction.reply({ content: await cleanUpGm(ctx, interaction.guildId, state), flags: gmFlags(interaction, ctx.db) });
}

export async function handleGmButton(interaction, ctx) {
  const { db } = ctx;
  if (!isGm(interaction, db)) return interaction.reply(ephemeral('That tutorial is for GMs.'));
  const state = db.getTutorial(gmKey(interaction.guildId));
  if (!state) return interaction.reply(ephemeral('This GM tutorial is over. Start a new one with `/gm tutorial start`.'));
  const rest = interaction.customId.slice(GM_PREFIX.length); // "n:3", "b:3" or "e"
  const [kind, from] = rest.split(':');
  if (kind === 'e') {
    return interaction.reply({ content: `${state.step === GM_STEPS.length - 1 ? '🎉 You\'re ready to run a game!\n' : ''}${await cleanUpGm(ctx, interaction.guildId, state)}`, flags: gmFlags(interaction, db) });
  }
  if (Number(from) !== state.step) return interaction.reply(ephemeral('That step is already done. Use the newest message.'));
  state.step = Math.max(0, Math.min(GM_STEPS.length - 1, state.step + (kind === 'n' ? 1 : -1)));
  db.saveTutorial(gmKey(interaction.guildId), state);
  return interaction.reply({ ...stepPayload(state), flags: gmFlags(interaction, db) });
}
