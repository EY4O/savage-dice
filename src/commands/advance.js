// /advance: spend an Advance and keep a log of what each one bought. Each choice updates
// the sheet and can be undone. Rules checks only warn: the GM has the final say.
//
// The five SWADE choices: a new Edge · raise one skill at or above its attribute ·
// raise two skills below their attributes (new skills start at d4) · raise an attribute
// (once per Rank) · remove a Minor Hindrance or turn a Major one Minor.
import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { ATTRIBUTES, ATTRIBUTE_NAMES, SKILLS, parseDie, dieLabel, findSkillKey, canonicalSkillName, rank } from '../swade.js';
import { EDGES, findEdge, searchEdges, hasEdge } from '../edgeinfo.js';
import { EPHEMERAL, ephemeral, esc, resolveCharacter } from '../util.js';
import { syncCharacter } from '../sheetsChannel.js';

const RANK_ORDER = ['Novice', 'Seasoned', 'Veteran', 'Heroic', 'Legendary'];
const nameOpt = (o) => o.setName('name').setDescription('Which of your characters (default: active one)').setAutocomplete(true);
const playerOpt = (o) => o.setName('player').setDescription("GM: another player's character");

export const data = new SlashCommandBuilder()
  .setName('advance')
  .setDescription('Spend an Advance (new Edge, better skills or attributes) and keep a log')
  .addSubcommand((s) => s.setName('edge').setDescription('Take a new Edge')
    .addStringOption((o) => o.setName('edge').setDescription('The Edge').setRequired(true).setAutocomplete(true).setMaxLength(60))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('skills').setDescription('Raise one skill (at/above its attribute) or two (below it). New skills start at d4')
    .addStringOption((o) => o.setName('skill').setDescription('Skill to raise or learn').setRequired(true).setAutocomplete(true))
    .addStringOption((o) => o.setName('second').setDescription('A second skill (only if both are below their attribute)').setAutocomplete(true))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('attribute').setDescription('Raise an attribute one die type (once per Rank)')
    .addStringOption((o) => o.setName('attribute').setDescription('Which').setRequired(true)
      .addChoices(...ATTRIBUTES.map((a) => ({ name: ATTRIBUTE_NAMES[a], value: a }))))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('hindrance').setDescription('Remove a Minor Hindrance, or make a Major one Minor')
    .addStringOption((o) => o.setName('change').setDescription('e.g. "removed Cautious" or "Loyal: Major to Minor"').setRequired(true).setMaxLength(100))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('log').setDescription('Every advance a character has taken')
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('undo').setDescription('Take back the last advance')
    .addStringOption(nameOpt).addUserOption(playerOpt));

/** d6 -> d8; d12 can't go higher this way. */
function stepUp(dieText) {
  const d = parseDie(dieText) ?? { sides: 4, bonus: 0 };
  if (d.sides >= 12) return null;
  return dieLabel({ sides: d.sides + 2, bonus: d.bonus });
}
const dieSize = (t) => { const d = parseDie(t); return d ? d.sides + d.bonus : 0; };

/** Is the skill below its linked attribute? Unknown (setting) skills count as Smarts. */
function belowAttribute(char, skillName, dieText) {
  const attr = SKILLS[canonicalSkillName(skillName)] ?? 'smarts';
  return dieSize(dieText) < dieSize(char[attr]);
}

/** Save an advance: apply the sheet changes, log it with what to restore on undo. */
async function commit(interaction, ctx, char, kind, detail, changes, warnings) {
  const { db, client } = ctx;
  const n = char.advances + 1;
  const takenAt = rank(char.advances);
  const undo = Object.fromEntries(Object.keys(changes).map((k) => [k, char[k]]));
  const entry = { n, rank: takenAt, kind, detail, undo, at: new Date().toISOString().slice(0, 10) };
  const updated = db.updateCharacter(char.id, { ...changes, advances: n, advance_log: [...char.advance_log, entry] });
  await syncCharacter(client, db, updated);
  db.bumpStat(char.guild_id, 'advances');
  const lines = [`🎓 **${esc(char.name)}** takes advance **#${n}** (${takenAt}): ${detail}`];
  const now = rank(n);
  if (now !== takenAt) lines.push(`🎉 **Rank up! ${esc(char.name)} is now ${now}.**`);
  for (const w of warnings) lines.push(`-# ⚠️ ${w}`);
  lines.push('-# Changed your mind? `/advance undo`.');
  return interaction.reply({ content: lines.join('\n'), allowedMentions: { parse: [] } });
}

