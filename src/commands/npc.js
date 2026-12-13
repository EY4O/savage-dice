import {
  SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder,
} from 'discord.js';
import { DiceError } from '../dice.js';
import { ATTRIBUTES, parseDie, dieLabel, findSkillKey, canonicalSkillName, resolveDamage, damageVsToughness, statusLine } from '../swade.js';
import { parseStatBlock } from '../statblock.js';
import { GM_COMMAND_PERMISSION, ephemeral, esc, findNpc, findTarget, formatTrait, gmFlags, gmReply, requireGm } from '../util.js';
import { npcEmbed } from '../sheetEmbed.js';
import { resolveAttack, rollTraitFor, hitChanges } from '../actions.js';
import { syncCharacter } from '../sheetsChannel.js';
import { damageLine } from './attack.js';
import { WILD_CARD_NPC_BENNIES } from './benny.js';
import { ARCHETYPES, generateNpcs } from '../npcGenerator.js';
import { nextIfTurn, soakRow } from '../combatButtons.js';

export const MODAL_ID = 'npc-import';

const npcOpt = (o) => o.setName('npc').setDescription('NPC').setRequired(true).setAutocomplete(true);
const revealOpt = (o) => o.setName('reveal').setDescription('Also post a short result to the table');

// field -> [type, min, max]
const FIELDS = {
  name: ['text'], edges: ['text'], hindrances: ['text'], gear: ['text'], notes: ['text'],
  wild_card: ['bool'],
  agility: ['die'], smarts: ['die'], spirit: ['die'], strength: ['die'], vigor: ['die'],
  pace: ['int', 0, 48], parry: ['int', 0, 30], toughness: ['int', 0, 60], armor: ['int', 0, 40], bennies: ['int', 0, 20],
};

