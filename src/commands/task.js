// /task: run a Dramatic Task (defuse the bomb, seal the portal, outrun the flood).
import { SlashCommandBuilder } from 'discord.js';
import { newTask, taskSummary, applyTaskRoll, nextTaskRound, tokenBar, DEFAULT_NEED, DEFAULT_ROUNDS } from '../dramatic.js';
import { rollTraitFor } from '../actions.js';
import { ephemeral, esc, formatTrait, requireGm, resolveCharacter } from '../util.js';

export const data = new SlashCommandBuilder()
  .setName('task')
  .setDescription('Dramatic Tasks: race the clock to collect Task Tokens')
  .addSubcommand((s) => s.setName('start').setDescription('GM: start a Dramatic Task')
    .addStringOption((o) => o.setName('name').setDescription('e.g. "Defuse the bomb"').setRequired(true).setMaxLength(80))
    .addIntegerOption((o) => o.setName('tokens').setDescription(`Task Tokens needed (default ${DEFAULT_NEED})`).setMinValue(1).setMaxValue(20))
    .addIntegerOption((o) => o.setName('rounds').setDescription(`Rounds to do it in (default ${DEFAULT_ROUNDS})`).setMinValue(1).setMaxValue(10))
    .addStringOption((o) => o.setName('skills').setDescription('Which skills help, e.g. "Repair or Electronics"').setMaxLength(100))
    .addIntegerOption((o) => o.setName('modifier').setDescription('Difficulty for every roll, e.g. -2 for hard').setMinValue(-6).setMaxValue(6)))
  .addSubcommand((s) => s.setName('roll').setDescription('Roll toward the task with one of your traits')
    .addStringOption((o) => o.setName('trait').setDescription('The skill or attribute you use').setRequired(true).setAutocomplete(true))
    .addIntegerOption((o) => o.setName('modifier').setDescription('Extra modifier (Support bonus, gear…)').setMinValue(-10).setMaxValue(10))
    .addStringOption((o) => o.setName('name').setDescription('Which of your characters (default: active one)').setAutocomplete(true)))
  .addSubcommand((s) => s.setName('next').setDescription('GM: next round (only needed if you are not using /gm init deal)'))
  .addSubcommand((s) => s.setName('tokens').setDescription('GM: add or take away Task Tokens')
    .addIntegerOption((o) => o.setName('change').setDescription('e.g. 1 or -1').setRequired(true).setMinValue(-10).setMaxValue(10)))
  .addSubcommand((s) => s.setName('show').setDescription('How the task is going'))
  .addSubcommand((s) => s.setName('end').setDescription('GM: stop tracking the task'));

/** The caller's Action Card this round is a Club (and not a Joker): complication. */
function hasClub(db, guildId, charId) {
  const enc = db.getEncounter(guildId);
  const card = enc?.order?.find((x) => x.key === `pc:${charId}`)?.card;
  return Boolean(card && !card.joker && card.label.endsWith('♣'));
}

export async function execute(interaction, { db }) {
  const o = interaction.options;
  const sub = o.getSubcommand();
  const guildId = interaction.guildId;
  const task = db.getTask(guildId);
  // Count wins and losses for the session recap.
  const wasActive = task?.status === 'active';
  const counted = (t) => {
    if (wasActive && t.status !== 'active') db.bumpStat(guildId, t.status === 'won' ? 'tasks_won' : 'tasks_lost');
  };

  if (sub === 'show') {
    if (!task) return interaction.reply(ephemeral('No Dramatic Task running.'));
    const recent = task.rolls.slice(-6).map((r) => `-# R${r.round} ${esc(r.who)} · ${esc(r.label)} ${r.total}: ${r.gained ? `+${r.gained}` : 'no progress'}${r.complication ? ' (♣ complication)' : ''}`);
    return interaction.reply({ content: [taskSummary(task), ...recent].join('\n'), allowedMentions: { parse: [] } });
  }

  if (sub === 'roll') {
    if (!task) return interaction.reply(ephemeral('No Dramatic Task running.'));
    if (task.status !== 'active') return interaction.reply(ephemeral(`The task is already over.\n${taskSummary(task)}`));
    const { char, error } = resolveCharacter(interaction, db, 'write');
    if (error) return interaction.reply(ephemeral(error));
    const complication = hasClub(db, guildId, char.id);
    const extras = [];
    if (task.modifier) extras.push(['task difficulty', task.modifier]);
    if (complication) extras.push(['♣ complication', -2]);
    const res = rollTraitFor(char, o.getString('trait', true), { modifier: o.getInteger('modifier') ?? 0, extras });
    const already = task.rolls.some((r) => r.round === task.round && r.who === char.name);
    const line = applyTaskRoll(task, char.name, res.label, res.r, { complication });
    db.saveTask(guildId, task);
    counted(task);
    const parts = [formatTrait({ who: char.name, label: `${res.label} for "${task.name}"`, r: res.r, note: res.note })];
    if (complication) parts.push('♣ Your Action Card is a Club: **complication!**');
    parts.push(line, taskSummary(task));
    if (already) parts.push('-# You already rolled this round. Extra actions take the usual multi-action penalty: add it with `modifier`.');
    return interaction.reply({ content: parts.join('\n').slice(0, 2000), allowedMentions: { parse: [] } });
  }

  if (!(await requireGm(interaction, db))) return;

  if (sub === 'start') {
    const enc = db.getEncounter(guildId);
    const t = newTask({
      name: o.getString('name', true).trim(),
      need: o.getInteger('tokens') ?? undefined,
      rounds: o.getInteger('rounds') ?? undefined,
      skills: o.getString('skills') ?? '',
      modifier: o.getInteger('modifier') ?? 0,
      encounterRound: enc?.round ?? 0,
    });
    db.saveTask(guildId, t);
    const how = enc
      ? 'Each `/gm init deal` moves the task to its next round. Heroes with a ♣ Club card hit a complication (−2).'
      : 'Move to the next round with `/gm task next` (or run `/gm init start` and `/gm init deal` to use Action Cards: Clubs cause complications).';
    return interaction.reply({
      content: `${taskSummary(t)}\nHeroes roll with \`/task roll\`. Each success is a token, each raise another. A Critical Failure ruins it.\n-# ${how}`,
      allowedMentions: { parse: [] },
    });
  }

  if (!task) return interaction.reply(ephemeral('No Dramatic Task running. Start one with `/gm task start`.'));

  if (sub === 'next') {
    nextTaskRound(task);
    db.saveTask(guildId, task);
    counted(task);
    return interaction.reply({ content: taskSummary(task), allowedMentions: { parse: [] } });
  }

  if (sub === 'tokens') {
    task.tokens = Math.max(0, task.tokens + o.getInteger('change', true));
    if (task.status === 'active' && task.tokens >= task.need) task.status = 'won';
    db.saveTask(guildId, task);
    counted(task);
    return interaction.reply({ content: `🎟️ Tokens adjusted: ${tokenBar(task)}\n${taskSummary(task)}`, allowedMentions: { parse: [] } });
  }

  // end
  db.endTask(guildId);
  return interaction.reply({ content: `🏁 Stopped tracking **${esc(task.name)}** (${tokenBar(task)}).`, allowedMentions: { parse: [] } });
}
