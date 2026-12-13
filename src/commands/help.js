// /help: a short onboarding guide with buttons to flip between pages.
import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { ATTRIBUTES, ATTRIBUTE_NAMES, SKILLS } from '../swade.js';
import { SKILL_INFO } from '../skillinfo.js';
import { EPHEMERAL } from '../util.js';

export const BUTTON_PREFIX = 'help:';

const PAGES = {
  start: {
    label: 'Getting started',
    emoji: '👋',
    title: '👋 Welcome to Savage Dice',
    body: [
      'I roll dice and keep track of characters for your **Savage Worlds** game.',
      '',
      '🎓 **Brand new?** Run `/tutorial start` for a 10-minute practice game with ready-made heroes. I explain every step as you play.',
      '',
      '**1. Make a character**',
      'Easiest: press **🧙 Make my hero** in the how-to-play channel. I walk you through it with buttons.',
      'Or type it: `/sheet create name:Red agility:d8 vigor:d6`',
      'Your five attributes are dice, from d4 (weak) to d12 (amazing). Anything you skip starts at d4.',
      '',
      '**2. Add skills and weapons**',
      '`/sheet skill skill:Fighting die:d8`',
      '`/sheet weapon-add weapon:Sword damage:Str+d8`',
      '',
      '**3. Roll!**',
      '`/trait trait:Notice` rolls a skill or attribute from your sheet.',
      '`/attack weapon:Sword` swings your sword and rolls damage if you hit.',
      '',
      '**4. Look at your sheet**',
      '`/sheet view` also gives you **roll buttons**: pick a skill from the menu or click a weapon. No typing needed!',
      '',
      '🔤 Using a screen reader? `/accessibility plain_text:True` gives results in plain words.',
      '',
      'Not sure what a skill does? Try `/skill skill:Stealth`.',
      'Use the buttons below to learn more.',
    ],
  },
  dice: {
    label: 'Dice basics',
    emoji: '🎲',
    title: '🎲 How the dice work',
    body: [
      '**Roll 4 or more** and you succeed.',
      '**Every 4 above that** (8, 12, 16…) is a **raise**: an extra-good result. A raise on an attack adds an extra d6 damage.',
      '',
      '**Aces 💥**: roll the highest number on a die (a 6 on a d6) and you roll it again and add it on. It can keep going!',
      '',
      '**Wild Die**: player characters also roll a d6 and keep whichever die is higher.',
      '',
      '**Two 1s** on both dice is a **Critical Failure**: something goes badly wrong.',
      '',
      '**Bennies 🪙**: lucky tokens. Spend one to reroll, shake off being rattled, or soak up damage. Everyone starts each session with 3.',
      '',
      '**Getting hurt**',
      '• **Shaken 😵**: you\'re rattled and can barely act until you recover.',
      '• **Wounds 🩸**: each one gives −1 to every roll. Take more than 3 and you\'re out of the fight.',
      '• **Fatigue**: tired or sick; −1 per level.',
      '',
      'Don\'t worry about the maths: the bot works it all out for you.',
    ],
  },
  player: {
    label: 'Player commands',
    emoji: '🧙',
    title: '🧙 Player commands',
    body: [
      '**Rolling**',
      '`/roll` any dice, e.g. `/roll dice:2d6`. Add `wild:True` for a Wild Die.',
      '`/trait` roll a skill or attribute from your sheet.',
      '`/attack` attack with a weapon on your sheet. Add `foe:` to hit someone in the fight and the bot applies the damage.',
      '`/damage` roll damage, e.g. `/damage formula:Str+d6`.',
      '`/saved save` keep a roll you make a lot (e.g. `name:sword weapon:Long sword`), then `/r roll:sword` fires it. Also `/saved list` · `delete`.',
      '`/sheet view` shows roll buttons: a skill menu, your weapons and your saved rolls.',
      '',
      '**Your character**',
      '`/sheet create` · `view` · `list` · `set` · `skill` · `weapon-add` · `weapon-remove` · `use` · `delete`',
      '🏠 Your hero gets a **private room**: a channel only you and the GMs see, with your live sheet and anything the GM leaves you. `/sheet background` writes your backstory there.',
      '`/advance` spend an Advance: `edge` · `skills` · `attribute` · `hindrance`. Also `log` and `undo`.',
      '🎒 `/gear add item:Rope` · `remove` · `list` what you carry · `/gear money change:-20` spend or gain money.',
      '',
      '**When things go wrong**',
      '`/status damage amount:9` you got hit; the bot checks your Toughness.',
      '`/status soak wounds:1` spend a Benny to try to ignore Wounds. In a fight, a **Soak with a Benny** button shows up when you\'re hit.',
      '`/status recover` try to stop being Shaken (or add `benny:True`). In a fight, a **Recover** button shows up on your turn.',
      'In a fight, on your turn press **(your hero)\'s actions** to attack or roll a skill, then **Next turn** when you\'re done.',
      '`/condition add` Distracted, Vulnerable, Stunned, Entangled, Bound, Prone.',
      '`/condition recover` shake off Stunned · `/condition break-free` escape Entangled or Bound.',
      '',
      '**Bennies, turns and tasks**',
      '`/benny show` · `/benny spend`',
      '`/init show` see whose turn it is.',
      '`/task roll` help with a Dramatic Task (defuse the bomb!), or press **Roll for the task**.',
      '`/session note` jot down something that happened for the recap.',
      '',
      '**Look it up**',
      '`/skill` · `/edge` · `/power` · `/condition rules` · `/help` this guide',
      '`/campaign info` what we\'re playing and who\'s in the party',
      '`/schedule show` when the next game is, in your own time zone',
      '`/accessibility` plain-text results for screen readers',
      '`/feedback` found a bug or have an idea? Tell the GM and the bot\'s makers.',
      '',
      'Add `secret:True` to most rolls so only you see the result.',
    ],
  },
  gm: {
    label: 'GM commands',
    emoji: '🎩',
    title: '🎩 GM commands',
    body: [
      'GM = anyone with **Manage Server**, or the GM role.',
      '',
      '🎓 **New to the bot (or to GMing)?** `/gm tutorial start` is a private, hands-on tour in #dm-screen. `track:Experienced GM` skips the rules explanations.',
      '',
      '**Set up once**',
      'When I join a server I set it up by myself: a **GM** role (for the owner) and a **Players** role, `#how-to-play` and `#the-table` for both, and a DM Screen only the GM role can see: `#dm-screen` (hidden rolls) and `#character-sheets` (live sheets).',
      'Give players the **Players** role and GMs the **GM** role. Server admins always see every channel.',
      '`/dm setup-server` runs that again (it only adds what\'s missing) · `/dm setup gm_role:@GM` just the DM Screen.',
      '🏠 Every hero gets a **private room** under "Character Rooms": the player reads it, you write in it (handouts, secrets, visions). Its pinned sheet and backstory update by themselves. `/dm rooms` turns them on/off; `clean_up:True` deletes rooms of retired or deleted heroes.',
      '',
      '**New playthrough**',
      '`/gm campaign new name:The Sunken Crown` posts a welcome for the players. Old heroes and NPCs are saved, not deleted (or keep them with `heroes:Keep`).',
      '`/gm campaign restore` brings a retired hero back · `/campaign history`',
      '',
      '**NPCs and monsters**',
      '`/npc import` paste a stat block; the bot reads it.',
      '`/npc generate kind:Bandit count:4` instant NPCs (bandits, guards, cultists, townsfolk, merchants, a captain, wolves), with names and quirks.',
      '`/npc attack` attack a player: rolls to hit, rolls damage, and can apply Shaken/Wounds to their sheet.',
      '`/npc damage` the players hit an NPC.',
      '`/npc trait` · `view` · `list` · `copy` · `reset` · `set` · `skill` · `add-attack` · `delete`',
      '📖 **Prepared campaigns:** `/prep prompt idea:"…"` gives you a prompt for Claude or ChatGPT. It writes the campaign as a file; `/prep import` loads its NPCs (with stats) and scenes, and `/prep show` walks through the scenes.',
      '',
      '**Secret rolls**',
      '`/dm trait trait:Notice` rolls for the whole party (or one `target`) behind the screen.',
      '`/dm roll` any hidden roll.',
      '',
      '**Combat turns**',
      '`/gm init start`, then use the buttons: add NPCs from the menu, **Deal**, **Next turn**, **Deal next round**, **End the fight**.',
      'Players get their own **actions** button and can press **Next turn** on their turn. Shaken or Stunned? A **Recover** button appears. Wounded? **Soak with a Benny**.',
      'On an NPC\'s turn, its **actions** button (only you see what it opens) attacks a hero or rolls a skill.',
      'Typed versions: `/gm init add` · `deal` · `next` · `end`. `/condition add npc:…` works on NPCs too.',
      '',
      '**Dramatic Tasks**',
      '`/gm task start name:"Defuse the bomb" tokens:4 rounds:3` → heroes press **Roll for the task** (or `/task roll`) → each new deal (or **Next round**) ticks the clock.',
      '',
      '**Sessions and Bennies**',
      '`/gm session start` resets Bennies · players `/session note` · `/gm session end` posts the recap · `/session recap`',
      '`/gm benny reset` · `/gm benny give` · `/gm benny gm`',
      '`/gm schedule set date:friday time:7:30pm timezone:Europe/London repeat:Every week` sets the next game (dates like `friday`, `Dec 20` or `20 December` work) and keeps it pinned in a read-only `📅-next-game` channel at the top. It shows in everyone\'s own time zone and pings the Players and GM roles an hour before and at the start. `/gm schedule cancel`',
      '🔊 Voice: everyone talks in **🎲 Table Voice**. For a private word, `/gm private invite player:@someone` lets them into **🔒 GM Private** (they get a link); `/gm private end` or its button shuts the door again.',
      '`/gear add player:@someone` hand out loot · `/accessibility plain_text:True everyone:True` plain text for everyone.',
      '`/gm feedback` what players sent with `/feedback` · `/gm backup` save a copy of everything now (it also happens daily).',
      '',
      '`/gm`, `/dm` and `/npc` are hidden from players: only the GM role (and admins) see them.',
      '',
      'GM results only show in `#dm-screen`; anywhere else only you see them. Add `reveal:True` to tell the table.',
    ],
  },
  skills: {
    label: 'All skills',
    emoji: '📚',
    title: '📚 All skills',
    body: ['Every skill, grouped by the attribute it goes with. Use `/skill` for the full card on any of them.'],
    skills: true,
  },
};