export const data = new SlashCommandBuilder()
  .setName('npc')
  .setDescription('GM: NPC and monster stat blocks, rolled behind the screen')
  .setDefaultMemberPermissions(GM_COMMAND_PERMISSION)
  .addSubcommand((s) => s.setName('import').setDescription('Paste a Savage Worlds stat block'))
  .addSubcommand((s) => s.setName('generate').setDescription('Make a ready-to-use NPC (or a group) on the spot, with a name and a quirk')
    .addStringOption((o) => o.setName('kind').setDescription('What sort').setRequired(true)
      .addChoices(...Object.entries(ARCHETYPES).map(([value, a]) => ({ name: a.label, value }))))
    .addIntegerOption((o) => o.setName('count').setDescription('How many (default 1), e.g. 4 for a gang').setMinValue(1).setMaxValue(10))
    .addBooleanOption((o) => o.setName('wild_card').setDescription('Make them Wild Cards (default: only Captains)'))
    .addStringOption((o) => o.setName('name').setDescription('Name (a group gets numbers: Name 1, Name 2…)').setMaxLength(50)))
  .addSubcommand((s) => s.setName('list').setDescription('List NPCs'))
  .addSubcommand((s) => s.setName('view').setDescription('Show an NPC').addStringOption(npcOpt))
  .addSubcommand((s) => s.setName('attack').setDescription("Attack a character: Fighting vs Parry (Shooting vs 4), damage vs Toughness")
    .addStringOption(npcOpt)
    .addStringOption((o) => o.setName('attack').setDescription('Which attack').setRequired(true).setAutocomplete(true))
    .addStringOption((o) => o.setName('target').setDescription('Character being attacked').setAutocomplete(true))
    .addIntegerOption((o) => o.setName('modifier').setDescription('e.g. -2 range, -4 cover, +1 gang up, +2 Joker').setMinValue(-20).setMaxValue(20))
    .addIntegerOption((o) => o.setName('tn').setDescription("Override the TN (default: target's Parry for melee, 4 for ranged)").setMinValue(-10).setMaxValue(50))
    .addIntegerOption((o) => o.setName('damage_bonus').setDescription('Flat damage bonus, e.g. +2 for a Joker').setMinValue(-10).setMaxValue(20))
    .addBooleanOption((o) => o.setName('apply').setDescription("Apply Shaken/Wounds to the target's sheet"))
    .addBooleanOption(revealOpt))
  .addSubcommand((s) => s.setName('trait').setDescription("Roll an NPC's attribute or skill")
    .addStringOption(npcOpt)
    .addStringOption((o) => o.setName('trait').setDescription('e.g. Notice, Spirit, Stealth').setRequired(true).setAutocomplete(true).setMaxLength(60))
    .addIntegerOption((o) => o.setName('modifier').setDescription('Situational modifier').setMinValue(-20).setMaxValue(20))
    .addIntegerOption((o) => o.setName('tn').setDescription('Target number (default 4), e.g. a player\'s opposed roll').setMinValue(-10).setMaxValue(50))
    .addBooleanOption(revealOpt))
  .addSubcommand((s) => s.setName('damage').setDescription('An NPC takes damage: vs its Toughness, applies Shaken/Wounds')
    .addStringOption(npcOpt)
    .addIntegerOption((o) => o.setName('amount').setDescription('Damage total').setRequired(true).setMinValue(0).setMaxValue(999))
    .addIntegerOption((o) => o.setName('ap').setDescription('Armor Piercing').setMinValue(0).setMaxValue(50))
    .addBooleanOption(revealOpt))
  .addSubcommand((s) => s.setName('reset').setDescription('Clear Shaken, Wounds and Fatigue (and refill Wild Card Bennies)').addStringOption(npcOpt))
  .addSubcommand((s) => s.setName('copy').setDescription('Duplicate an NPC, e.g. Orc → Orc 2')
    .addStringOption(npcOpt)
    .addStringOption((o) => o.setName('new_name').setDescription('Name for the copy').setRequired(true).setMaxLength(64)))
  .addSubcommand((s) => s.setName('set').setDescription('Change one field')
    .addStringOption(npcOpt)
    .addStringOption((o) => o.setName('field').setDescription('Field').setRequired(true).addChoices(...Object.keys(FIELDS).map((k) => ({ name: k, value: k }))))
    .addStringOption((o) => o.setName('value').setDescription('New value (dice like d8, yes/no for wild_card, "-" clears text)').setRequired(true).setMaxLength(1000)))
  .addSubcommand((s) => s.setName('skill').setDescription('Set or remove a skill')
    .addStringOption(npcOpt)
    .addStringOption((o) => o.setName('skill').setDescription('Skill').setRequired(true).setAutocomplete(true).setMaxLength(60))
    .addStringOption((o) => o.setName('die').setDescription('d4–d12+N, or "none"').setRequired(true).setMaxLength(8)))
  .addSubcommand((s) => s.setName('add-attack').setDescription('Add or replace an attack')
    .addStringOption(npcOpt)
    .addStringOption((o) => o.setName('attack_name').setDescription('e.g. Claws').setRequired(true).setMaxLength(50))
    .addStringOption((o) => o.setName('damage').setDescription('e.g. Str+d6 or 2d6').setRequired(true).setMaxLength(40))
    .addStringOption((o) => o.setName('skill').setDescription('Default Fighting').addChoices(
      { name: 'Fighting', value: 'Fighting' }, { name: 'Shooting', value: 'Shooting' }, { name: 'Athletics (thrown)', value: 'Athletics' },
    ))
    .addIntegerOption((o) => o.setName('ap').setDescription('Armor Piercing').setMinValue(0).setMaxValue(50))
    .addStringOption((o) => o.setName('range').setDescription('e.g. 12/24/48').setMaxLength(20)))
  .addSubcommand((s) => s.setName('delete').setDescription('Delete an NPC').addStringOption(npcOpt));

function importModal() {
  return new ModalBuilder()
    .setCustomId(MODAL_ID)
    .setTitle('Import NPC stat block')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('name').setLabel('Name (optional, else the first line)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(64),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('statblock')
          .setLabel('Stat block')
          .setStyle(TextInputStyle.Paragraph)
          .setPlaceholder('★ Orc Chief\nAttributes: Agility d6, …\nSkills: Fighting d10, …\nPace: 6; Parry: 8; Toughness: 11 (3)')
          .setRequired(true)
          .setMaxLength(4000),
      ),
    );
}

