// Dramatic Tasks: the heroes race the clock, collecting Task Tokens before the rounds run out.
//   • Each success on a task roll earns 1 token, and each raise 1 more.
//   • A Critical Failure on a task roll ruins the task.
//   • A hero whose Action Card is a Club this round hits a complication: −2 to the roll.
// How many tokens and rounds is the GM's call (we default to 4 tokens in 3 rounds).
import { esc } from './util.js';

export const DEFAULT_NEED = 4;
export const DEFAULT_ROUNDS = 3;

export function newTask({ name, need = DEFAULT_NEED, rounds = DEFAULT_ROUNDS, skills = '', modifier = 0, encounterRound = 0 }) {
  return {
    name, need, rounds, skills, modifier,
    round: 1,
    // Encounter round that counts as task round 1 (null until a deal happens if no fight is running).
    base: encounterRound > 0 ? encounterRound : null,
    tokens: 0,
    rolls: [],
    status: 'active', // 'active' | 'won' | 'lost'
    why: '',
  };
}

export function tokenBar(task) {
  const filled = Math.min(task.tokens, task.need);
  return `${'🟩'.repeat(filled)}${'⬜'.repeat(Math.max(0, task.need - filled))} ${task.tokens}/${task.need}`;
}

export function taskSummary(task) {
  const head = `⏳ **Dramatic Task: ${esc(task.name)}**`;
  if (task.status === 'won') return `${head}\n🎉 **Done!** ${tokenBar(task)}`;
  if (task.status === 'lost') return `${head}\n💥 **Failed**: ${task.why}. ${tokenBar(task)}`;
  const left = task.rounds - task.round;
  const skills = task.skills ? `\nSkills: ${esc(task.skills)}` : '';
  const mod = task.modifier ? ` · everyone rolls at ${task.modifier > 0 ? '+' : ''}${task.modifier}` : '';
  return `${head}${skills}\nRound **${task.round}** of ${task.rounds}${left === 0 ? ' (last round!)' : ''} · ${tokenBar(task)}${mod}`;
}

/** Record a task roll. r: a traitRoll result. Returns the line to show. */
export function applyTaskRoll(task, who, label, r, { complication = false } = {}) {
  const gained = r.critFail ? 0 : r.success ? 1 + r.raises : 0;
  task.tokens += gained;
  task.rolls.push({ who, label, total: r.total, gained, round: task.round, complication });
  let line;
  if (r.critFail) {
    task.status = 'lost';
    task.why = `${who} rolled a Critical Failure`;
    line = '💥 **Critical Failure!** The task is ruined.';
  } else if (gained) {
    line = `✅ +${gained} token${gained > 1 ? 's' : ''}.`;
  } else {
    line = complication ? '❌ No progress, and the complication bites: the GM says what goes wrong.' : '❌ No progress.';
  }
  if (task.status === 'active' && task.tokens >= task.need) {
    task.status = 'won';
    line += ' 🎉 **Task complete!**';
  }
  return line;
}

/** Move to the next round; fails the task if time ran out. */
export function nextTaskRound(task) {
  if (task.status !== 'active') return;
  task.round += 1;
  if (task.round > task.rounds) {
    task.round = task.rounds;
    task.status = 'lost';
    task.why = 'time ran out';
  }
}

/** /gm init deal moved the fight to encounterRound: keep the task's round in step. Returns a line or ''. */
export function advanceTaskRound(db, guildId, encounterRound) {
  const task = db.getTask(guildId);
  if (!task || task.status !== 'active') return '';
  if (task.base == null) task.base = encounterRound; // first deal since the task started: that's round 1
  while (task.status === 'active' && task.round < encounterRound - task.base + 1) nextTaskRound(task);
  db.saveTask(guildId, task);
  if (task.status === 'lost') db.bumpStat(guildId, 'tasks_lost');
  return taskSummary(task);
}
