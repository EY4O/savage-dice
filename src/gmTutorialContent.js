// The GM tutorial: a private, hands-on tour of the bot for GMs. Two tracks:
//   • new:   explains the Savage Worlds ideas behind each tool as it goes
//   • quick: for experienced GMs, just what the bot does and what to type
// Each step: title, how (what the bot does), rules (new track only), todo (try it), tip (optional).
// Original text written for this bot.

export const PRACTICE_HERO = {
  name: 'Practice Hero',
  concept: 'A stand-in for the GM tutorial',
  agility: 'd8', smarts: 'd6', spirit: 'd6', strength: 'd8', vigor: 'd8',
  skills: { Athletics: 'd6', 'Common Knowledge': 'd4', Fighting: 'd8', Notice: 'd6', Persuasion: 'd4', Stealth: 'd6', Thievery: 'd6', Repair: 'd4' },
  pace: 6, parry_bonus: 0, armor: 1,
  edges: 'Quick', hindrances: 'Curious',
  weapons: [{ name: 'Short sword', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '' }],
};

export const PRACTICE_BANDIT = {
  name: 'Practice Bandit',
  wild_card: 0,
  agility: 'd6', smarts: 'd4', spirit: 'd6', strength: 'd6', vigor: 'd6',
  skills: { Fighting: 'd6', Notice: 'd6', Shooting: 'd6', Stealth: 'd6', Intimidation: 'd6' },
  pace: 6, parry: 5, toughness: 6, armor: 1,
  attacks: [{ name: 'Cudgel', skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '' }],
  notes: 'Made by /gm tutorial start. Deleted when it ends.',
};

/** A stat block to paste into /npc import (the name starts with "Practice" so clean-up finds it). */
export const SAMPLE_STAT_BLOCK = [
  '★ Practice Ogre',
  'Attributes: Agility d6, Smarts d4, Spirit d6, Strength d12+2, Vigor d10',
  'Skills: Athletics d8, Fighting d8, Intimidation d8, Notice d4',
  'Pace: 7; Parry: 6; Toughness: 11 (1)',
  'Edges: Brawny, Sweep',
  'Gear: Hide armor (+1), huge club (Str+d8)',
].join('\n');

