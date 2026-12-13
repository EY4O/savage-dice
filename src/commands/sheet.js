import { ActionRowBuilder, ModalBuilder, SlashCommandBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { removeRoom } from '../rooms.js';
import { ATTRIBUTES, ATTRIBUTE_NAMES, DIE_CHOICES, parseDie, dieLabel, parseSkillText, findSkillKey, canonicalSkillName, rank } from '../swade.js';
import { resolveDamage } from '../swade.js';
import { EPHEMERAL, ephemeral, esc, isGm, resolveCharacter } from '../util.js';
import { sheetEmbed } from '../sheetEmbed.js';
import { sheetWithButtons } from '../rollPanel.js';
import { syncCharacter, removeCharacterSummary } from '../sheetsChannel.js';

const DIES = DIE_CHOICES.map((d) => ({ name: d, value: d }));
const nameOpt = (required, desc = 'Character name (default: your active one)') => (o) =>
  o.setName('name').setDescription(desc).setRequired(required).setAutocomplete(true);
const playerOpt = (o) => o.setName('player').setDescription("GM only: another player's character");

// Field -> [type, min, max]
const FIELDS = {
  name: ['text'], concept: ['text'], edges: ['text'], hindrances: ['text'], gear: ['text'], notes: ['text'],
  agility: ['die'], smarts: ['die'], spirit: ['die'], strength: ['die'], vigor: ['die'],
  advances: ['int', 0, 60], pace: ['int', 0, 24], parry_bonus: ['int', -5, 10], armor: ['int', 0, 30], size: ['int', -4, 20],
  bennies: ['int', 0, 20], power_points: ['int', 0, 200], max_pp: ['int', 0, 200], wounds: ['int', 0, 3], fatigue: ['int', 0, 2],
};

export const data = new SlashCommandBuilder()
  .setName('sheet')
  .setDescription('Create and manage Savage Worlds character sheets')
  .addSubcommand((s) => {
    s.setName('create')
      .setDescription('Create a character (attributes start at d4)')
      .addStringOption((o) => o.setName('name').setDescription('Character name').setRequired(true).setMaxLength(64))
      .addStringOption((o) => o.setName('concept').setDescription('e.g. Grizzled gunslinger').setMaxLength(100));
    for (const a of ATTRIBUTES) s.addStringOption((o) => o.setName(a).setDescription(ATTRIBUTE_NAMES[a]).addChoices(...DIES));
    return s
      .addStringOption((o) => o.setName('skills').setDescription('e.g. Fighting d8, Shooting d6, Notice d6 (core skills start at d4)').setMaxLength(600))
      .addStringOption((o) => o.setName('edges').setDescription('Comma separated').setMaxLength(600))
      .addStringOption((o) => o.setName('hindrances').setDescription('Comma separated, e.g. Loyal, Stubborn, Wanted (Major)').setMaxLength(600))
      .addIntegerOption((o) => o.setName('armor').setDescription('Armor worn (torso)').setMinValue(0).setMaxValue(30))
      .addIntegerOption((o) => o.setName('parry_bonus').setDescription('Shield or weapon Parry bonus').setMinValue(-5).setMaxValue(10))
      .addIntegerOption((o) => o.setName('pace').setDescription('Default 6').setMinValue(0).setMaxValue(24));
  })
  .addSubcommand((s) =>
    s.setName('view').setDescription('Show a character sheet')
      .addStringOption(nameOpt(false))
      .addUserOption((o) => o.setName('player').setDescription("Look at another player's character"))
      .addBooleanOption((o) => o.setName('secret').setDescription('Only you see it')),
  )
  .addSubcommand((s) =>
    s.setName('background').setDescription("Write your hero's backstory (it shows in their private room)")
      .addStringOption(nameOpt(false))
      .addUserOption(playerOpt),
  )
  .addSubcommand((s) =>
    s.setName('list').setDescription('List characters')
      .addUserOption((o) => o.setName('player').setDescription('Whose characters (default: everyone)')),
  )
  .addSubcommand((s) => s.setName('use').setDescription('Switch your active character').addStringOption(nameOpt(true, 'Character to make active')))
  .addSubcommand((s) =>
    s.setName('set').setDescription('Change one field')
      .addStringOption((o) => o.setName('field').setDescription('Field to change').setRequired(true).addChoices(...Object.keys(FIELDS).map((k) => ({ name: k, value: k }))))
      .addStringOption((o) => o.setName('value').setDescription('New value (dice like d8 or d12+1; "-" clears text)').setRequired(true).setMaxLength(1000))
      .addStringOption(nameOpt(false))
      .addUserOption(playerOpt),
  )
  .addSubcommand((s) =>
    s.setName('skill').setDescription('Set a skill die, or remove it')
      .addStringOption((o) => o.setName('skill').setDescription('Skill, e.g. Fighting or Language (Elvish)').setRequired(true).setAutocomplete(true).setMaxLength(60))
      .addStringOption((o) => o.setName('die').setDescription('d4–d12, d12+1…, or "none" to remove').setRequired(true).setMaxLength(8))
      .addStringOption(nameOpt(false))
      .addUserOption(playerOpt),
  )
  .addSubcommand((s) =>
    s.setName('weapon-add').setDescription('Add or replace a weapon')
      .addStringOption((o) => o.setName('weapon').setDescription('Weapon name').setRequired(true).setMaxLength(50))
      .addStringOption((o) => o.setName('damage').setDescription('e.g. Str+d6 or 2d6+1').setRequired(true).setMaxLength(40))
      .addStringOption((o) => o.setName('skill').setDescription('Default Fighting').addChoices(
        { name: 'Fighting', value: 'Fighting' }, { name: 'Shooting', value: 'Shooting' }, { name: 'Athletics (thrown)', value: 'Athletics' },
      ))
      .addIntegerOption((o) => o.setName('ap').setDescription('Armor Piercing').setMinValue(0).setMaxValue(50))
      .addStringOption((o) => o.setName('range').setDescription('e.g. 12/24/48').setMaxLength(20))
      .addStringOption(nameOpt(false)),
  )
  .addSubcommand((s) =>
    s.setName('weapon-remove').setDescription('Remove a weapon')
      .addStringOption((o) => o.setName('weapon').setDescription('Weapon').setRequired(true).setAutocomplete(true))
      .addStringOption(nameOpt(false)),
  )
  .addSubcommand((s) =>
    s.setName('delete').setDescription('Delete one of your characters')
      .addStringOption(nameOpt(true, 'Character to delete'))
      .addBooleanOption((o) => o.setName('confirm').setDescription('Set to True to really delete').setRequired(true)),
  );

async function saveAndShow(interaction, ctx, char, changes, message, flags) {
  let updated;
  try {
    updated = ctx.db.updateCharacter(char.id, changes);
  } catch (err) {
    if (/UNIQUE/.test(err.message)) return interaction.reply(ephemeral('That player already has a character with that name.'));
    throw err;
  }
  await interaction.reply({ content: message.slice(0, 2000), flags });
  await syncCharacter(ctx.client, ctx.db, updated);
}

async function create(interaction, { db, client }) {
  const o = interaction.options;
  const fields = { name: o.getString('name', true).trim() };
  for (const k of ['concept', 'edges', 'hindrances']) if (o.getString(k)) fields[k] = o.getString(k).trim();
  for (const a of ATTRIBUTES) if (o.getString(a)) fields[a] = o.getString(a);
  for (const k of ['armor', 'parry_bonus', 'pace']) if (o.getInteger(k) != null) fields[k] = o.getInteger(k);
  if (o.getString('skills')) {
    const { valid, invalid } = parseSkillText(o.getString('skills'));
    if (invalid.length) return interaction.reply(ephemeral(`I couldn't read these skills: ${invalid.map(esc).join(', ')}. Write them like \`Fighting d8, Notice d6\`.`));
    fields.skills = { Athletics: 'd4', 'Common Knowledge': 'd4', Notice: 'd4', Persuasion: 'd4', Stealth: 'd4', ...valid };
  }
  let char;
  try {
    char = db.createCharacter(interaction.guildId, interaction.user.id, fields);
  } catch (err) {
    if (/UNIQUE/.test(err.message)) return interaction.reply(ephemeral(`You already have a character named **${esc(fields.name)}**.`));
    throw err;
  }
  await interaction.reply({
    content: `✨ Created **${esc(char.name)}**${char.active ? ' (your active character)' : ''}. Add skills with \`/sheet skill\` and weapons with \`/sheet weapon-add\`.`,
    embeds: [sheetEmbed(char)],
  });
  await syncCharacter(client, db, char);
}

async function view(interaction, { db }) {
  const { char, error } = resolveCharacter(interaction, db, 'read');
  if (error) return interaction.reply(ephemeral(error));
  // Your own sheet (or any sheet, for a GM) comes with roll buttons.
  const payload = char.user_id === interaction.user.id || isGm(interaction, db)
    ? sheetWithButtons(db, char, sheetEmbed(char))
    : { embeds: [sheetEmbed(char)] };
  await interaction.reply({ ...payload, flags: interaction.options.getBoolean('secret') ? EPHEMERAL : undefined });
}

async function list(interaction, { db }) {
  const player = interaction.options.getUser('player');
  const chars = db.listCharacters(interaction.guildId, player?.id);
  if (!chars.length) return interaction.reply(ephemeral('No characters yet. Make one with `/sheet create`.'));
  const lines = chars.map((c) =>
    `${c.active ? '⭐' : '•'} **${esc(c.name)}** · ${rank(c.advances)}${c.concept ? ` ${esc(c.concept)}` : ''} · 🩸${c.wounds} 🪙${c.bennies}${c.shaken ? ' 😵' : ''} · <@${c.user_id}>`);
  await interaction.reply({ content: lines.join('\n').slice(0, 2000), allowedMentions: { parse: [] } });
}

async function use(interaction, { db }) {
  const { char, error } = resolveCharacter(interaction, db, 'write');
  if (error) return interaction.reply(ephemeral(error));
  db.setActive(char);
  await interaction.reply(ephemeral(`⭐ **${esc(char.name)}** is now your active character.`));
}

async function set(interaction, ctx) {
  const { char, error } = resolveCharacter(interaction, ctx.db, 'write');
  if (error) return interaction.reply(ephemeral(error));
  const field = interaction.options.getString('field', true);
  const raw = interaction.options.getString('value', true).trim();
  const [type, min, max] = FIELDS[field];
  let value;
  if (type === 'text') {
    if (field === 'name' && (!raw || raw === '-')) return interaction.reply(ephemeral('Name cannot be empty.'));
    value = raw === '-' ? '' : raw;
  } else if (type === 'die') {
    const die = parseDie(raw);
    if (!die) return interaction.reply(ephemeral(`\`${field}\` needs a die like d6, d8 or d12+1.`));
    value = dieLabel(die);
  } else {
    if (!/^-?\d+$/.test(raw)) return interaction.reply(ephemeral(`\`${field}\` needs a whole number.`));
    value = Number(raw);
    if (value < min || value > max) return interaction.reply(ephemeral(`\`${field}\` must be between ${min} and ${max}.`));
  }
  const shown = value === '' ? '(cleared)' : String(value);
  await saveAndShow(interaction, ctx, char, { [field]: value }, `✏️ **${esc(char.name)}**: ${field} → ${esc(shown)}`,
    field === 'notes' ? EPHEMERAL : undefined);
}

async function skill(interaction, ctx) {
  const { char, error } = resolveCharacter(interaction, ctx.db, 'write');
  if (error) return interaction.reply(ephemeral(error));
  const name = interaction.options.getString('skill', true).trim();
  const raw = interaction.options.getString('die', true).trim();
  const skills = { ...char.skills };
  const existing = findSkillKey(skills, name);
  if (/^(none|remove|-|0)$/i.test(raw)) {
    if (!existing) return interaction.reply(ephemeral(`**${esc(char.name)}** doesn't have ${esc(name)}.`));
    delete skills[existing];
    return saveAndShow(interaction, ctx, char, { skills }, `✏️ **${esc(char.name)}**: removed ${esc(existing)}`);
  }
  const die = parseDie(raw);
  if (!die) return interaction.reply(ephemeral('Give a die like d4, d8 or d12+1, or "none" to remove the skill.'));
  const key = existing ?? canonicalSkillName(name);
  skills[key] = dieLabel(die);
  await saveAndShow(interaction, ctx, char, { skills }, `✏️ **${esc(char.name)}**: ${esc(key)} → ${dieLabel(die)}`);
}

async function weaponAdd(interaction, ctx) {
  const { char, error } = resolveCharacter(interaction, ctx.db, 'write');
  if (error) return interaction.reply(ephemeral(error));
  const o = interaction.options;
  const damage = o.getString('damage', true).trim();
  try {
    resolveDamage(damage, char.strength);
  } catch (err) {
    return interaction.reply(ephemeral(`⚠️ ${err.message}`));
  }
  const weapon = { name: o.getString('weapon', true).trim(), skill: o.getString('skill') ?? 'Fighting', damage: damage.replace(/\s+/g, ''), ap: o.getInteger('ap') ?? 0 };
  if (o.getString('range')) weapon.range = o.getString('range').trim();
  const weapons = char.weapons.filter((w) => w.name.toLowerCase() !== weapon.name.toLowerCase());
  weapons.push(weapon);
  await saveAndShow(interaction, ctx, char, { weapons }, `⚔️ **${esc(char.name)}** now has **${esc(weapon.name)}** (${weapon.skill}, ${esc(weapon.damage)}${weapon.ap ? `, AP ${weapon.ap}` : ''}).`);
}

async function weaponRemove(interaction, ctx) {
  const { char, error } = resolveCharacter(interaction, ctx.db, 'write');
  if (error) return interaction.reply(ephemeral(error));
  const name = interaction.options.getString('weapon', true).toLowerCase();
  const weapons = char.weapons.filter((w) => w.name.toLowerCase() !== name);
  if (weapons.length === char.weapons.length) return interaction.reply(ephemeral('No weapon by that name.'));
  await saveAndShow(interaction, ctx, char, { weapons }, `🗑️ Removed that weapon from **${esc(char.name)}**.`);
}

async function del(interaction, { db, client }) {
  const { char, error } = resolveCharacter(interaction, db, 'write');
  if (error) return interaction.reply(ephemeral(error));
  if (!interaction.options.getBoolean('confirm', true)) {
    return interaction.reply(ephemeral('Nothing deleted. Run it again with `confirm: True` to delete.'));
  }
  await removeCharacterSummary(client, db, char);
  const roomGone = await removeRoom(client, db, char);
  db.deleteCharacter(char);
  await interaction.reply(ephemeral(`🗑️ Deleted **${esc(char.name)}**${roomGone ? ' and their private room' : ''}.`));
}

// ---------- backstory: a pop-up box with room to write ----------

export const BACKGROUND_MODAL = 'bg:';

async function background(interaction, { db }) {
  const { char, error } = resolveCharacter(interaction, db, 'write');
  if (error) return interaction.reply(ephemeral(error));
  const box = new TextInputBuilder()
    .setCustomId('text')
    .setLabel(`${char.name}'s backstory`.slice(0, 45))
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder('Where they come from, what they want, who they owe… Leave empty to clear it.')
    .setRequired(false)
    .setMaxLength(3500);
  if (char.background) box.setValue(char.background);
  return interaction.showModal(new ModalBuilder()
    .setCustomId(`${BACKGROUND_MODAL}${char.id}`)
    .setTitle('Backstory')
    .addComponents(new ActionRowBuilder().addComponents(box)));
}

export async function handleBackgroundModal(interaction, ctx) {
  const { db, client } = ctx;
  const char = db.getById(Number(interaction.customId.slice(BACKGROUND_MODAL.length)));
  if (!char || char.guild_id !== interaction.guildId) return interaction.reply(ephemeral('That character no longer exists.'));
  if (char.user_id !== interaction.user.id && !isGm(interaction, db)) return interaction.reply(ephemeral("That's someone else's hero."));
  const text = interaction.fields.getTextInputValue('text').trim();
  const updated = db.updateCharacter(char.id, { background: text || null });
  await syncCharacter(client, db, updated);
  const where = updated.room_channel_id ? ` It's in <#${updated.room_channel_id}>.` : '';
  return interaction.reply(ephemeral(text ? `📖 Saved **${esc(char.name)}**'s backstory.${where}` : `Cleared **${esc(char.name)}**'s backstory.`));
}

const handlers = { create, view, background, list, use, set, skill, 'weapon-add': weaponAdd, 'weapon-remove': weaponRemove, delete: del };

export async function execute(interaction, ctx) {
  return handlers[interaction.options.getSubcommand()](interaction, ctx);
}
