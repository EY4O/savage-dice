// /condition: Distracted, Vulnerable, Stunned, Entangled, Bound, Prone.
import { SlashCommandBuilder } from 'discord.js';
import { CONDITIONS, CONDITION_KEYS, addCondition, removeCondition, stampFrom, conditionText, has } from '../conditions.js';
import { rollTraitFor } from '../actions.js';
import { getTrait, statusLine } from '../swade.js';
import { ephemeral, esc, findNpc, findTarget, formatTrait, gmFlags, isGm } from '../util.js';
import { syncCharacter } from '../sheetsChannel.js';

const conditionChoice = (o, required = true) => o.setName('condition').setDescription('Which condition').setRequired(required)
  .addChoices(...CONDITION_KEYS.map((k) => ({ name: `${CONDITIONS[k].emoji} ${CONDITIONS[k].label}`, value: k })));
const targetOpt = (o) => o.setName('target').setDescription('A character (default: your own)').setAutocomplete(true);
const npcOpt = (o) => o.setName('npc').setDescription('GM: an NPC instead').setAutocomplete(true);

export const data = new SlashCommandBuilder()
  .setName('condition')
  .setDescription('Track Distracted, Vulnerable, Stunned, Entangled, Bound and Prone')
  .addSubcommand((s) => s.setName('add').setDescription('Put a condition on someone')
    .addStringOption(conditionChoice).addStringOption(targetOpt).addStringOption(npcOpt))
  .addSubcommand((s) => s.setName('remove').setDescription('Take a condition off someone')
    .addStringOption(conditionChoice).addStringOption(targetOpt).addStringOption(npcOpt))
  .addSubcommand((s) => s.setName('clear').setDescription('Remove every condition from someone')
    .addStringOption(targetOpt).addStringOption(npcOpt))
  .addSubcommand((s) => s.setName('recover').setDescription('Stunned: roll Vigor at the start of your turn to recover')
    .addStringOption(targetOpt).addStringOption(npcOpt))
  .addSubcommand((s) => s.setName('break-free').setDescription('Entangled or Bound: roll Athletics or Strength to get loose')
    .addStringOption(targetOpt).addStringOption(npcOpt))
  .addSubcommand((s) => s.setName('show').setDescription('Who has which conditions'))
  .addSubcommand((s) => s.setName('rules').setDescription('What each condition does, in plain words'));

/** Find who the command is about, and check the caller may change them. */
function pick(interaction, db) {
  const o = interaction.options;
  if (o.getString('npc')) {
    if (!isGm(interaction, db)) return { error: '🎩 Only the GM can change NPCs.' };
    const npc = findNpc(interaction, db, o.getString('npc'));
    return npc ? { entity: npc, isNpc: true } : { error: 'No NPC by that name.' };
  }
  if (o.getString('target')) {
    const char = findTarget(interaction, db, o.getString('target'));
    if (!char) return { error: 'No character by that name.' };
    if (char.user_id !== interaction.user.id && !isGm(interaction, db)) {
      return { error: "Only the GM can change another player's character." };
    }
    return { entity: char, isNpc: false };
  }
  const own = db.getCharacter(interaction.guildId, interaction.user.id);
  return own ? { entity: own, isNpc: false } : { error: 'You have no active character. Make one with `/sheet create`, or pick a `target`.' };
}

async function save(ctx, picked, fields) {
  const { db, client } = ctx;
  if (picked.isNpc) return db.updateNpc(picked.entity.id, fields);
  const updated = db.updateCharacter(picked.entity.id, fields);
  await syncCharacter(client, db, updated);
  return updated;
}

const who = (e) => `**${esc(e.name)}**`;
const flagsFor = (interaction, db, picked) => (picked.isNpc ? gmFlags(interaction, db) : undefined);