export const GM_STEPS = [
  {
    id: 'welcome',
    title: '🎩 GM tutorial: welcome behind the screen',
    how: [
      'This is a **private** practice run: only GMs see it. It takes about 15 minutes.',
      'I made you a **Practice Hero** (your active character for now) and a **Practice Bandit** to push around. Everything you make whose name starts with "Practice" is tidied away at the end, and your own character comes back.',
      'Run the commands **here in #dm-screen**, so players never see the practice.',
    ],
    rules: [
      'Your job as GM: describe the world, play everyone the heroes meet, and ask for rolls. The bot does the dice maths and the bookkeeping, so you can keep your eyes on the story.',
    ],
    todo: ['Click **Next** when you\'re ready.'],
  },
  {
    id: 'screen',
    title: '🔒 Step 1: Your private screen',
    how: [
      '**#dm-screen**: GM results show up here for all GMs. Use a GM command anywhere else and only you see the answer.',
      'Add `reveal:True` to a GM roll to also post a short, safe summary to the table.',
      '**#character-sheets**: every hero\'s sheet, kept up to date by itself.',
      '**Character Rooms**: each hero has a private channel. Their player reads it; you can post handouts, secrets and letters there.',
    ],
    rules: [
      '**Secret rolls** keep the table guessing. If the party fails a Notice roll you made in secret, they don\'t even know there was something to see.',
    ],
    todo: ['`/dm roll dice:2d6` any hidden roll', '`/dm trait trait:Notice` a secret Notice roll for the whole party (add `target:` for one hero)'],
  },
  {
    id: 'npcs',
    title: '👹 Step 2: NPCs and monsters',
    how: [
      '`/npc import` opens a box: paste a stat block and the bot reads the attributes, skills, Parry, Toughness, weapons and Edges.',
      '`/npc copy` makes "Orc 2", "Orc 3"… from one stat block. `/npc view` and `/npc list` show them, and `/npc set` and `/npc skill` change them.',
      '`/npc generate` makes ready-to-use NPCs on the spot (bandits, guards, townsfolk, wolves…), each with a name, a quirk and something they want. Perfect when the players go somewhere you didn\'t plan.',
      'A ★ before the name makes a **Wild Card**.',
    ],
    rules: [
      '**Wild Cards** (★) are the important characters: villains, bosses, the heroes themselves. They roll a Wild Die, take 3 Wounds, and have Bennies.',
      '**Extras** are everyone else: guards, goblins, wolves. No Wild Die, and the first Wound takes them out. Use lots of them!',
    ],
    todo: [
      '`/npc view npc:Practice Bandit`',
      '`/npc import`, then paste the stat block below',
      '`/npc copy npc:Practice Bandit new_name:Practice Bandit 2`',
      '`/npc generate kind:Townsfolk name:Practice Villager` (start the name with "Practice" and it\'s tidied up at the end)',
    ],
    showStatBlock: true,
  },
  {
    id: 'fight',
    title: '🃏 Step 3: Start a fight',
    how: [
      '`/gm init start` starts a fight with a fresh Action Deck. `party:True` (the default) puts every player\'s active hero in, including your Practice Hero.',
      'Under it, a menu adds your NPCs (pick several at once), and **Deal the first round** deals the cards.',
      'No stat block? `/gm init add label:` adds anyone by name, like "Goblin archers" (a group shares one card), and `edges:` gives them initiative Edges such as Level Headed or Quick.',
      'From then on, **buttons** run the fight: **Next turn** (you, or the player whose turn it is), **Deal next round** when everyone has gone, and **End the fight**. The typed commands (`/gm init deal`, `/gm init next`) still work.',
      '',
      '**🎭 Whose turn is it?**',
      '**A hero\'s card:** ask that player "What do you do?" They press **🗡️ (hero)\'s actions** to attack a foe or roll a skill (or type `/attack`, `/trait`), and you describe what happens. If they\'re Shaken or Stunned, a **Recover** button shows up for them.',
      '**An NPC\'s card:** you play them. Decide what they want (bandits want loot, not a fair fight), pick an action (attack, move, take cover, shout a threat, run away), and say it out loud in a sentence. Then press **🎩 (NPC)\'s actions**: only you see it. Pick a hero to attack, or a skill to roll, then **Next turn**.',
    ],
    rules: [
      'Everyone gets a playing card each round; **highest acts first** (Ace high, then ♠ ♥ ♦ ♣ for ties).',
      'A **Joker** acts whenever it likes, adds +2 to its rolls, and gives every hero a Benny. The deck is shuffled after a Joker turns up.',
      'Stuck for what an NPC would do? Keep it simple and in character: thugs gang up on one hero, cowards flee when a friend falls, a boss shouts orders. Bold beats clever.',
    ],
    todo: [
      '`/gm init start` (your Practice Hero joins automatically)',
      'Pick **Practice Bandit** (and any other NPCs you like) from the menu under it',
      '**Deal the first round**, then the **Start** button. Whoever has the highest card goes first: if it\'s a bandit, use its actions button; if it\'s the Practice Hero, you\'re the player this time',
      '**Next turn** to move on. The next step looks closer at attacks.',
    ],
  },
  {
    id: 'attacks',
    title: '⚔️ Step 4: Attacks, damage and conditions',
    how: [
      'This is what most NPC turns look like in a fight.',
      'The NPC\'s actions button (or `/npc attack`) rolls its attack against a hero\'s Parry, rolls damage against their Toughness, and writes Shaken or Wounds on their sheet. Describe the result: "The cudgel cracks against your shield!"',
      'A hero who takes Wounds gets a **Soak with a Benny** button: only their player (or you) can press it.',
      'Players attack NPCs with their own **actions** button (or `/attack foe:`); the bot applies the hit and never shows them the NPC\'s numbers.',
      '`/condition add` gives anyone Distracted, Vulnerable, Stunned, Entangled, Bound or Prone. Distracted and Vulnerable wear off by themselves.',
    ],
    rules: [
      'Damage equal to Toughness makes someone **Shaken**; every 4 more is a **Wound**. Shaken twice also becomes a Wound.',
      '**Distracted**: −2 to their own rolls. **Vulnerable**: +2 to attacks against them. Great for tricks, taunts and tackles (the rules call these Tests).',
    ],
    todo: [
      'On the bandit\'s turn: its actions button → **Attack with Cudgel** → Practice Hero (or `/npc attack npc:Practice Bandit attack:Cudgel target:Practice Hero apply:True`)',
      'On the Practice Hero\'s turn (you\'re the player): **Practice Hero\'s actions** → Attack with Short sword → Practice Bandit (or `/attack weapon:Short sword foe:Practice Bandit`)',
      '`/condition add condition:Vulnerable npc:Practice Bandit`, then attack it again',
    ],
  },
  {
    id: 'bennies',
    title: '🪙 Step 5: Bennies and the end of the fight',
    how: [
      '`/gm benny give` rewards great play; `/gm benny reset` at the start of a session gives everyone 3 and fills your GM pool (`/gm benny gm`).',
      'Players spend their own with `/benny spend`, or with the **Soak** and **Spend a Benny to recover** buttons that show up when they need them.',
      '**End the fight** (at the end of a round), or `/gm init end` any time, finishes it and clears Distracted and Vulnerable.',
    ],
    rules: [
      '**Bennies** let players reroll, shake off Shaken, or soak Wounds. Hand them out for good roleplaying, clever plans and funny moments. A Benny-rich table is a brave table.',
    ],
    todo: ['`/gm benny give target:Practice Hero reason:Practice`', 'If the Practice Hero is Shaken, press **Recover** or **Spend a Benny to recover** on their next turn', '`/gm init end`'],
  },
  {
    id: 'task',
    title: '⏳ Step 6: Dramatic Tasks',
    how: [
      '`/gm task start` sets up a race against the clock: tokens needed, rounds to do it in, and which skills help.',
      'Heroes press **Roll for the task** and pick a skill (or type `/task roll`). Each success earns a token and each raise another. Each new deal of the cards (or **Next round**) ticks the clock.',
    ],
    rules: [
      'Use a Dramatic Task for anything tense that takes a few rounds: defusing a bomb, finishing a ritual, getting the cart over the bridge before it collapses.',
      'A ♣ Club card means a complication (−2 that round); a Critical Failure ruins the whole task.',
    ],
    todo: ['`/gm task start name:Practice vault tokens:3 rounds:2 skills:Thievery`', '**Roll for the task** → Thievery, then **Next round**', '`/gm task end`'],
  },
  {
    id: 'advances',
    title: '📈 Step 7: Advances',
    how: [
      '`/advance` spends an Advance for a hero: a new Edge, skills, an attribute, or dropping a Hindrance. It updates the sheet, keeps a log, and announces new Ranks.',
      'It warns (but doesn\'t stop you) when something looks off: an Edge above their Rank, or an attribute raised twice in a Rank.',
    ],
    rules: [
      'Heroes usually earn **one Advance per session**, or every couple of sessions. Every 4 Advances is a new **Rank**: Novice, Seasoned, Veteran, Heroic, Legendary.',
    ],
    todo: ['`/advance skills skill:Fighting`', '`/advance log`, then `/advance undo` to take it back'],
  },
  {
    id: 'between',
    title: '📅 Step 8: Between sessions',
    how: [
      '`/gm schedule set` sets the next game, shows it in everyone\'s own time zone, and pings Players and GMs before it starts.',
      '`/gm session start` opens a session (and resets Bennies); everyone jots things down with `/session note`; `/gm session end` posts a recap with the notes and some numbers.',
      '`/gm campaign new` starts a new adventure. **Careful:** it retires the current heroes (saved, not deleted). `/gm campaign restore` brings one back.',
      'Write handouts in a hero\'s **room**. `/dm rooms` turns rooms on or off and tidies up old ones.',
      '`/accessibility plain_text:True everyone:True` gives results in plain words for screen-reader users.',
    ],
    rules: [
      'A short recap at the start of each session ("Last time…") helps everyone remember. `/session recap` gives you the last one.',
    ],
    todo: ['Nothing to try here (these change your real game), so just read, then click **Next**.'],
  },
  {
    id: 'lead-tutorial',
    title: '🎓 Step 9: Leading the player tutorial',
    how: [
      'New players? Run `/tutorial start` in **#the-table** and lead them through "The Goblin Bridge". It takes about 10 minutes.',
      'Everyone clicks a hero. Only you (or whoever started it) click **Next**, so you set the pace.',
      '**Step 2 (Notice):** read the "What happens" line aloud: whoever succeeded spots the goblins.',
      '**Step 3 (the bridge):** let them choose sneak or talk. Whatever they roll, the goblins attack, but describe how their choice changed things.',
      '**Steps 4–6 (the fight):** the bot plays the goblins. Your job is to describe the hits: "the spear glances off your shield!"',
      '**At the end**, click **Finish**: practice heroes vanish and everyone\'s own characters come back.',
    ],
    rules: [
      'For brand-new players, praise good ideas more than good rolls, and hand out Bennies freely. The aim of the first game is for everyone to want a second one.',
    ],
    todo: ['Click **Finish** to tidy up the practice hero, bandits, fight and task.'],
  },
];