export const TOPICS = Object.keys(PAGES);

export const data = new SlashCommandBuilder()
  .setName('help')
  .setDescription('New here? A quick guide to the bot, the dice, and every command and skill')
  .addStringOption((o) =>
    o.setName('topic').setDescription('Jump to a page (default: Getting started)')
      .addChoices(...TOPICS.map((t) => ({ name: PAGES[t].label, value: t }))))
  .addBooleanOption((o) => o.setName('share').setDescription('Post it for the whole table (default: only you see it)'));

/** Split "**Name**: summary" lines into embed fields of at most 1024 characters. */
function skillFields() {
  const fields = [];
  for (const attr of ATTRIBUTES) {
    const lines = Object.keys(SKILL_INFO)
      .filter((k) => SKILLS[k] === attr)
      .map((k) => `**${k}**: ${SKILL_INFO[k].summary}`);
    let chunk = [];
    let part = 1;
    const flush = () => {
      if (!chunk.length) return;
      fields.push({ name: `${ATTRIBUTE_NAMES[attr]}${part > 1 ? ' (cont.)' : ''}`, value: chunk.join('\n') });
      chunk = [];
      part += 1;
    };
    for (const line of lines) {
      if ([...chunk, line].join('\n').length > 1024) flush();
      chunk.push(line);
    }
    flush();
  }
  return fields;
}

export function helpPage(topic) {
  const page = PAGES[topic] ?? PAGES.start;
  const embed = new EmbedBuilder().setTitle(page.title).setDescription(page.body.join('\n')).setColor(0x5865f2);
  if (page.skills) embed.addFields(skillFields());
  embed.setFooter({ text: 'Savage Dice · Savage Worlds Adventure Edition' });

  const row = new ActionRowBuilder().addComponents(
    TOPICS.map((t) =>
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}${t}`)
        .setLabel(PAGES[t].label)
        .setEmoji(PAGES[t].emoji)
        .setStyle(t === topic ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(t === topic)),
  );
  return { embeds: [embed], components: [row] };
}

export async function execute(interaction) {
  const topic = interaction.options.getString('topic') ?? 'start';
  await interaction.reply({
    ...helpPage(topic),
    flags: interaction.options.getBoolean('share') ? undefined : EPHEMERAL,
  });
}

/** A page button was clicked: swap the message to that page. */
export async function handleButton(interaction) {
  const topic = interaction.customId.slice(BUTTON_PREFIX.length);
  await interaction.update(helpPage(topic));
}