export async function execute(interaction, ctx) {
  const { db } = ctx;
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (sub === 'rules') {
    const lines = CONDITION_KEYS.map((k) => `${CONDITIONS[k].emoji} **${CONDITIONS[k].label}**: ${CONDITIONS[k].text}`);
    lines.push('', '-# Distracted and Vulnerable wear off by themselves if the GM runs turns with `/gm init next` (or at the latest by the next `/gm init deal`). Others stay until removed.');
    return interaction.reply(ephemeral(lines.join('\n')));
  }

  if (sub === 'show') {
    const rows = db.party(guildId).filter((c) => c.conditions.length).map((c) => `• ${who(c)}: ${conditionText(c)}`);
    const enc = db.getEncounter(guildId);
    const inFight = new Set((enc?.combatants ?? []).map((c) => c.key));
    const gm = isGm(interaction, db);
    for (const n of db.listNpcs(guildId)) {
      if (n.conditions.length && (gm || inFight.has(`npc:${n.id}`))) rows.push(`• ${who(n)}: ${conditionText(n)}`);
    }
    return interaction.reply({ content: rows.length ? `🩹 **Conditions**\n${rows.join('\n')}` : 'Nobody has any conditions.', allowedMentions: { parse: [] } });
  }

  const picked = pick(interaction, db);
  if (picked.error) return interaction.reply(ephemeral(picked.error));
  const e = picked.entity;
  const flags = flagsFor(interaction, db, picked);
  const wild = picked.isNpc ? Boolean(e.wild_card) : true;

  if (sub === 'add') {
    const key = interaction.options.getString('condition', true);
    const enc = db.getEncounter(guildId);
    const updated = await save(ctx, picked, { conditions: addCondition(e, key, stampFrom(enc)) });
    const c = CONDITIONS[key];
    const when = c.timed
      ? (enc?.round ? ' Wears off at the end of their next turn.' : ' No fight is running, so remove it with `/condition remove` when it ends.')
      : '';
    return interaction.reply({ content: `${c.emoji} ${who(e)} is **${c.label}**: ${c.text}${when}\n${statusLine(updated, { wildCard: wild })}`, flags, allowedMentions: { parse: [] } });
  }

  if (sub === 'remove') {
    const key = interaction.options.getString('condition', true);
    if (!has(e, key)) return interaction.reply(ephemeral(`${who(e)} isn't ${CONDITIONS[key].label}.`));
    const updated = await save(ctx, picked, { conditions: removeCondition(e, key) });
    return interaction.reply({ content: `✅ ${who(e)} is no longer ${CONDITIONS[key].label}.\n${statusLine(updated, { wildCard: wild })}`, flags, allowedMentions: { parse: [] } });
  }

  if (sub === 'clear') {
    await save(ctx, picked, { conditions: [] });
    return interaction.reply({ content: `✅ ${who(e)} has no conditions now.`, flags, allowedMentions: { parse: [] } });
  }

  if (sub === 'recover') {
    if (!has(e, 'stunned')) return interaction.reply(ephemeral(`${who(e)} isn't Stunned. (Shaken? Use \`/status recover\`.)`));
    const res = rollTraitFor(e, 'Vigor', { wild });
    let out = formatTrait({ who: e.name, label: 'Recover from Stunned (Vigor)', r: res.r, note: res.note });
    if (res.r.success) {
      // Back on their feet, but still Distracted and Vulnerable until the end of their next turn.
      const stamp = stampFrom(db.getEncounter(guildId));
      let list = removeCondition(e, 'stunned');
      list = addCondition({ conditions: list }, 'distracted', stamp);
      list = addCondition({ conditions: list }, 'vulnerable', stamp);
      await save(ctx, picked, { conditions: list });
      out += `\n💫 No longer Stunned, but still 😖 Distracted and 🎯 Vulnerable until the end of their next turn. They can act now.`;
    } else {
      out += '\n💫 Still Stunned: no moving or acting this turn.';
    }
    return interaction.reply({ content: out, flags, allowedMentions: { parse: [] } });
  }

  // break-free: the better of Athletics and Strength
  const held = has(e, 'bound') ? 'bound' : has(e, 'entangled') ? 'entangled' : null;
  if (!held) return interaction.reply(ephemeral(`${who(e)} isn't Entangled or Bound.`));
  const ath = getTrait(e, 'Athletics');
  const str = getTrait(e, 'Strength');
  const use = (ath.unskilled ? ath.die.sides - 2 : ath.die.sides) + ath.die.bonus >= str.die.sides + str.die.bonus ? 'Athletics' : 'Strength';
  const res = rollTraitFor(e, use, { wild });
  let out = formatTrait({ who: e.name, label: `Break free (${use})`, r: res.r, note: res.note });
  if (!res.r.success) {
    out += `\n${CONDITIONS[held].emoji} Still ${CONDITIONS[held].label}.`;
  } else {
    let list = removeCondition({ conditions: removeCondition(e, 'bound') }, 'entangled');
    if (held === 'bound' && res.r.raises === 0) {
      list = addCondition({ conditions: list }, 'entangled', stampFrom(db.getEncounter(guildId)));
      out += '\n🕸️ Wriggles partly loose: Bound becomes Entangled.';
    } else {
      out += '\n🆓 Free!';
    }
    await save(ctx, picked, { conditions: list });
  }
  return interaction.reply({ content: out, flags, allowedMentions: { parse: [] } });
}
