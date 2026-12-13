// "The Goblin Bridge": a ten-minute practice adventure for /tutorial.
// Original story and characters, written for this bot.

const core = { Athletics: 'd4', 'Common Knowledge': 'd4', Notice: 'd4', Persuasion: 'd4', Stealth: 'd4' };

export const HEROES = [
  {
    id: 'sellsword',
    button: '🗡️ Sellsword',
    blurb: 'Tough and good with a blade. Stands in front.',
    weapon: 'Long sword',
    sheet: {
      name: 'Brannoc', concept: 'Sellsword with a soft heart',
      agility: 'd8', smarts: 'd4', spirit: 'd6', strength: 'd8', vigor: 'd8',
      skills: { ...core, Fighting: 'd8', Athletics: 'd6', Notice: 'd6', Intimidation: 'd6', Shooting: 'd4' },
      pace: 6, parry_bonus: 1, armor: 2,
      edges: 'Brawny', hindrances: 'Code of Honor (Major), Loyal, Stubborn',
      gear: 'Chain shirt, shield, rope, rations',
      weapons: [{ name: 'Long sword', skill: 'Fighting', damage: 'Str+d8', ap: 0, range: '' }],
      size: 1,
    },
  },
  {
    id: 'thief',
    button: '🗝️ Thief',
    blurb: 'Quick, sneaky, and handy with a bow.',
    weapon: 'Short bow',
    sheet: {
      name: 'Vess', concept: 'Pickpocket trying to go straight',
      agility: 'd10', smarts: 'd6', spirit: 'd6', strength: 'd4', vigor: 'd6',
      skills: { ...core, Stealth: 'd8', Thievery: 'd8', Notice: 'd8', Fighting: 'd6', Shooting: 'd6', Athletics: 'd6', Persuasion: 'd6' },
      pace: 6, parry_bonus: 0, armor: 1,
      edges: 'Thief', hindrances: 'Greedy (Minor), Curious, Wanted (Minor)',
      gear: 'Leather jacket, lockpicks, 20 arrows',
      weapons: [
        { name: 'Short bow', skill: 'Shooting', damage: '2d6', ap: 0, range: '12/24/48' },
        { name: 'Dagger', skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '' },
      ],
    },
  },
  {
    id: 'mage',
    button: '🔥 Mage',
    blurb: 'Clever spellcaster. Throws fire bolts.',
    weapon: 'Fire bolt',
    sheet: {
      name: 'Ilsa', concept: 'Apprentice mage, overconfident',
      agility: 'd6', smarts: 'd10', spirit: 'd6', strength: 'd4', vigor: 'd6',
      skills: { ...core, Spellcasting: 'd8', Notice: 'd6', Academics: 'd6', Occult: 'd6', 'Common Knowledge': 'd6' },
      pace: 6, parry_bonus: 0, armor: 0,
      edges: 'Arcane Background (Magic)', hindrances: 'Arrogant (Major), Quirk (talks to her staff)',
      gear: 'Staff, spellbook, chalk',
      weapons: [
        { name: 'Fire bolt', skill: 'Spellcasting', damage: '2d6', ap: 0, range: '12/24/48' },
        { name: 'Staff', skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '' },
      ],
      max_pp: 10, power_points: 10,
      notes: 'Powers: Bolt (1 Power Point; the "Fire bolt" weapon), Deflection, Light.',
    },
  },
  {
    id: 'priest',
    button: '✨ Priest',
    blurb: 'Heals friends and hits hard with faith.',
    weapon: 'Mace',
    sheet: {
      name: 'Brother Hale', concept: 'Wandering priest of the dawn',
      agility: 'd6', smarts: 'd6', spirit: 'd10', strength: 'd6', vigor: 'd6',
      skills: { ...core, Faith: 'd8', Healing: 'd8', Fighting: 'd6', Persuasion: 'd8', Notice: 'd6', 'Common Knowledge': 'd6' },
      pace: 6, parry_bonus: 0, armor: 1,
      edges: 'Arcane Background (Miracles), Healer', hindrances: 'Vow (Major: help the needy), Pacifist (Minor)',
      gear: 'Holy symbol, bandages, leather coat',
      weapons: [{ name: 'Mace', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '' }],
      max_pp: 10, power_points: 10,
      notes: 'Powers: Healing, Protection, Smite.',
    },
  },
];

export const GOBLIN_NAMES = ['Goblin Snik', 'Goblin Grub', 'Goblin Mox', 'Goblin Twitch'];

export const GOBLIN = {
  wild_card: 0,
  agility: 'd8', smarts: 'd6', spirit: 'd6', strength: 'd6', vigor: 'd6',
  skills: { Fighting: 'd6', Notice: 'd6', Stealth: 'd8', Shooting: 'd6', Intimidation: 'd6' },
  pace: 6, parry: 5, toughness: 5, armor: 1,
  attacks: [{ name: 'Rusty spear', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '' }],
  notes: 'Practice goblin from /tutorial.',
};

/**
 * The steps. Each has a title, story (read aloud, in italics), how it works, and what to do.
 * `action` names something the bot does when the step begins (see commands/tutorial.js).
 */