/** Modal submit for /npc import. */
export async function handleModal(interaction, { db }) {
  if (!(await requireGm(interaction, db))) return;
  const { npc, found } = parseStatBlock(interaction.fields.getTextInputValue('statblock'), interaction.fields.getTextInputValue('name'));
  npc.bennies = npc.wild_card ? WILD_CARD_NPC_BENNIES : 0;
  const existing = db.getNpc(interaction.guildId, npc.name);
  const saved = existing
    ? db.updateNpc(existing.id, { ...npc, wounds: 0, fatigue: 0, shaken: 0, incapacitated: 0 })
    : db.createNpc(interaction.guildId, npc);
  const missing = ATTRIBUTES.some((a) => !npc[a]) ? '\n⚠️ Some attributes were missing and default to d6; fix them with `/npc set`.' : '';
  await interaction.reply({
    content: `${existing ? '♻️ Updated' : '📥 Imported'} **${esc(saved.name)}**. Found: ${found.join(', ') || 'nothing recognisable'}.${missing}`,
    embeds: [npcEmbed(saved)],
    flags: gmFlags(interaction, db),
  });
}

/**
 * An NPC attacks a hero (or nobody in particular). Returns {error} or
 * {out: the GM's full result, publicLine: what the table may see, soak: {charId, wounds} | null}.
 */
export async function npcAttack({ db, client }, npc, weapon, target, { tn, modifier = 0, damageBonus = 0, apply = false } = {}) {
  const wild = Boolean(npc.wild_card);
  const name = `**${esc(npc.name)}**`;
  let res;
  try {
    res = resolveAttack({ attacker: npc, attackerWild: wild, weapon, defender: target, defenderIsNpc: false, tn, modifier, damageBonus });
  } catch (err) {
    if (err instanceof DiceError) return { error: `⚠️ ${err.message}` };
    throw err;
  }
  const vs = target ? ` → ${esc(target.name)} (${/fighting/i.test(weapon.skill) ? `Parry ${res.def.parry}` : `TN ${res.target}`})` : '';
  let out = `🎩 ${formatTrait({ who: npc.name, label: `${weapon.name}${vs}`, r: res.atk.r, note: res.atk.note })}`;
  let publicLine = `⚔️ ${name} attacks${target ? ` **${esc(target.name)}**` : ''} with ${esc(weapon.name)}: `;
  let soak = null;

  if (!res.dmg) {
    out += '\n🛡️ Miss.';
    publicLine += 'miss!';
  } else {
    out += `\n${damageLine(res.dmg, weapon.ap)}${res.atk.r.raises ? ' (incl. +d6 raise)' : ''}`;
    if (res.hit) {
      out += ` vs Toughness ${res.hit.effective}`;
      const { fields, text } = hitChanges(target, res.hit, true);
      let updated = target;
      if (apply && Object.keys(fields).length) {
        updated = db.updateCharacter(target.id, fields);
        await syncCharacter(client, db, updated);
        out += ` → ${text}\n✍️ Applied: **${esc(target.name)}** ${statusLine(updated)}`;
      } else {
        out += ` → ${text}${Object.keys(fields).length ? ' *(not applied; use apply:True)*' : ''}`;
      }
      publicLine += res.hit.shaken ? `hit! **${esc(target.name)}**: ${text}` : 'hit, but it bounces off!';
      if (res.hit.wounds > 0 && apply && updated.bennies > 0) {
        soak = { charId: target.id, wounds: Math.min(res.hit.wounds, 4) };
        publicLine += `\n-# ${esc(target.name)} can spend a Benny to soak it: the button below, or \`/status soak wounds:${soak.wounds}\``;
      } else if (res.hit.wounds > 0) {
        publicLine += `\n-# ${esc(target.name)} can try \`/status soak wounds:${res.hit.wounds}\``;
      }
    } else {
      publicLine += `hit for **${res.dmg.total}** damage${weapon.ap ? ` (AP ${weapon.ap})` : ''}!`;
    }
  }
  return { out, publicLine, soak };
}

function getNpcOrReply(interaction, db) {
  const npc = findNpc(interaction, db, interaction.options.getString('npc', true));
  if (!npc) interaction.reply(ephemeral('No NPC by that name. `/npc list` shows them all.'));
  return npc;
}

