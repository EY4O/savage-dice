// /prep (GM only, hidden from players): a campaign prepared ahead, with Claude or ChatGPT or by hand.
//   /prep prompt  sends the prompt to paste into the AI (with the GM's idea in it)
//   /prep import  loads the JSON file it writes back: NPCs with stats, and the scenes in order
//   /prep show    the plan, scene by scene, with ◀ ▶ buttons (GM eyes only outside #dm-screen)
// Its own command rather than part of /gm, which is close to Discord's size limit.
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { LIMITS, importPack, readPack } from './campaignPack.js';
import { campaignPrompt } from './campaignPrompt.js';
import { GM_COMMAND_PERMISSION, ephemeral, esc, gmFlags, isGm, requireGm } from './util.js';

export const PREFIX = 'pp:';
const GOLD = 0xc9a227;

const JSON_DATA = {
  name: 'prep',
  description: 'GM: a campaign prepared ahead (with Claude, ChatGPT or by hand): NPCs and scenes',
  default_member_permissions: String(GM_COMMAND_PERMISSION),
  dm_permission: false,
  options: [
    {
      type: 1, name: 'prompt', description: 'Prompt for Claude or ChatGPT to write a campaign file',
      options: [
        { type: 3, name: 'idea', description: 'Setting, tone, what the heroes do', max_length: 1000 },
        { type: 4, name: 'sessions', description: 'How many sessions', min_value: 1, max_value: 30 },
        { type: 4, name: 'players', description: 'How many heroes', min_value: 1, max_value: 10 },
      ],
    },
    {
      type: 1, name: 'import', description: 'Load a campaign file: NPCs and scenes',
      options: [
        { type: 11, name: 'file', description: 'The .json file the AI wrote', required: true },
        { type: 5, name: 'replace', description: 'Overwrite NPCs with the same name' },
      ],
    },
    {
      type: 1, name: 'show', description: 'The plan: scenes, who\'s in them, loot',
      options: [{ type: 4, name: 'scene', description: 'Which scene (default: overview)', min_value: 1, max_value: LIMITS.scenes }],
    },
  ],
};
export const data = { name: 'prep', toJSON: () => JSON_DATA };

// ---- views ----

function npcLine(db, guildId, name) {
  const n = db.getNpc(guildId, name);
  if (!n) return `• ${esc(name)} *(not in the NPC list)*`;
  const attacks = (n.attacks ?? []).map((a) => `${esc(a.name)} ${a.damage}`).join(', ');
  return `• **${esc(n.name)}**${n.wild_card ? ' 🃏' : ''}: Parry ${n.parry}, Toughness ${n.toughness}${n.armor ? ` (${n.armor})` : ''}${attacks ? ` · ${attacks}` : ''}`;
}

const nav = (n, total) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}s:${n - 1}`).setLabel('◀ Previous').setStyle(ButtonStyle.Secondary).setDisabled(n <= 1),
  new ButtonBuilder().setCustomId(`${PREFIX}s:0`).setLabel('📋 Overview').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId(`${PREFIX}s:${n + 1}`).setLabel('Next ▶').setStyle(ButtonStyle.Primary).setDisabled(n >= total),
);

/** n = 0: the overview; 1…: a scene. */
export function prepView(db, guildId, n = 0) {
  const prep = db.getPrep(guildId);
  if (!prep) {
    return { content: '📭 No campaign plan yet. `/prep prompt` gets the prompt for Claude or ChatGPT; `/prep import` loads what it writes.', embeds: [], components: [] };
  }
  const total = prep.scenes.length;
  if (!n || n > total) {
    const scenes = prep.scenes.map((s, i) => `**${i + 1}.** ${esc(s.title)}${s.npcs.length ? ` · ${s.npcs.map(esc).join(', ')}` : ''}`);
    let list = scenes.join('\n');
    if (list.length > 3500) list = `${list.slice(0, 3490)}…`;
    const embed = new EmbedBuilder().setColor(GOLD).setTitle(`📖 ${prep.name}`)
      .setDescription([prep.pitch ? `*${esc(prep.pitch)}*` : '', '', list || 'No scenes.'].join('\n').trim())
      .setFooter({ text: `${total} scene${total === 1 ? '' : 's'} · NPCs are in /npc list · pick a scene with the buttons or /prep show scene:` });
    return { content: '', embeds: [embed], components: total ? [nav(0, total)] : [] };
  }
  const s = prep.scenes[n - 1];
  const fields = [];
  if (s.gm_notes) fields.push({ name: '🤫 GM notes', value: esc(s.gm_notes).slice(0, 1024) });
  if (s.npcs.length) fields.push({ name: '👥 Who\'s here', value: s.npcs.map((who) => npcLine(db, guildId, who)).join('\n').slice(0, 1024) });
  if (s.loot.length) fields.push({ name: '💰 Loot', value: `${s.loot.map((l) => `• ${esc(l)}`).join('\n')}\n-# Hand it out with \`/gear add player:@someone\``.slice(0, 1024) });
  const embed = new EmbedBuilder().setColor(GOLD)
    .setTitle(`🎬 Scene ${n} of ${total}: ${s.title}`.slice(0, 256))
    .setDescription(esc(s.summary || ' ').slice(0, 4000))
    .addFields(fields)
    .setFooter({ text: `${prep.name} · a fight? /gm init start, then add these NPCs with the menu` });
  return { content: '', embeds: [embed], components: [nav(n, total)] };
}

