// "Make my hero": a step-by-step character builder behind a button in #how-to-play.
// Name and concept (a pop-up form), then attributes, skills and gear, each with menus and buttons,
// so a new player never has to type a command. Only the player sees the steps (ephemeral).
// Everything is saved to the hero as they go, so they can stop and pick it up again later.
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { ATTRIBUTES, ATTRIBUTE_NAMES, CORE_SKILLS, SKILLS, parseDie } from './swade.js';
import { SKILL_INFO } from './skillinfo.js';
import { EPHEMERAL, ephemeral, esc, isGm } from './util.js';
import { sheetEmbed, itemsText } from './sheetEmbed.js';
import { rollComponents } from './rollPanel.js';
import { fetchChannel, syncCharacter } from './sheetsChannel.js';
import { itemsOf } from './commands/gear.js';

export const PREFIX = 'hb:';
export const MODAL_PREFIX = 'hbm:';
export const ATTRIBUTE_POINTS = 5;
export const SKILL_POINTS = 12;
export const STARTING_MONEY = 500;

const ATTRIBUTE_HINTS = {
  agility: 'quick and nimble: fighting, shooting, sneaking',
  smarts: 'clever and sharp: noticing things, knowing things, fixing things',
  spirit: 'nerve and willpower: shaking off fear and shock, persuading people',
  strength: 'muscle: hitting harder, carrying more',
  vigor: 'toughness: harder to hurt, shrugs off poison and tiredness',
};

/** Common weapons. A short starter list; anything else can be added with /sheet weapon-add. */
export const STARTER_WEAPONS = [
  { name: 'Dagger', skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '', hint: 'Small, easy to hide' },
  { name: 'Short sword', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '', hint: 'A solid one-handed blade' },
  { name: 'Long sword', skill: 'Fighting', damage: 'Str+d8', ap: 0, range: '', hint: 'A big blade' },
  { name: 'Axe', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '', hint: 'A one-handed axe' },
  { name: 'Spear', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '', hint: 'Long reach' },
  { name: 'Mace', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '', hint: 'A heavy club with a metal head' },
  { name: 'Staff', skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '', hint: 'A walking stick that hits back' },
  { name: 'Bow', skill: 'Shooting', damage: '2d6', ap: 0, range: '12/24/48', hint: 'Shoots from far away' },
  { name: 'Crossbow', skill: 'Shooting', damage: '2d6', ap: 2, range: '10/20/40', hint: 'Slow, but punches through armor' },
  { name: 'Throwing knives', skill: 'Athletics', damage: 'Str+d4', ap: 0, range: '3/6/12', hint: 'Thrown with Athletics' },
  { name: 'Pistol', skill: 'Shooting', damage: '2d6', ap: 1, range: '12/24/48', hint: 'For modern or wild west games' },
  { name: 'Rifle', skill: 'Shooting', damage: '2d8', ap: 2, range: '24/48/96', hint: 'For modern or wild west games' },
];

