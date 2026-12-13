// Plain-language quick reference for every core SWADE skill.
// Our own short summaries, written so a brand-new player can follow them.
// They are not text from the rulebook; the book has the full rules.
import { SKILLS, CORE_SKILLS } from './swade.js';

// Rules that come up for several skills, said simply.
export const GENERAL_NOTES = {
  test: 'You can use this to **rattle an enemy** (a "Test"). Roll against them. If you win, they are thrown off balance: easier to hit, or worse at their next action. Win big (a raise) and they are also **Shaken**.',
  support: 'You can use this to **help a friend**: roll it, and on a 4 or more they get +1 on their roll, or +2 if you rolled 8 or more.',
  magic: 'Roll this to **use a power**, and spend the Power Points. 4 or more and it works. 8 or more and it\'s extra strong. Rolling two 1s means it goes wrong.',
  knowledge: 'Roll to **remember or figure something out**. 4 or more: you know the basics. 8 or more: you know something extra useful.',
  core: 'Everyone gets this skill for free at d4.',
};

/**
 * summary: what the skill is, one short sentence
 * uses:    when you'd roll it
 * vs:      what you need to roll
 * notes:   good to know at the table
 */
export const SKILL_INFO = {
  Academics: {
    summary: 'School smarts: history, books, art, old legends.',
    uses: ['Remember a piece of history or a legend', 'Read an old text', 'Recognise a famous painting or poem'],
    vs: '4 or more. Harder for rare facts.',
    notes: [GENERAL_NOTES.knowledge],
  },
  Athletics: {
    summary: 'Using your body: climb, jump, swim, run, balance, and throw.',
    uses: ['Climb a wall', 'Swim through rough water', 'Throw a knife, spear or grenade at someone', 'Keep your footing on ice'],
    vs: '4 or more. When throwing at someone, the GM adds distance penalties.',
    notes: [GENERAL_NOTES.core, 'Can also **trip or shove** an enemy. Roll against their Athletics or Agility.'],
  },
  Battle: {
    summary: 'Leading armies and big groups in a fight.',
    uses: ['Command troops in a large battle', 'Guess the enemy\'s plan', 'Set up an ambush or a defense'],
    vs: 'Roll against the enemy leader\'s Battle.',
    notes: ['Mostly used in big war scenes.'],
  },
  Boating: {
    summary: 'Steering anything that floats.',
    uses: ['Get through rapids or a storm', 'Win a boat chase', 'Dock a ship in a tight spot'],
    vs: '4 or more. In a chase, roll against the other captain.',
    notes: ['Like Driving, but on water.'],
  },
  'Common Knowledge': {
    summary: 'Everyday knowledge about your world: places, people, customs.',
    uses: ['Know who runs the city', 'Remember local laws or manners', 'Recognise a common animal or tool'],
    vs: '4 or more. Easy for things everyone knows, hard for things outsiders wouldn\'t.',
    notes: [GENERAL_NOTES.core, GENERAL_NOTES.knowledge],
  },
  Driving: {
    summary: 'Driving cars, trucks, wagons, and other ground vehicles.',
    uses: ['Car chases and getaways', 'Swerve to avoid a crash', 'Drive through mud, snow or rubble'],
    vs: '4 or more. In a chase, roll against the other driver.',
    notes: ['If the vehicle gets hit or spins out, you roll to keep control.'],
  },
  Electronics: {
    summary: 'Working with gadgets and wiring: alarms, radios, control panels.',
    uses: ['Turn off an alarm', 'Hotwire a door panel', 'Listen in on a radio'],
    vs: '4 or more. Fancier security is harder.',
    notes: ['Breaking into computers is **Hacking**.'],
  },
  Faith: {
    summary: 'Calling on a god or spirit for miracles. Priests and paladins use it.',
    uses: ['Use one of your miracle powers'],
    vs: '4 or more, plus or minus anything the power says.',
    notes: ['You need the **Arcane Background (Miracles)** Edge to use it.', GENERAL_NOTES.magic],
  },
  Fighting: {
    summary: 'Hand-to-hand combat: swords, axes, fists, anything up close.',
    uses: ['Hit someone next to you'],
    vs: 'The enemy\'s **Parry** (how hard they are to hit up close). Beat it by 4 and you do an extra d6 damage.',
    notes: [
      'Your Fighting sets **your** Parry: half your Fighting die, plus 2. A d8 in Fighting gives Parry 6.',
      'Can also **fake out** an enemy with a feint. Roll against their Smarts.',
    ],
  },
  Focus: {
    summary: 'Using powers you were born with, through willpower alone.',
    uses: ['Use one of your inborn powers'],
    vs: '4 or more, plus or minus anything the power says.',
    notes: ['You need the **Arcane Background (Gifted)** Edge to use it.', GENERAL_NOTES.magic],
  },
  Gambling: {
    summary: 'Cards, dice and betting, plus cheating (or catching cheaters).',
    uses: ['Win money at a card table', 'Cheat, or spot someone cheating'],
    vs: 'Everyone at the table rolls. Highest roll wins the pot.',
    notes: ['The GM decides how much is at stake.'],
  },
  Hacking: {
    summary: 'Breaking into computers and working with code.',
    uses: ['Get into a secure system', 'Delete or fake records', 'Take over cameras or drones'],
    vs: '4 or more. Better security is harder. A defending hacker rolls against you.',
    notes: ['Physical wiring and gadgets are **Electronics**.'],
  },
  Healing: {
    summary: 'First aid and medicine.',
    uses: ['Patch up wounds right after a fight', 'Save someone who is dying', 'Treat poison or sickness'],
    vs: '4 or more heals 1 Wound. 8 or more heals 2. The patient\'s wound penalties count against you.',
    notes: ['You have to treat wounds **quickly**, within about an hour. After that, they heal slowly on their own.', 'No medical kit? The GM may make it harder.'],
  },
  Intimidation: {
    summary: 'Scaring people with threats or a scary presence.',
    uses: ['Rattle an enemy in a fight', 'Question a prisoner', 'Make a guard back off'],
    vs: 'Roll against their **Spirit** (their willpower).',
    notes: [GENERAL_NOTES.test],
  },
  Language: {
    summary: 'Speaking and reading one language. Each language is a separate skill, like "Language (Elvish)".',
    uses: ['Follow a tricky or fast conversation', 'Read old or strange writing', 'Pass as a local'],
    vs: '4 or more, only when it\'s tricky. Simple chatting needs no roll.',
    notes: ['Bigger die = more fluent.'],
  },
  Notice: {
    summary: 'Paying attention: seeing, hearing, and spotting hidden things.',
    uses: ['Spot an ambush', 'Search a room for clues or traps', 'Hear footsteps, or catch someone lying'],
    vs: '4 or more. If someone is hiding, roll against their **Stealth**.',
    notes: [GENERAL_NOTES.core, 'Miss an ambush and you may be caught by surprise.'],
  },
  Occult: {
    summary: 'Knowing about magic, monsters, curses and the supernatural.',
    uses: ['Know a monster\'s weakness', 'Recognise a curse or ritual', 'Know how to keep a ghost away'],
    vs: '4 or more. Harder for rare secrets.',
    notes: [GENERAL_NOTES.knowledge],
  },
  Performance: {
    summary: 'Entertaining people: singing, acting, music, dance, stories.',
    uses: ['Earn money performing', 'Distract a crowd', 'Cheer on your friends'],
    vs: '4 or more. 8 or more really wows them.',
    notes: [GENERAL_NOTES.support],
  },
  Persuasion: {
    summary: 'Talking people into things with charm, logic, or a good deal.',
    uses: ['Haggle a price', 'Talk your way past a guard', 'Win over someone who doesn\'t like you'],
    vs: '4 or more. Easier if they already like you, harder if they don\'t.',
    notes: [GENERAL_NOTES.core, 'Success makes them friendlier. It can\'t make someone do something totally against their nature.'],
  },
  Piloting: {
    summary: 'Flying planes, helicopters and spaceships.',
    uses: ['Dogfights and air chases', 'Land in a storm or a rough spot', 'Dodge incoming fire'],
    vs: '4 or more. In a chase, roll against the other pilot.',
    notes: ['Like Driving, but in the air.'],
  },
  Psionics: {
    summary: 'Using powers of the mind, like reading thoughts or moving things.',
    uses: ['Use one of your psychic powers'],
    vs: '4 or more, plus or minus anything the power says.',
    notes: ['You need the **Arcane Background (Psionics)** Edge to use it.', GENERAL_NOTES.magic],
  },
  Repair: {
    summary: 'Fixing and building machines: engines, weapons, vehicles.',
    uses: ['Get a broken car running', 'Fix damaged gear', 'Rig up a quick trap or gadget'],
    vs: '4 or more. Harder without proper tools.',
    notes: ['Wiring and circuits are **Electronics**.'],
  },
  Research: {
    summary: 'Digging up information in libraries, records, or online.',
    uses: ['Find out about a suspect', 'Track down an old map', 'Look up how to beat a monster'],
    vs: '4 or more. Usually takes hours.',
    notes: ['8 or more turns up extra useful details.'],
  },
  Riding: {
    summary: 'Riding horses and other animals.',
    uses: ['Stay on when your mount panics', 'Chase on horseback', 'Fight from the saddle'],
    vs: '4 or more. In a chase, roll against the other rider.',
    notes: ['You roll when your mount gets hurt or scared.'],
  },
  Science: {
    summary: 'Chemistry, biology, physics, engineering.',
    uses: ['Figure out a strange substance', 'Understand how a machine or creature works', 'Make a discovery'],
    vs: '4 or more. Harder for cutting-edge problems.',
    notes: [GENERAL_NOTES.knowledge],
  },
  Shooting: {
    summary: 'Bows, crossbows, guns, lasers: hitting things from a distance.',
    uses: ['Shoot at someone', 'Spray covering fire with an automatic weapon'],
    vs: '4 or more. Farther targets are harder: −2 medium range, −4 long, −8 very long. Cover and darkness make it harder too.',
    notes: ['Beat it by 4 and you do an extra d6 damage.'],
  },
  Spellcasting: {
    summary: 'Casting magic spells you learned through study.',
    uses: ['Cast one of your spells'],
    vs: '4 or more, plus or minus anything the spell says.',
    notes: ['You need the **Arcane Background (Magic)** Edge to use it.', GENERAL_NOTES.magic],
  },
  Stealth: {
    summary: 'Sneaking and hiding.',
    uses: ['Sneak past guards', 'Set up an ambush', 'Follow someone without being seen'],
    vs: 'Roll against the guards\' **Notice**.',
    notes: [GENERAL_NOTES.core, 'Bright light, noisy armor, or open ground make it harder.'],
  },
  Survival: {
    summary: 'Living in the wild: food, water, shelter, and tracking.',
    uses: ['Find food for the group', 'Follow tracks', 'Find your way through the wilderness'],
    vs: '4 or more. Harder in harsh places or on old trails.',
    notes: ['A good roll can feed more people.'],
  },
  Taunt: {
    summary: 'Getting under someone\'s skin with insults and jokes.',
    uses: ['Rile up an enemy in a fight', 'Trick someone into a mistake'],
    vs: 'Roll against their **Smarts**.',
    notes: [GENERAL_NOTES.test],
  },
  Thievery: {
    summary: 'Picking locks and pockets, sleight of hand, and disarming traps.',
    uses: ['Open a locked door or chest', 'Steal a key from a guard', 'Disarm a trap'],
    vs: '4 or more. Better locks are harder. If someone could catch you, roll against their Notice.',
    notes: ['Finding a trap in the first place is **Notice**.'],
  },
  'Weird Science': {
    summary: 'Building wild gadgets that create powers. Mad inventors use it.',
    uses: ['Use one of your gadgets', 'Tinker with a strange machine'],
    vs: '4 or more, plus or minus anything the power says.',
    notes: ['You need the **Arcane Background (Weird Science)** Edge to use it.', GENERAL_NOTES.magic],
  },
};