// ---- commands ----

async function prompt(interaction, { db }) {
  const o = interaction.options;
  const text = campaignPrompt({ idea: o.getString('idea') ?? '', sessions: o.getInteger('sessions'), players: o.getInteger('players') });
  return interaction.reply({
    content: [
      '📝 **Prepare a campaign with Claude or ChatGPT**',
      '**1.** Open Claude or ChatGPT and attach this file (or paste what\'s in it).' + (o.getString('idea') ? '' : ' Put your idea where it says *THE CAMPAIGN*, or run this again with `idea:`.'),
      '**2.** Read what it writes and ask for changes until you like it.',
      '**3.** Save its JSON as a file (e.g. `campaign.json`), then `/prep import file:` and attach it.',
      '-# Nothing is saved until the file checks out. Importing again replaces the scenes; NPCs with the same name are kept unless you say `replace:True`.',
    ].join('\n'),
    files: [new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: 'savage-dice-campaign-prompt.txt' })],
    flags: gmFlags(interaction, db),
  });
}

async function readAttachment(file) {
  if (file.size > LIMITS.bytes) throw new Error(`That file is ${Math.round(file.size / 1024)} KB; the most is ${LIMITS.bytes / 1024} KB.`);
  const res = await fetch(file.url);
  if (!res.ok) throw new Error(`Couldn't download the file (${res.status}).`);
  return res.text();
}

function bullets(items, max) {
  const shown = items.slice(0, max).map((x) => `• ${esc(x)}`);
  if (items.length > max) shown.push(`…and ${items.length - max} more`);
  return shown.join('\n');
}

async function importFile(interaction, { db }) {
  const file = interaction.options.getAttachment('file', true);
  await interaction.deferReply({ flags: gmFlags(interaction, db) });
  let text;
  try {
    text = await readAttachment(file);
  } catch (err) {
    return interaction.editReply(`⚠️ ${err.message}`);
  }
  const { pack, errors, warnings } = readPack(text);
  if (!pack) {
    return interaction.editReply({
      content: [
        `⚠️ **I couldn't import ${esc(file.name)}.** Nothing was changed. Fix these (or paste them to the AI and ask it to fix the JSON):`,
        bullets(errors, 15),
      ].join('\n').slice(0, 2000),
      allowedMentions: { parse: [] },
    });
  }
  const result = importPack(db, interaction.guildId, pack, { replace: interaction.options.getBoolean('replace') ?? false, by: interaction.user.id });
  const lines = [
    `📖 **Imported "${esc(pack.name)}"**: ${pack.scenes.length} scene${pack.scenes.length === 1 ? '' : 's'}.`,
    `👥 NPCs: ${result.made.length} new${result.replaced.length ? `, ${result.replaced.length} overwritten` : ''}${result.kept.length ? `, ${result.kept.length} already here and kept (${result.kept.slice(0, 5).map(esc).join(', ')}${result.kept.length > 5 ? '…' : ''}; \`replace:True\` overwrites them)` : ''}.`,
  ];
  if (warnings.length) lines.push('', '**Worth a look:**', bullets(warnings, 8));
  lines.push('', 'Next: `/prep show` for the plan, scene by scene. NPCs are in `/npc list`, ready for `/gm init add`.');
  return interaction.editReply({ content: lines.join('\n').slice(0, 2000), allowedMentions: { parse: [] } });
}

export async function execute(interaction, ctx) {
  if (!(await requireGm(interaction, ctx.db))) return;
  const sub = interaction.options.getSubcommand();
  if (sub === 'prompt') return prompt(interaction, ctx);
  if (sub === 'import') return importFile(interaction, ctx);
  const view = prepView(ctx.db, interaction.guildId, interaction.options.getInteger('scene') ?? 0);
  return interaction.reply({ ...view, flags: gmFlags(interaction, ctx.db), allowedMentions: { parse: [] } });
}

export async function handleComponent(interaction, { db }) {
  if (!isGm(interaction, db)) return interaction.reply(ephemeral('Only a GM can look through the campaign plan.'));
  const n = Number(interaction.customId.split(':')[2]) || 0;
  return interaction.update(prepView(db, interaction.guildId, Math.max(0, n)));
}
