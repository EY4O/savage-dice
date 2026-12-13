// /tutorial: a guided practice game. The bot hands out ready-made heroes, explains each
// step, tells everyone what to roll, and plays the goblins itself. `/tutorial end` (or the
// Finish button) deletes the practice heroes and goblins and gives players their own
// characters back as active.
import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { HEROES, GOBLIN, GOBLIN_NAMES, STEPS } from '../tutorialContent.js';
import { ephemeral, esc, isGm, requireGm, EPHEMERAL } from '../util.js';
import { GM_PREFIX, endGmTutorial, handleGmButton, startGmTutorial } from '../gmTutorial.js';
import { sheetEmbed } from '../sheetEmbed.js';
import { sheetWithButtons } from '../rollPanel.js';
import { syncCharacter, removeCharacterSummary } from '../sheetsChannel.js';
import { newDeckState, dealRound, initiativeTraits } from '../deck.js';
import { ensureTurnState, endRound } from '../turns.js';
import { resolveAttack, hitChanges } from '../actions.js';
import { statusLine } from '../swade.js';

export const BUTTON_PREFIX = 'tut:';

export const data = new SlashCommandBuilder()
  .setName('tutorial')
  .setDescription('New to Savage Worlds? Play a short guided practice game')
  .addSubcommand((s) => s.setName('start').setDescription('Start the practice adventure in this channel'))
  .addSubcommand((s) => s.setName('hero').setDescription('Pick a practice hero to play')
    .addStringOption((o) => o.setName('hero').setDescription('Who to play').setRequired(true)
      .addChoices(...HEROES.map((h) => ({ name: `${h.button.slice(h.button.indexOf(' ') + 1)}: ${h.blurb}`, value: h.id })))))
  .addSubcommand((s) => s.setName('next').setDescription('Go to the next step (whoever started it, or the GM)'))
  .addSubcommand((s) => s.setName('end').setDescription('Stop and tidy away the practice heroes and goblins'))
  .addSubcommand((s) => s.setName('gm').setDescription('GM: a private, hands-on tour of the GM tools (about 15 minutes)')
    .addStringOption((o) => o.setName('track').setDescription('How much rules explanation (default: new GM)')
      .addChoices({ name: 'New GM: explain the rules as we go', value: 'new' }, { name: 'Experienced GM: quick tour of the bot', value: 'quick' })))
  .addSubcommand((s) => s.setName('gm-end').setDescription('GM: stop the GM tutorial and tidy up the practice'));

// ---------- what each step looks like ----------

function heroLines(state, db) {
  return Object.entries(state.heroes).map(([userId, h]) => {
    const c = db.getById(h.charId);
    return c ? `<@${userId}>: **${esc(c.name)}** ${c.shaken || c.wounds ? `(${statusLine(c)})` : ''}` : null;
  }).filter(Boolean);
}

