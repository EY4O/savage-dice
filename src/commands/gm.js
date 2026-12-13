// /gm: every GM-only part of the shared commands, in one command players never see.
//   /gm init start · /gm task start · /gm benny give · /gm session end · /gm campaign new · /gm schedule set …
// The subcommands are taken from the original commands (so options stay in one place), and those
// commands are registered without them: players see `/init show`, but not `/init start`.
import * as init from './init.js';
import * as task from './task.js';
import * as session from './session.js';
import * as campaign from './campaign.js';
import * as benny from './benny.js';
import * as schedule from './schedule.js';
import { GM_COMMAND_PERMISSION, ephemeral, esc, gmFlags, requireGm } from '../util.js';
import { endGmTutorial, startGmTutorial } from '../gmTutorial.js';
import { listBackups, makeBackup } from '../backup.js';
import { feedbackLine } from './feedback.js';
import * as voice from '../voice.js';

const SUB_COMMAND = 1;
const SUB_COMMAND_GROUP = 2;

/** Which subcommands of which command move to /gm. */
export const MOVED = {
  init: ['start', 'add', 'remove', 'deal', 'next', 'end'],
  task: ['start', 'next', 'tokens', 'end'],
  session: ['start', 'end'],
  campaign: ['new', 'restore'],
  benny: ['give', 'gm', 'reset'],
  schedule: ['set', 'cancel'],
};
const SOURCES = { init, task, session, campaign, benny, schedule };
const GROUP_DESCRIPTIONS = {
  init: 'Fights: deal the Action Deck, add foes, next turn',
  task: 'Dramatic Tasks: race against the clock',
  session: 'Start and end game sessions',
  campaign: 'Start a new campaign or bring back a hero',
  benny: 'Give Bennies, the GM pool, session reset',
  schedule: 'Set or cancel the next game',
};
const untag = (d) => d.replace(/^GM:\s*/i, '').replace(/^./, (c) => c.toUpperCase());

/** A command's JSON without the parts that moved to /gm (what players see). */
export function withoutGmParts(json) {
  const moved = MOVED[json.name];
  if (!moved) return json;
  return { ...json, options: json.options.filter((o) => !moved.includes(o.name)) };
}

/** Remove a subcommand from a command's JSON (the GM tutorial lives here, not under /tutorial). */
export function withoutSubcommands(json, names) {
  return { ...json, options: json.options.filter((o) => !names.includes(o.name)) };
}

function buildJson() {
  const groups = Object.entries(MOVED).map(([name, subs]) => {
    const source = SOURCES[name].data.toJSON();
    return {
      type: SUB_COMMAND_GROUP,
      name,
      description: GROUP_DESCRIPTIONS[name],
      options: source.options.filter((o) => subs.includes(o.name)).map((o) => ({ ...o, description: untag(o.description) })),
    };
  });
  groups.push({
    type: SUB_COMMAND_GROUP,
    name: 'tutorial',
    description: 'Your private, hands-on tour of the GM tools',
    options: [
      {
        type: SUB_COMMAND, name: 'start', description: 'Start the GM tutorial (about 15 minutes)',
        options: [{
          type: 3, name: 'track', description: 'How much rules explanation (default: new GM)',
          choices: [{ name: 'New GM: explain the rules as we go', value: 'new' }, { name: 'Experienced GM: quick tour of the bot', value: 'quick' }],
        }],
      },
      { type: SUB_COMMAND, name: 'end', description: 'Stop the GM tutorial and tidy up the practice' },
    ],
  });
  return {
    name: 'gm',
    description: 'GM tools: fights, Dramatic Tasks, sessions, Bennies, scheduling (hidden from players)',
    default_member_permissions: String(GM_COMMAND_PERMISSION),
    dm_permission: false,
    options: [
      { type: SUB_COMMAND, name: 'backup', description: 'Save a copy of the bot\'s database now (it also does this daily)' },
      {
        type: SUB_COMMAND, name: 'feedback', description: 'Bug reports and ideas players sent with /feedback',
        options: [{ type: 4, name: 'count', description: 'How many (default 10)', min_value: 1, max_value: 25 }],
      },
      ...groups,
      voice.privateGroup,
    ],
  };
}

let cached;
export const data = { name: 'gm', toJSON: () => (cached ??= buildJson()) };

export async function execute(interaction, ctx) {
  const { db } = ctx;
  if (!(await requireGm(interaction, db))) return;
  const group = interaction.options.getSubcommandGroup(false);
  const sub = interaction.options.getSubcommand();

  if (group === 'tutorial') {
    return sub === 'start'
      ? startGmTutorial(interaction, ctx, interaction.options.getString('track') ?? 'new')
      : endGmTutorial(interaction, ctx);
  }
  if (group === 'private') return sub === 'invite' ? voice.invite(interaction, ctx) : voice.end(interaction, ctx);
  // The original command does the work; it reads the subcommand and options the same way.
  if (group) return SOURCES[group].execute(interaction, ctx);

  if (sub === 'backup') {
    let made;
    try {
      made = makeBackup(db, ctx.dbPath, { kind: 'manual' });
    } catch (err) {
      return interaction.reply(ephemeral(`⚠️ Couldn't make a backup: ${err.message}`));
    }
    const daily = listBackups(ctx.dbPath);
    const newestDaily = daily[0] ? `<t:${Math.floor(daily[0].at / 1000)}:R>` : 'none yet';
    return interaction.reply({
      content: [
        `🗄️ Saved **${made.name}** (${Math.max(1, Math.round(made.size / 1024))} KB) in the bot's \`data/backups\` folder.`,
        `-# Daily backups: ${daily.length} kept, newest ${newestDaily}. The last 5 manual ones are kept too.`,
        '-# To restore one: stop the bot, copy the backup over `data/bot.db`, start the bot.',
      ].join('\n'),
      flags: gmFlags(interaction, db),
    });
  }

  if (sub === 'feedback') {
    const rows = db.listFeedback(interaction.guildId, interaction.options.getInteger('count') ?? 10);
    if (!rows.length) return interaction.reply({ content: '📭 No feedback yet. Players send it with `/feedback`.', flags: gmFlags(interaction, db) });
    const lines = rows.map(feedbackLine);
    let out = `📬 **Latest feedback** (newest first)\n${lines.join('\n')}`;
    if (out.length > 2000) out = `${out.slice(0, 1990)}…`;
    return interaction.reply({ content: out, flags: gmFlags(interaction, db), allowedMentions: { parse: [] } });
  }
  return interaction.reply(ephemeral(`Unknown GM command ${esc(sub)}.`));
}