const sides = (die) => parseDie(die)?.sides ?? 4;
const steps = (die) => (sides(die) - 4) / 2;
const nextDie = (die) => `d${sides(die) + 2}`;
const btn = (id, label, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const row = (...c) => new ActionRowBuilder().addComponents(...c);

/** The attribute a skill uses ("Language (Elvish)" uses Smarts). */
function linkedAttribute(skill) {
  return SKILLS[skill] ?? SKILLS[skill.replace(/\s*\(.*\)$/, '')] ?? 'smarts';
}

export function attributePointsSpent(char) {
  return ATTRIBUTES.reduce((n, a) => n + steps(char[a]), 0);
}

/** Skill points to take a skill from nothing to `die`: core skills start at d4 for free. */
export function skillCost(char, skill, die) {
  const attr = sides(char[linkedAttribute(skill)]);
  let cost = CORE_SKILLS.includes(skill) ? 0 : 1;
  for (let s = 6; s <= sides(die); s += 2) cost += s <= attr ? 1 : 2;
  return cost;
}

export function skillPointsSpent(char) {
  return Object.entries(char.skills ?? {}).reduce((n, [k, v]) => n + skillCost(char, k, v), 0);
}

/** What raising (or adding) one skill would cost now. */
function raiseCost(char, skill) {
  const now = char.skills?.[skill];
  return now ? skillCost(char, skill, nextDie(now)) - skillCost(char, skill, now) : skillCost(char, skill, 'd4');
}

function header(char, step) {
  return `🧙 **Making ${esc(char.name)}**: step ${step} of 3\n`;
}

// ---- the steps ----

export function attributesView(char) {
  const left = ATTRIBUTE_POINTS - attributePointsSpent(char);
  const lines = [
    header(char, 1) + '**Attributes** are your hero\'s natural talents. Every one starts at **d4**, the smallest die. Each raise makes it one die bigger (d4 → d6 → d8 → d10 → d12), and bigger dice roll higher.',
    '',
    ...ATTRIBUTES.map((a) => `**${ATTRIBUTE_NAMES[a]} ${char[a]}**: ${ATTRIBUTE_HINTS[a]}`),
    '',
    left > 0 ? `You have **${left} of ${ATTRIBUTE_POINTS} raises** left.` : `✅ All ${ATTRIBUTE_POINTS} raises spent.${left < 0 ? ' (Your hero has more than a new hero gets, which is fine if your GM said so.)' : ''}`,
  ];
  const options = ATTRIBUTES.filter((a) => sides(char[a]) < 12)
    .map((a) => ({ label: `${ATTRIBUTE_NAMES[a]}: ${char[a]} → ${nextDie(char[a])}`, value: a, description: ATTRIBUTE_HINTS[a].slice(0, 100) }));
  const menu = new StringSelectMenuBuilder().setCustomId(`${PREFIX}ra:${char.id}`);
  if (left > 0 && options.length) menu.setPlaceholder('⬆️ Raise an attribute…').addOptions(options);
  else menu.setPlaceholder('No raises left').setDisabled(true).addOptions({ label: 'None', value: 'none' });
  return {
    content: lines.join('\n'),
    embeds: [],
    components: [
      row(menu),
      row(btn(`${PREFIX}rs:a:${char.id}`, '↺ Start attributes over'), btn(`${PREFIX}go:skills:${char.id}`, 'Next: skills ➡️', ButtonStyle.Primary)),
    ],
  };
}

function skillMenu(char, id, placeholder, names, left) {
  const options = names
    .filter((k) => !char.skills?.[k] || sides(char.skills[k]) < 12)
    .filter((k) => raiseCost(char, k) <= left)
    .map((k) => {
      const now = char.skills?.[k];
      const cost = raiseCost(char, k);
      return {
        label: `${k}: ${now ? `${now} → ${nextDie(now)}` : 'new at d4'} (${cost} pt${cost === 1 ? '' : 's'})`.slice(0, 100),
        value: k,
        description: (SKILL_INFO[k]?.summary ?? '').slice(0, 100) || undefined,
      };
    })
    .slice(0, 25);
  const menu = new StringSelectMenuBuilder().setCustomId(id);
  if (options.length) menu.setPlaceholder(placeholder).addOptions(options);
  else menu.setPlaceholder(left > 0 ? 'Nothing here fits your points left' : 'No skill points left').setDisabled(true).addOptions({ label: 'None', value: 'none' });
  return row(menu);
}

export function skillsView(char) {
  const left = SKILL_POINTS - skillPointsSpent(char);
  const mine = Object.entries(char.skills ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k} ${v}`);
  const lines = [
    header(char, 2) + '**Skills** are what your hero has learned. These five are free at d4: Athletics, Common Knowledge, Notice, Persuasion and Stealth.',
    '• A new skill costs **1 point** (it starts at d4).',
    '• Each raise costs **1 point**, or **2** once the skill is bigger than the attribute it uses (Fighting uses Agility, Notice uses Smarts…).',
    '',
    `**${esc(char.name)}'s skills:** ${mine.join(', ') || 'none yet'}`,
    left > 0 ? `You have **${left} of ${SKILL_POINTS} points** left.` : `✅ All ${SKILL_POINTS} points spent.`,
  ];
  const body = Object.keys(SKILLS).filter((k) => SKILLS[k] !== 'smarts');
  const mind = Object.keys(SKILLS).filter((k) => SKILLS[k] === 'smarts');
  return {
    content: lines.join('\n'),
    embeds: [],
    components: [
      skillMenu(char, `${PREFIX}rk:${char.id}:0`, '⬆️ Body and nerve skills (Agility, Spirit)…', body, left),
      skillMenu(char, `${PREFIX}rk:${char.id}:1`, '⬆️ Mind skills (Smarts)…', mind, left),
      row(
        btn(`${PREFIX}rs:s:${char.id}`, '↺ Start skills over'),
        btn(`${PREFIX}go:attr:${char.id}`, '⬅️ Back'),
        btn(`${PREFIX}go:gear:${char.id}`, 'Next: gear ➡️', ButtonStyle.Primary),
      ),
    ],
  };
}