export function findSkillInfo(name) {
  const lower = String(name ?? '').trim().toLowerCase();
  const key = Object.keys(SKILL_INFO).find((k) => k.toLowerCase() === lower)
    ?? Object.keys(SKILL_INFO).find((k) => lower.startsWith(k.toLowerCase())) // "Language (Elvish)" -> Language
    ?? Object.keys(SKILL_INFO).find((k) => k.toLowerCase().startsWith(lower));
  if (!key) return null;
  return { name: key, attribute: SKILLS[key], core: CORE_SKILLS.includes(key), ...SKILL_INFO[key] };
}

/** Search names, summaries and uses, best matches first. */
export function searchSkills(query) {
  const q = String(query ?? '').trim().toLowerCase();
  const names = Object.keys(SKILL_INFO);
  if (!q) return names;
  // Name matches first; otherwise rank by how often the term shows up in the summary and uses.
  const score = (k) => {
    if (k.toLowerCase().startsWith(q)) return 0;
    if (k.toLowerCase().includes(q)) return 1;
    const info = SKILL_INFO[k];
    const hits = [info.summary, ...info.uses].filter((t) => t.toLowerCase().includes(q)).length;
    return hits ? 10 - hits : 99;
  };
  return names.map((k) => [k, score(k)]).filter(([, s]) => s < 99).sort((a, b) => a[1] - b[1]).map(([k]) => k);
}