export const STEPS = [
  {
    id: 'welcome',
    title: '🎓 Practice adventure: The Goblin Bridge',
    story: 'A merchant has hired you to carry a crate of medicine to the next village before nightfall. The road runs through the Hollow Wood…',
    how: [
      'This is a **practice game**. It takes about 10 minutes and teaches the basics as you play.',
      'Nothing here touches your real characters. `/tutorial end` tidies everything away.',
    ],
    todo: ['**Everyone:** click a hero below to play them (or `/tutorial hero`).', 'Then whoever started the tutorial clicks **Next**.'],
    heroButtons: true,
  },
  {
    id: 'sheet',
    title: '📜 Step 1: Meet your hero',
    how: [
      'Your hero has five **attributes**: Agility, Smarts, Spirit, Strength and Vigor.',
      '**Skills** like Fighting or Stealth are what you actually roll most of the time.',
      'Each one is a **die**: d4 is weak, d6 average, d8 good, d10 great, d12 amazing.',
      '**Parry** is how hard you are to hit in melee. **Toughness** is how hard you are to hurt.',
      '**Bennies** 🪙 are lucky tokens. You start with 3.',
    ],
    todo: ['Look at your sheet: `/sheet view`'],
  },
  {
    id: 'notice',
    title: '👀 Step 2: Something in the trees',
    story: 'Halfway through the wood, the birds go quiet. Something is moving between the trees.',
    how: [
      'Time for your first **Trait roll**. You roll your skill die *and* a d6 **Wild Die**, and keep the higher one.',
      '**4 or more** succeeds. **8 or more** is a **raise**: an extra-good result.',
      'Roll the highest number on a die? It **aces** 💥: roll it again and add it on!',
      'The bot does all the maths for you.',
    ],
    todo: ['**Everyone:** `/trait trait:Notice`', 'Not sure what Notice covers? `/skill skill:Notice`'],
    gmTip: 'Whoever got a success spots three goblins slipping off toward the bridge ahead. A raise also spots their sharp little spears.',
  },
  {
    id: 'bridge',
    title: '🌉 Step 3: The toll',
    story: 'At the old stone bridge, a goblin in a too-big helmet blocks the way. "Bridge is ours! Pay the toll: everything in that crate!"',
    how: [
      'Your choice: **sneak** past the goblins, or **talk** your way across.',
      'Don\'t have the skill? You can still try. You roll a d4 and subtract 2 (that\'s being **unskilled**).',
      'Rolled badly? Spend a **Benny** 🪙 to roll again: `/benny spend`, then roll once more.',
    ],
    todo: ['**Sneak:** `/trait trait:Stealth`', '**Talk:** `/trait trait:Persuasion`'],
    gmTip: 'However it goes, the goblins lose patience. Click Next to start the fight!',
  },
  {
    id: 'fight',
    title: '⚔️ Step 4: Fight!',
    story: '"Get them!" The goblins charge across the bridge, spears waving.',
    action: 'startFight',
    how: [
      'In a fight, everyone gets a playing card. **Highest card goes first** (Ace high, then the suits ♠ ♥ ♦ ♣). A Joker 🃏 can act any time and gets +2!',
      'To hit with a melee weapon, you need to beat the goblin\'s **Parry**. Ranged attacks and spells need 4.',
      'If you hit, the bot rolls **damage** and compares it to the goblin\'s **Toughness**: equal or higher makes it **Shaken** 😵, and 4 more wounds it. Goblins drop at their first Wound.',
    ],
    todo: [
      'On your card, attack a goblin: `/attack weapon:<your weapon> foe:<a goblin>`',
      'Pick both from the list as you type.',
    ],
  },
  {
    id: 'hit',
    title: '🩸 Step 5: The goblins strike back',
    action: 'goblinsAttack',
    how: [
      '**Shaken** 😵: you\'re rattled. At the start of your turn roll Spirit to shake it off (`/status recover`), or spend a Benny to end it right away.',
      '**Wounds** 🩸: each one gives −1 to all your rolls. You can take 3. Spend a Benny to roll Vigor and maybe ignore them: `/status soak wounds:1`.',
      'Your sheet updates by itself. Check it with `/status show`.',
    ],
    todo: ['**If you were hit:** press **Soak with a Benny** under the hit, or type `/status soak` (wounds) or `/status recover` (Shaken).', '**Everyone else:** keep attacking!'],
  },
  {
    id: 'round2',
    title: '🃏 Step 6: Round two',
    action: 'dealRound',
    how: [
      'Every round, everyone gets a **new card**, so the order changes.',
      'Some things last a little while: a goblin knocked over might be **Distracted** (−2 to its rolls) or **Vulnerable** (+2 to hit it). Try `/condition rules` for the list.',
    ],
    todo: ['Finish off the goblins: `/attack weapon:<your weapon> foe:<a goblin>`', 'Hurt? The priest can patch you up: `/trait trait:Healing`'],
  },
  {
    id: 'end',
    title: '🎉 Victory!',
    story: 'The last goblin flees into the wood, dropping a sack of stolen coins. The village lights glow ahead: the medicine will arrive in time.',
    how: [
      'That\'s the core of Savage Worlds: **roll your die and the Wild Die, 4 succeeds, 8 is a raise**, and **Bennies** save the day.',
      'After a few sessions, heroes earn **Advances** to get better: `/advance`.',
      'Look things up any time: `/skill`, `/edge`, `/power`, `/help`.',
    ],
    todo: [
      '**Ready for the real thing?** The GM runs `/gm campaign new`, and everyone makes a hero with `/sheet create`.',
      'Click **Finish** (or `/tutorial end`) to tidy away the practice heroes and goblins.',
    ],
  },
];