export function gearView(char) {
  const weapons = char.weapons ?? [];
  const items = itemsOf(char);
  const lines = [
    header(char, 3) + '**Gear**: what your hero carries. Pick weapons and armor below, and type in anything else (rope, torches, a lucky coin…).',
    `-# New heroes usually start with $${STARTING_MONEY}. Ask your GM what fits the setting, and what things cost.`,
    '',
    `⚔️ **Weapons:** ${weapons.map((w) => `${esc(w.name)} (${w.damage})`).join(', ') || 'none yet'}`,
    `🛡️ **Armor:** ${char.armor ? `+${char.armor}` : 'none'}`,
    `🎒 **Other gear:** ${items.length ? itemsText(items) : 'nothing yet'}`,
  ];
  const have = new Set(weapons.map((w) => w.name.toLowerCase()));
  const addable = STARTER_WEAPONS.filter((w) => !have.has(w.name.toLowerCase()));
  const rows = [];
  if (addable.length && weapons.length < 10) {
    rows.push(row(new StringSelectMenuBuilder().setCustomId(`${PREFIX}wa:${char.id}`).setPlaceholder('⚔️ Add a weapon…')
      .addOptions(addable.map((w) => ({
        label: `${w.name}: ${w.damage}${w.ap ? `, AP ${w.ap}` : ''}`,
        value: w.name,
        description: `${w.skill}${w.range ? `, range ${w.range}` : ''}. ${w.hint}`.slice(0, 100),
      })))));
  }
  if (weapons.length) {
    rows.push(row(new StringSelectMenuBuilder().setCustomId(`${PREFIX}wr:${char.id}`).setPlaceholder('🗑️ Take a weapon off…')
      .addOptions(weapons.slice(0, 25).map((w, i) => ({ label: `${w.name} (${w.damage})`.slice(0, 100), value: String(i) })))));
  }
  rows.push(row(new StringSelectMenuBuilder().setCustomId(`${PREFIX}ar:${char.id}`).setPlaceholder(`🛡️ Armor: ${char.armor ? `+${char.armor}` : 'none'}`)
    .addOptions([0, 1, 2, 3, 4].map((n) => ({
      label: n ? `Armor +${n}` : 'No armor',
      value: String(n),
      description: n ? 'Adds to Toughness. Heavier armor is bigger; ask your GM which yours is.' : 'Just clothes',
      default: (char.armor ?? 0) === n,
    })))));
  rows.push(row(
    btn(`${PREFIX}og:${char.id}`, '🎒 Other gear…'),
    btn(`${PREFIX}go:skills:${char.id}`, '⬅️ Back'),
    btn(`${PREFIX}go:done:${char.id}`, '✅ Finish', ButtonStyle.Success),
  ));
  return { content: lines.join('\n'), embeds: [], components: rows };
}

export function doneView(db, char) {
  const content = [
    `✅ **${esc(char.name)} is ready to play!** Here's the sheet. The menus under it roll dice for you.`,
    '',
    '**Still to do, with your GM:**',
    '• **Edges** (special talents) and **Hindrances** (flaws that earn you extra points). Your GM will help you pick; then `/sheet set edges:` and `/sheet set hindrances:`.',
    '• A backstory, if you like: `/sheet background`.',
    '-# Want to change something? Press the button below, or click **Make my hero** in #how-to-play again.',
  ].join('\n');
  const rolls = rollComponents(char, db.listSaved(char.guild_id, char.user_id)).slice(0, 4);
  return {
    content,
    embeds: [sheetEmbed(char)],
    components: [...rolls, row(btn(`${PREFIX}go:attr:${char.id}`, '✏️ Change something'))],
  };
}

const VIEWS = { attr: (db, c) => attributesView(c), skills: (db, c) => skillsView(c), gear: (db, c) => gearView(c), done: doneView };

// ---- the card in #how-to-play ----