export async function execute(interaction, ctx) {
  const { db, client } = ctx;
  const o = interaction.options;
  const sub = o.getSubcommand();
  const { char, error } = resolveCharacter(interaction, db, sub === 'log' ? 'read' : 'write');
  if (error) return interaction.reply(ephemeral(error));
  const currentRank = rank(char.advances);

  if (sub === 'log') {
    const embed = new EmbedBuilder()
      .setTitle(`🎓 ${char.name}: ${currentRank}, ${char.advances} advance${char.advances === 1 ? '' : 's'}`)
      .setColor(0x3ba55d)
      .setDescription(char.advance_log.length
        ? char.advance_log.map((a) => `**#${a.n}** (${a.rank}) ${a.detail} · ${a.at}`).join('\n').slice(0, 4096)
        : 'No advances logged yet. Take one with `/advance edge`, `skills`, `attribute` or `hindrance`.');
    const toNext = 4 - (char.advances % 4);
    if (char.advances < 16) embed.setFooter({ text: `${toNext} more advance${toNext === 1 ? '' : 's'} to ${RANK_ORDER[RANK_ORDER.indexOf(currentRank) + 1]}` });
    return interaction.reply({ embeds: [embed], flags: EPHEMERAL });
  }

  if (sub === 'undo') {
    const last = char.advance_log.at(-1);
    if (!last) return interaction.reply(ephemeral(`**${esc(char.name)}** has no logged advances to undo.`));
    const updated = db.updateCharacter(char.id, { ...last.undo, advances: Math.max(0, char.advances - 1), advance_log: char.advance_log.slice(0, -1) });
    await syncCharacter(client, db, updated);
    return interaction.reply({ content: `↩️ Undid advance #${last.n} for **${esc(char.name)}**: ${last.detail}`, allowedMentions: { parse: [] } });
  }

  const warnings = [];

  if (sub === 'edge') {
    const typed = o.getString('edge', true).trim();
    const edge = findEdge(typed);
    const name = edge?.name ?? typed;
    if (hasEdge(char.edges, name)) return interaction.reply(ephemeral(`**${esc(char.name)}** already has ${esc(name)}.`));
    if (edge) {
      if (RANK_ORDER.indexOf(edge.rank) > RANK_ORDER.indexOf(currentRank)) warnings.push(`${edge.name} needs ${edge.rank}; ${esc(char.name)} is ${currentRank}.`);
      if (edge.reqs !== '—') warnings.push(`Check the requirements: ${edge.reqs}.`);
    } else {
      warnings.push(`"${esc(typed)}" isn't a core Edge I know. Fine if it's from your setting.`);
    }
    const edges = char.edges.trim() ? `${char.edges.trim()}, ${name}` : name;
    return commit(interaction, ctx, char, 'edge', `new Edge **${esc(name)}**`, { edges }, warnings);
  }

  if (sub === 'attribute') {
    const attr = o.getString('attribute', true);
    const next = stepUp(char[attr]);
    if (!next) return interaction.reply(ephemeral(`${ATTRIBUTE_NAMES[attr]} is already d12. Legendary Edges like Professional go higher.`));
    if (char.advance_log.some((a) => a.kind === 'attribute' && a.rank === currentRank)) {
      warnings.push(`An attribute was already raised at ${currentRank}. Normally that's once per Rank.`);
    }
    return commit(interaction, ctx, char, 'attribute', `${ATTRIBUTE_NAMES[attr]} ${char[attr]} → **${next}**`, { [attr]: next }, warnings);
  }

  if (sub === 'hindrance') {
    return commit(interaction, ctx, char, 'hindrance', esc(o.getString('change', true)), {}, ['Update the Hindrance text with `/sheet set` too.']);
  }

  // skills
  const picks = [o.getString('skill', true), o.getString('second')].filter(Boolean).map((s) => s.trim());
  if (picks.length === 2 && picks[0].toLowerCase() === picks[1].toLowerCase()) return interaction.reply(ephemeral('Pick two different skills.'));
  const skills = { ...char.skills };
  const parts = [];
  for (const pick of picks) {
    const key = findSkillKey(skills, pick);
    if (!key) {
      const name = canonicalSkillName(pick);
      skills[name] = 'd4';
      parts.push(`learned **${esc(name)} d4**`);
      if (picks.length === 1) warnings.push('A new skill alone is normally half an advance: pair it with `second`.');
      continue;
    }
    const next = stepUp(skills[key]);
    if (!next) return interaction.reply(ephemeral(`${esc(key)} is already d12.`));
    const below = belowAttribute(char, key, skills[key]);
    if (picks.length === 1 && below) warnings.push(`${key} is below its attribute, so normally you'd raise it together with a \`second\` skill.`);
    if (picks.length === 2 && !below) warnings.push(`${key} is at or above its attribute, so normally it takes a whole advance on its own.`);
    skills[key] = next;
    parts.push(`${esc(key)} ${char.skills[key]} → **${next}**`);
  }
  return commit(interaction, ctx, char, 'skills', parts.join(', '), { skills }, warnings);
}

/** Autocomplete for edge, skill, second and name. */
export async function autocompleteAdvance(interaction, db, fallback) {
  const focused = interaction.options.getFocused(true);
  const typed = String(focused.value ?? '').toLowerCase();
  if (focused.name === 'edge') {
    return interaction.respond(searchEdges(typed).slice(0, 25).map((n) => ({ name: `${n} (${EDGES[n].rank}): ${EDGES[n].text}`.slice(0, 100), value: n })));
  }
  if (focused.name === 'skill' || focused.name === 'second') {
    const char = db.getCharacter(interaction.guildId, interaction.user.id, interaction.options.get('name')?.value || undefined);
    const own = Object.entries(char?.skills ?? {}).map(([k, v]) => ({ name: `${k} ${v} → ${stepUp(v) ?? 'max'}`, value: k }));
    const known = new Set(own.map((s) => s.value.toLowerCase()));
    const fresh = Object.keys(SKILLS).filter((k) => !known.has(k.toLowerCase())).map((k) => ({ name: `${k} (new, d4)`, value: k }));
    let list = [...own, ...fresh].filter((c) => c.name.toLowerCase().includes(typed));
    if (typed && !list.some((c) => c.value.toLowerCase() === typed)) list.unshift({ name: String(focused.value), value: String(focused.value) });
    return interaction.respond(list.slice(0, 25).map((c) => ({ name: c.name.slice(0, 100), value: c.value.slice(0, 100) })));
  }
  return fallback(interaction, db);
}