export async function execute(interaction, ctx) {
  const { db, client } = ctx;
  if (!(await requireGm(interaction, db))) return;
  const sub = interaction.options.getSubcommand();
  const o = interaction.options;

  if (sub === 'import') return interaction.showModal(importModal());

  if (sub === 'generate') {
    const kind = o.getString('kind', true);
    const made = generateNpcs(db, interaction.guildId, {
      kind,
      count: o.getInteger('count') ?? 1,
      wildCard: o.getBoolean('wild_card') ?? undefined,
      name: o.getString('name')?.trim() || undefined,
    });
    const names = made.map((n) => `${n.wild_card ? '★ ' : ''}**${esc(n.name)}**`).join(', ');
    return interaction.reply({
      content: `🎲 Made ${made.length > 1 ? `${made.length} NPCs` : 'an NPC'}: ${names}.\n-# Add them to a fight with \`/gm init add\`. Change anything with \`/npc set\`.`.slice(0, 2000),
      embeds: [npcEmbed(made[0])],
      flags: gmFlags(interaction, db),
      allowedMentions: { parse: [] },
    });
  }

  if (sub === 'list') {
    const npcs = db.listNpcs(interaction.guildId);
    if (!npcs.length) return interaction.reply(ephemeral('No NPCs yet. Paste one with `/npc import`.'));
    const lines = npcs.map((n) => `${n.wild_card ? '★' : '•'} **${esc(n.name)}** · Parry ${n.parry} · Toughness ${n.toughness}${n.armor ? ` (${n.armor})` : ''} · ${statusLine(n, { wildCard: Boolean(n.wild_card) })}`);
    return interaction.reply({ content: lines.join('\n').slice(0, 2000), flags: gmFlags(interaction, db) });
  }

  const npc = getNpcOrReply(interaction, db);
  if (!npc) return;
  const name = `**${esc(npc.name)}**`;
  const wild = Boolean(npc.wild_card);

  switch (sub) {
    case 'view':
      return interaction.reply({ embeds: [npcEmbed(npc)], flags: gmFlags(interaction, db) });

    case 'attack': {
      const wanted = o.getString('attack', true).toLowerCase();
      const weapon = npc.attacks.find((a) => a.name.toLowerCase() === wanted);
      if (!weapon) return interaction.reply(ephemeral(`${name} has no attack called that. Add one with \`/npc add-attack\`.`));
      const target = o.getString('target') ? findTarget(interaction, db, o.getString('target')) : null;
      if (o.getString('target') && !target) return interaction.reply(ephemeral('No character by that name.'));

      const r = await npcAttack(ctx, npc, weapon, target, {
        tn: o.getInteger('tn') ?? undefined, modifier: o.getInteger('modifier') ?? 0,
        damageBonus: o.getInteger('damage_bonus') ?? 0, apply: o.getBoolean('apply') ?? false,
      });
      if (r.error) return interaction.reply(ephemeral(r.error));
      // The GM's own result gets a Next turn button if it's this NPC's turn; the public line a Soak button.
      await interaction.reply({ content: r.out.slice(0, 2000), components: nextIfTurn(db, interaction.guildId, `npc:${npc.id}`), flags: gmFlags(interaction, db), allowedMentions: { parse: [] } });
      if (o.getBoolean('reveal')) await interaction.followUp({ content: r.publicLine.slice(0, 2000), components: r.soak ? [soakRow(r.soak)] : [], allowedMentions: { parse: [] } });
      return;
    }

    case 'trait': {
      const { label, r, note } = rollTraitFor(npc, o.getString('trait', true), {
        modifier: o.getInteger('modifier') ?? 0, tn: o.getInteger('tn') ?? 4, wild,
      });
      return gmReply(interaction, db, `🎩 ${formatTrait({ who: npc.name, label, r, note })}`,
        `🎲 ${name} rolls ${esc(label.replace(' (unskilled)', ''))}: ${r.critFail ? 'critical failure!' : r.success ? `success${r.raises ? ` with ${r.raises} raise(s)` : ''}` : 'failure'}`);
    }

    case 'damage': {
      const amount = o.getInteger('amount', true);
      const hit = damageVsToughness(amount, npc.toughness, npc.armor, o.getInteger('ap') ?? 0);
      const { fields, text } = hitChanges(npc, hit, wild);
      const updated = Object.keys(fields).length ? db.updateNpc(npc.id, fields) : npc;
      return gmReply(interaction, db,
        `🎩 ${name} takes **${amount}** vs Toughness ${hit.effective} → ${text}\n${statusLine(updated, { wildCard: wild })}`,
        `💥 ${name}: ${text}`);
    }

    case 'reset': {
      const updated = db.updateNpc(npc.id, { wounds: 0, fatigue: 0, shaken: 0, incapacitated: 0, bennies: wild ? WILD_CARD_NPC_BENNIES : 0 });
      return interaction.reply({ content: `♻️ ${name} is fresh: ${statusLine(updated, { wildCard: wild })}`, flags: gmFlags(interaction, db) });
    }

    case 'copy': {
      const newName = o.getString('new_name', true).trim();
      if (db.getNpc(interaction.guildId, newName)) return interaction.reply(ephemeral('An NPC with that name already exists.'));
      const { id, guild_id, updated_at, ...rest } = npc;
      const copy = db.createNpc(interaction.guildId, { ...rest, name: newName, wounds: 0, fatigue: 0, shaken: 0, incapacitated: 0 });
      return interaction.reply({ content: `📄 Copied ${name} → **${esc(copy.name)}**`, flags: gmFlags(interaction, db) });
    }

    case 'set': {
      const field = o.getString('field', true);
      const raw = o.getString('value', true).trim();
      const [type, min, max] = FIELDS[field];
      let value;
      if (type === 'text') {
        if (field === 'name' && (!raw || raw === '-')) return interaction.reply(ephemeral('Name cannot be empty.'));
        value = raw === '-' ? '' : raw;
      } else if (type === 'bool') {
        value = /^(y|yes|true|1|wc|wild)/i.test(raw) ? 1 : 0;
      } else if (type === 'die') {
        const die = parseDie(raw);
        if (!die) return interaction.reply(ephemeral('Give a die like d6, d8 or d12+1.'));
        value = dieLabel(die);
      } else {
        if (!/^-?\d+$/.test(raw)) return interaction.reply(ephemeral(`\`${field}\` needs a whole number.`));
        value = Number(raw);
        if (value < min || value > max) return interaction.reply(ephemeral(`\`${field}\` must be between ${min} and ${max}.`));
      }
      try {
        db.updateNpc(npc.id, { [field]: value });
      } catch (err) {
        if (/UNIQUE/.test(err.message)) return interaction.reply(ephemeral('An NPC with that name already exists.'));
        throw err;
      }
      return interaction.reply({ content: `✏️ ${name}: ${field} → ${esc(String(value === '' ? '(cleared)' : value))}`, flags: gmFlags(interaction, db) });
    }

    case 'skill': {
      const skillName = o.getString('skill', true).trim();
      const raw = o.getString('die', true).trim();
      const skills = { ...npc.skills };
      const existing = findSkillKey(skills, skillName);
      if (/^(none|remove|-|0)$/i.test(raw)) {
        if (existing) delete skills[existing];
      } else {
        const die = parseDie(raw);
        if (!die) return interaction.reply(ephemeral('Give a die like d6 or d12+1, or "none".'));
        skills[existing ?? canonicalSkillName(skillName)] = dieLabel(die);
      }
      db.updateNpc(npc.id, { skills });
      return interaction.reply({ content: `✏️ ${name}: ${esc(skillName)} → ${esc(raw)}`, flags: gmFlags(interaction, db) });
    }

    case 'add-attack': {
      const damage = o.getString('damage', true).replace(/\s+/g, '');
      try {
        resolveDamage(damage, npc.strength);
      } catch (err) {
        return interaction.reply(ephemeral(`⚠️ ${err.message}`));
      }
      const atk = { name: o.getString('attack_name', true).trim(), skill: o.getString('skill') ?? 'Fighting', damage, ap: o.getInteger('ap') ?? 0 };
      if (o.getString('range')) atk.range = o.getString('range').trim();
      const attacks = npc.attacks.filter((a) => a.name.toLowerCase() !== atk.name.toLowerCase());
      attacks.push(atk);
      db.updateNpc(npc.id, { attacks });
      return interaction.reply({ content: `⚔️ ${name} can now use **${esc(atk.name)}** (${atk.skill}, ${esc(damage)}).`, flags: gmFlags(interaction, db) });
    }

    case 'delete':
      db.deleteNpc(npc.id);
      return interaction.reply({ content: `🗑️ Deleted ${name}.`, flags: gmFlags(interaction, db) });

    default:
      return interaction.reply(ephemeral('Unknown subcommand.'));
  }
}