export function builderCard() {
  return {
    content: [
      '🧙 **Make your hero, step by step**',
      'Press the button and I\'ll walk you through it: a name, then attributes, skills and gear. No commands to remember, and only you see the steps. It takes about five minutes, and you can stop and carry on later.',
    ].join('\n'),
    components: [row(
      btn(`${PREFIX}start`, '🧙 Make my hero', ButtonStyle.Success),
      btn(`${PREFIX}mine`, '📜 Show my hero'),
    )],
    allowedMentions: { parse: [] },
  };
}

/** Put the builder card under the welcome in #how-to-play (or bring it up to date). Never throws. */
export async function ensureBuilderCard(client, db, guildId) {
  try {
    const settings = db.getSettings(guildId);
    const channel = await fetchChannel(client, settings.howto_channel_id);
    if (!channel) return null;
    const old = settings.builder_message_id ? await channel.messages.fetch(settings.builder_message_id).catch(() => null) : null;
    if (old) {
      await old.edit(builderCard());
      return old;
    }
    const msg = await channel.send(builderCard());
    db.setSetting(guildId, 'builder_message_id', msg.id);
    return msg;
  } catch (err) {
    console.warn(`[builder] couldn't post the hero builder in ${guildId}: ${err.message}`);
    return null;
  }
}

// ---- clicks ----

function nameModal() {
  return new ModalBuilder().setCustomId(`${MODAL_PREFIX}new`).setTitle('Make a hero').addComponents(
    row(new TextInputBuilder().setCustomId('name').setLabel('Name').setStyle(TextInputStyle.Short)
      .setPlaceholder('e.g. Brin Ashford').setRequired(true).setMaxLength(64)),
    row(new TextInputBuilder().setCustomId('concept').setLabel('Who are they, in a few words?').setStyle(TextInputStyle.Short)
      .setPlaceholder('e.g. Grizzled ranger, nervous young wizard').setRequired(false).setMaxLength(100)),
  );
}

function gearModal(char) {
  const box = new TextInputBuilder().setCustomId('items').setLabel('Other gear (commas or one per line)').setStyle(TextInputStyle.Paragraph)
    .setPlaceholder('Rope, Torch x5, Bedroll, Lucky coin').setRequired(false).setMaxLength(1000);
  const now = itemsOf(char).map((i) => (i.qty > 1 ? `${i.name} x${i.qty}` : i.name)).join(', ');
  if (now) box.setValue(now.slice(0, 1000));
  return new ModalBuilder().setCustomId(`${MODAL_PREFIX}gear:${char.id}`).setTitle(`${char.name}'s gear`.slice(0, 45)).addComponents(row(box));
}

function ownChar(interaction, db, id) {
  const char = db.getById(Number(id));
  if (!char || char.guild_id !== interaction.guildId) return { error: 'That hero no longer exists. Press **Make my hero** to start a new one.' };
  if (char.user_id !== interaction.user.id && !isGm(interaction, db)) return { error: 'That\'s someone else\'s hero.' };
  return { char };
}

async function saveAndShow(interaction, { db, client }, char, changes, view) {
  const updated = changes ? db.updateCharacter(char.id, changes) : char;
  await interaction.update(VIEWS[view](db, updated));
  if (changes) await syncCharacter(client, db, updated).catch(() => {});
  return updated;
}