export function stepPayload(db, state, extra = '') {
  const step = STEPS[state.step];
  const body = [];
  if (step.story) body.push(`*${step.story}*`, '');
  body.push(...step.how.map((x) => `• ${x}`));
  const embed = new EmbedBuilder().setTitle(step.title).setColor(0x57f287).setDescription(body.join('\n').slice(0, 4096));
  embed.addFields({ name: '👉 Your turn', value: step.todo.join('\n') });
  if (step.gmTip) embed.addFields({ name: '🎩 What happens', value: step.gmTip });
  const heroes = heroLines(state, db);
  if (heroes.length) embed.addFields({ name: '🧙 Heroes', value: heroes.join('\n').slice(0, 1024) });
  embed.setFooter({ text: `Step ${state.step + 1} of ${STEPS.length} · /tutorial end stops any time` });

  const rows = [];
  if (step.heroButtons) {
    const taken = new Set(Object.values(state.heroes).map((h) => h.heroId));
    rows.push(new ActionRowBuilder().addComponents(HEROES.map((h) => new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}hero:${h.id}`).setLabel(h.button).setStyle(ButtonStyle.Secondary).setDisabled(taken.has(h.id)))));
  }
  const last = state.step === STEPS.length - 1;
  rows.push(new ActionRowBuilder().addComponents(last
    ? new ButtonBuilder().setCustomId(`${BUTTON_PREFIX}end`).setLabel('Finish and tidy up').setEmoji('✅').setStyle(ButtonStyle.Success)
    : new ButtonBuilder().setCustomId(`${BUTTON_PREFIX}next:${state.step}`).setLabel(`Next: ${STEPS[state.step + 1].title.replace(/^\S+\s+(Step \d+: )?/, '')}`.slice(0, 80)).setStyle(ButtonStyle.Primary)));
  return { content: extra ? extra.slice(0, 2000) : undefined, embeds: [embed], components: rows, allowedMentions: { parse: [] } };
}

// ---------- things the bot does as the GM ----------

function orderLines(enc) {
  return enc.order.map((x, i) => `${i + 1}. \`${x.card.label}\` **${esc(x.name)}**${x.card.joker ? ' 🃏 Joker! Act any time, +2' : ''}`);
}

const ACTIONS = {
  /** Make the goblins, put everyone in a fight, deal the first round. */
  async startFight(ctx, state, guildId) {
    const { db } = ctx;
    const count = Math.max(2, Math.min(GOBLIN_NAMES.length, Object.keys(state.heroes).length));
    for (const base of GOBLIN_NAMES.slice(0, count)) {
      let name = base;
      for (let n = 2; db.getNpc(guildId, name); n++) name = `${base} ${n}`;
      state.npcIds.push(db.createNpc(guildId, { ...GOBLIN, name }).id);
    }
    const enc = ensureTurnState(newDeckState());
    for (const h of Object.values(state.heroes)) {
      const c = db.getById(h.charId);
      if (c) enc.combatants.push({ key: `pc:${c.id}`, name: c.name, traits: initiativeTraits(`${c.edges}, ${c.hindrances}`) });
    }
    for (const id of state.npcIds) enc.combatants.push({ key: `npc:${id}`, name: db.getNpcById(id).name });
    dealRound(enc);
    db.saveEncounter(guildId, enc);
    state.fight = true;
    return `🃏 **Round 1: the cards are dealt!** Go in this order:\n${orderLines(enc).join('\n')}`;
  },

  /** Every goblin still standing (and not Shaken) stabs a random hero. */
  async goblinsAttack(ctx, state) {
    const { db, client } = ctx;
    const lines = [];
    for (const id of state.npcIds) {
      const g = db.getNpcById(id);
      if (!g || g.incapacitated) continue;
      if (g.shaken) {
        lines.push(`😵 ${esc(g.name)} is Shaken and only manages to shake its spear at you.`);
        continue;
      }
      const targets = Object.values(state.heroes).map((h) => db.getById(h.charId)).filter((c) => c && !c.incapacitated);
      if (!targets.length) break;
      const target = targets[Math.floor(Math.random() * targets.length)];
      const res = resolveAttack({ attacker: g, attackerWild: false, weapon: g.attacks[0], defender: target, defenderIsNpc: false });
      let line = `⚔️ **${esc(g.name)}** jabs at **${esc(target.name)}** (rolled ${res.atk.r.total} vs Parry ${res.def.parry}): `;
      if (!res.dmg) line += 'miss!';
      else if (!res.hit.shaken) line += `hits for ${res.dmg.total}, but it bounces off (Toughness ${res.hit.effective}).`;
      else {
        const { fields, text } = hitChanges(target, res.hit, true);
        const updated = db.updateCharacter(target.id, fields);
        await syncCharacter(client, db, updated);
        line += `hits for ${res.dmg.total} vs Toughness ${res.hit.effective}: ${text}`;
      }
      lines.push(line);
    }
    return lines.length ? lines.join('\n') : 'The goblins are all down or out of breath. Lucky you!';
  },

  /** Next round: new cards for everyone. */
  async dealRound(ctx, state, guildId) {
    const { db } = ctx;
    const enc = db.getEncounter(guildId);
    if (!enc) return '';
    ensureTurnState(enc);
    const expired = await endRound(ctx, enc);
    enc.combatants = enc.combatants.filter((c) => !c.key.startsWith('npc:') || !db.getNpcById(Number(c.key.slice(4)))?.incapacitated);
    dealRound(enc);
    db.saveEncounter(guildId, enc);
    return [`🃏 **Round ${enc.round}: new cards!**`, ...orderLines(enc), ...expired].join('\n');
  },
};

// ---------- moving through the steps ----------

const mayLead = (interaction, db, state) => interaction.user.id === state.starterId || isGm(interaction, db);

async function advance(interaction, ctx, state, fromStep) {
  const { db } = ctx;
  const guildId = interaction.guildId;
  if (!mayLead(interaction, db, state)) return interaction.reply(ephemeral('Only whoever started the tutorial (or the GM) moves it on. Give them a shout!'));
  if (fromStep != null && fromStep !== state.step) return interaction.reply(ephemeral('That step is already done. Use the newest message.'));
  if (state.step >= STEPS.length - 1) return interaction.reply(ephemeral('That was the last step! Click **Finish** or use `/tutorial end`.'));
  if (!Object.keys(state.heroes).length) return interaction.reply(ephemeral('Pick at least one hero first (the buttons, or `/tutorial hero`).'));
  state.step += 1;
  const action = STEPS[state.step].action;
  const extra = action ? await ACTIONS[action](ctx, state, guildId) : '';
  db.saveTutorial(guildId, state);
  return interaction.reply(stepPayload(db, state, extra));
}

async function pickHero(interaction, ctx, state, heroId) {
  const { db, client } = ctx;
  const guildId = interaction.guildId;
  const hero = HEROES.find((h) => h.id === heroId);
  if (!hero) return interaction.reply(ephemeral('No such hero.'));
  const userId = interaction.user.id;
  const mine = state.heroes[userId];
  if (mine) return interaction.reply(ephemeral(`You're already playing **${esc(db.getById(mine.charId)?.name ?? '?')}**.`));
  if (Object.values(state.heroes).some((h) => h.heroId === heroId)) return interaction.reply(ephemeral('Someone already picked that hero. Choose another!'));
  if (db.getCharacter(guildId, userId, hero.sheet.name)) {
    return interaction.reply(ephemeral(`You already have a character called **${esc(hero.sheet.name)}**, so pick a different practice hero.`));
  }
  const prevActive = db.getCharacter(guildId, userId);
  const char = db.createCharacter(guildId, userId, hero.sheet);
  db.setActive(char);
  state.heroes[userId] = { charId: char.id, heroId, prevActiveId: prevActive?.id ?? null };
  // Joined after the fight started? Deal them in next round.
  const enc = state.fight ? db.getEncounter(guildId) : null;
  if (enc && !enc.combatants.some((c) => c.key === `pc:${char.id}`)) {
    enc.combatants.push({ key: `pc:${char.id}`, name: char.name });
    db.saveEncounter(guildId, enc);
  }
  db.saveTutorial(guildId, state);
  await syncCharacter(client, db, db.getById(char.id));
  await interaction.reply({ content: `🧙 <@${userId}> will play **${esc(char.name)}**: ${esc(hero.blurb)}`, allowedMentions: { parse: [] } });
  const fresh = db.getById(char.id);
  return interaction.followUp({
    content: `Here's your hero. Their main weapon is **${esc(hero.weapon)}**. Tip: the menu and buttons under the sheet roll for you, no typing needed! Your real characters are safe: they come back when the tutorial ends.`,
    ...sheetWithButtons(db, fresh, sheetEmbed(fresh)),
    flags: EPHEMERAL,
  });
}

/** Delete the practice heroes and goblins; give players their own characters back. Returns a summary. */
export async function cleanUp(ctx, guildId, state) {
  const { db, client } = ctx;
  let heroes = 0;
  for (const h of Object.values(state.heroes)) {
    const c = db.getById(h.charId);
    if (c) {
      await removeCharacterSummary(client, db, c);
      db.deleteCharacter(c);
      heroes++;
    }
    const prev = h.prevActiveId ? db.getById(h.prevActiveId) : null;
    if (prev) db.setActive(prev);
  }
  for (const id of state.npcIds) if (db.getNpcById(id)) db.deleteNpc(id);
  if (state.fight) db.endEncounter(guildId);
  db.endTutorial(guildId);
  return `🧹 Tidied up: ${heroes} practice hero${heroes === 1 ? '' : 'es'} and ${state.npcIds.length} goblin${state.npcIds.length === 1 ? '' : 's'} removed. Your own characters are active again.`;
}

export async function execute(interaction, ctx) {
  const { db } = ctx;
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (sub === 'gm' || sub === 'gm-end') {
    if (!(await requireGm(interaction, db))) return;
    return sub === 'gm'
      ? startGmTutorial(interaction, ctx, interaction.options.getString('track') ?? 'new')
      : endGmTutorial(interaction, ctx);
  }

  const state = db.getTutorial(guildId);

  if (sub === 'start') {
    if (state) return interaction.reply(ephemeral(`A practice game is already running (step ${state.step + 1}). \`/tutorial next\` to carry on, or \`/tutorial end\` to stop it.`));
    if (db.getEncounter(guildId)) return interaction.reply(ephemeral('A fight is running right now. The GM can end it with `/gm init end` first.'));
    const fresh = { step: 0, starterId: interaction.user.id, heroes: {}, npcIds: [], fight: false };
    db.saveTutorial(guildId, fresh);
    return interaction.reply(stepPayload(db, fresh));
  }

  if (!state) return interaction.reply(ephemeral('No practice game is running. Start one with `/tutorial start`.'));
  if (sub === 'hero') return pickHero(interaction, ctx, state, interaction.options.getString('hero', true));
  if (sub === 'next') return advance(interaction, ctx, state, null);

  // end
  if (!mayLead(interaction, db, state)) return interaction.reply(ephemeral('Only whoever started the tutorial (or the GM) can end it.'));
  return interaction.reply(await cleanUp(ctx, guildId, state));
}

export async function handleButton(interaction, ctx) {
  if (interaction.customId.startsWith(GM_PREFIX)) return handleGmButton(interaction, ctx);
  const { db } = ctx;
  const state = db.getTutorial(interaction.guildId);
  if (!state) return interaction.reply(ephemeral('This practice game is over. Start a new one with `/tutorial start`.'));
  const [, kind, arg] = interaction.customId.split(':');
  if (kind === 'hero') return pickHero(interaction, ctx, state, arg);
  if (kind === 'next') return advance(interaction, ctx, state, Number(arg));
  if (kind === 'end') {
    if (!mayLead(interaction, db, state)) return interaction.reply(ephemeral('Only whoever started the tutorial (or the GM) can finish it.'));
    return interaction.reply(`🎉 Thanks for playing!\n${await cleanUp(ctx, interaction.guildId, state)}`);
  }
  return interaction.reply(ephemeral('Unknown button.'));
}