export async function handleComponent(interaction, ctx) {
  const { db } = ctx;
  const [, kind, a, b] = interaction.customId.split(':');

  if (kind === 'start') {
    const mine = db.listCharacters(interaction.guildId, interaction.user.id);
    if (!mine.length) return interaction.showModal(nameModal());
    const active = mine.find((c) => c.active) ?? mine[0];
    return interaction.reply({
      content: `You already have **${esc(active.name)}**${mine.length > 1 ? ` (and ${mine.length - 1} more)` : ''}. Keep working on them, or make a new hero?`,
      components: [row(
        btn(`${PREFIX}go:attr:${active.id}`, `✏️ Keep building ${active.name}`.slice(0, 80), ButtonStyle.Primary),
        btn(`${PREFIX}new`, '✨ Make a new hero'),
      )],
      flags: EPHEMERAL,
    });
  }
  if (kind === 'new') return interaction.showModal(nameModal());
  if (kind === 'mine') {
    const char = db.getCharacter(interaction.guildId, interaction.user.id);
    if (!char) return interaction.reply(ephemeral('You don\'t have a hero yet. Press **🧙 Make my hero** to make one.'));
    return interaction.reply({ ...doneView(db, char), content: `📜 **${esc(char.name)}**, your active hero.`, flags: EPHEMERAL });
  }

  const id = kind === 'go' || kind === 'rs' ? b : a;
  const { char, error } = ownChar(interaction, db, id);
  if (error) return interaction.reply(ephemeral(error));

  switch (kind) {
    case 'go': {
      if (!VIEWS[a]) return;
      if (a === 'done') await syncCharacter(ctx.client, db, char).catch(() => {});
      // From the "you already have a hero" question, or the sheet, open the steps in place.
      return interaction.update(VIEWS[a](db, char));
    }
    case 'rs':
      if (a === 'a') return saveAndShow(interaction, ctx, char, Object.fromEntries(ATTRIBUTES.map((x) => [x, 'd4'])), 'attr');
      return saveAndShow(interaction, ctx, char, { skills: Object.fromEntries(CORE_SKILLS.map((k) => [k, 'd4'])) }, 'skills');
    case 'ra': {
      const attr = interaction.values[0];
      if (!ATTRIBUTES.includes(attr) || sides(char[attr]) >= 12 || attributePointsSpent(char) >= ATTRIBUTE_POINTS) {
        return saveAndShow(interaction, ctx, char, null, 'attr');
      }
      return saveAndShow(interaction, ctx, char, { [attr]: nextDie(char[attr]) }, 'attr');
    }
    case 'rk': {
      const skill = interaction.values[0];
      const now = char.skills?.[skill];
      const maxed = now && sides(now) >= 12;
      if (!SKILLS[skill] || maxed || raiseCost(char, skill) > SKILL_POINTS - skillPointsSpent(char)) {
        return saveAndShow(interaction, ctx, char, null, 'skills');
      }
      return saveAndShow(interaction, ctx, char, { skills: { ...char.skills, [skill]: now ? nextDie(now) : 'd4' } }, 'skills');
    }
    case 'wa': {
      const w = STARTER_WEAPONS.find((x) => x.name === interaction.values[0]);
      if (!w) return saveAndShow(interaction, ctx, char, null, 'gear');
      const { hint, ...weapon } = w;
      const weapons = [...(char.weapons ?? []).filter((x) => x.name.toLowerCase() !== w.name.toLowerCase()), weapon];
      return saveAndShow(interaction, ctx, char, { weapons, money: char.money ?? STARTING_MONEY }, 'gear');
    }
    case 'wr': {
      const weapons = (char.weapons ?? []).filter((_, i) => i !== Number(interaction.values[0]));
      return saveAndShow(interaction, ctx, char, { weapons }, 'gear');
    }
    case 'ar': {
      const armor = Math.max(0, Math.min(4, Number(interaction.values[0]) || 0));
      return saveAndShow(interaction, ctx, char, { armor }, 'gear');
    }
    case 'og':
      return interaction.showModal(gearModal(char));
    default:
      return undefined;
  }
}

export async function handleModal(interaction, ctx) {
  const { db, client } = ctx;
  const [, kind, id] = interaction.customId.split(':');
  const show = (payload) => (interaction.isFromMessage?.() ? interaction.update(payload) : interaction.reply({ ...payload, flags: EPHEMERAL }));

  if (kind === 'new') {
    const name = interaction.fields.getTextInputValue('name').trim();
    const concept = interaction.fields.getTextInputValue('concept')?.trim() ?? '';
    if (!name) return interaction.reply(ephemeral('Your hero needs a name.'));
    let char;
    try {
      char = db.createCharacter(interaction.guildId, interaction.user.id, { name, concept, money: STARTING_MONEY });
    } catch (err) {
      if (/UNIQUE/.test(err.message)) return interaction.reply(ephemeral(`You already have a hero called **${esc(name)}**. Press the button again and pick another name.`));
      throw err;
    }
    db.setActive(char);
    char = db.getById(char.id);
    await show(attributesView(char));
    await syncCharacter(client, db, char).catch(() => {});
    return;
  }
  if (kind === 'gear') {
    const { char, error } = ownChar(interaction, db, id);
    if (error) return interaction.reply(ephemeral(error));
    const text = interaction.fields.getTextInputValue('items') ?? '';
    const items = itemsOf({ items: [], gear: text });
    const updated = db.updateCharacter(char.id, { items, gear: '', money: char.money ?? STARTING_MONEY });
    await show(gearView(updated));
    await syncCharacter(client, db, updated).catch(() => {});
  }
}
