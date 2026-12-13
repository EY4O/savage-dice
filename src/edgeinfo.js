// Plain-language Edge reference for /edge. Our own short summaries of what each Edge does
// at the table, not rulebook text. Exact wording and fine print: SWADE core rulebook.
//
// Each entry: [name, type, rank, requirements, what it does]

const E = [
  // ---------- Background ----------
  ['Alertness', 'Background', 'Novice', '—', '+2 to Notice rolls. Hard to sneak up on.'],
  ['Ambidextrous', 'Background', 'Novice', 'Agility d8', 'No −2 penalty for using your off hand.'],
  ['Arcane Background', 'Background', 'Novice', '—', 'You can use powers: magic, miracles, psionics, gadgets or gifts. Pick your type with the GM.'],
  ['Arcane Resistance', 'Background', 'Novice', 'Spirit d8', 'Powers have a harder time affecting you (−2 to the caster), and damaging powers do 2 less to you.'],
  ['Improved Arcane Resistance', 'Background', 'Novice', 'Arcane Resistance', 'Like Arcane Resistance, but −4 and 4 less damage.'],
  ['Aristocrat', 'Background', 'Novice', '—', 'Born into the upper class. +2 to Common Knowledge about high society and to networking with the rich and powerful.'],
  ['Attractive', 'Background', 'Novice', 'Vigor d6', '+1 to Performance and Persuasion with people who find you attractive.'],
  ['Very Attractive', 'Background', 'Novice', 'Attractive', 'Like Attractive, but +2.'],
  ['Berserk', 'Background', 'Novice', '—', 'When you get Shaken or Wounded you may fly into a rage: hit harder and shrug off pain, but your defence drops and you might hit friends.'],
  ['Brave', 'Background', 'Novice', 'Spirit d6', '+2 to Fear checks, and bad Fear results hit you less hard.'],
  ['Brawny', 'Background', 'Novice', 'Strength d6, Vigor d6', 'Big and sturdy: +1 Size (so +1 Toughness) and you carry more.'],
  ['Brute', 'Background', 'Novice', 'Strength d6, Vigor d6', 'Use Strength instead of Agility for Athletics, and throw things further.'],
  ['Charismatic', 'Background', 'Novice', 'Spirit d8', 'One free reroll on each Persuasion roll.'],
  ['Elan', 'Background', 'Novice', 'Spirit d8', '+2 when you spend a Benny to reroll a trait.'],
  ['Fame', 'Background', 'Novice', '—', 'People know you. +1 to Persuasion with fans, and you can charge more for your work.'],
  ['Famous', 'Background', 'Seasoned', 'Fame', 'Like Fame, but more so: +2 and much bigger fees.'],
  ['Fast Healer', 'Background', 'Novice', 'Vigor d8', '+2 to natural healing rolls, and you roll more often.'],
  ['Fleet-Footed', 'Background', 'Novice', 'Agility d6', '+2 Pace, and your running die is a d10 instead of a d6.'],
  ['Linguist', 'Background', 'Novice', 'Smarts d6', 'Start knowing several extra languages.'],
  ['Luck', 'Background', 'Novice', '—', '+1 Benny at the start of every session.'],
  ['Great Luck', 'Background', 'Novice', 'Luck', '+2 Bennies at the start of every session instead of +1.'],
  ['Quick', 'Background', 'Novice', 'Agility d8', 'Discard and redraw any Action Card of 5 or lower. (The bot does this for you.)'],
  ['Rich', 'Background', 'Novice', '—', 'Start with three times the normal money and a good income.'],
  ['Filthy Rich', 'Background', 'Novice', 'Rich', 'Start with five times the normal money and a huge income.'],

  // ---------- Combat ----------
  ['Block', 'Combat', 'Seasoned', 'Fighting d8', '+1 Parry, and enemies ganging up on you get 1 less bonus.'],
  ['Improved Block', 'Combat', 'Veteran', 'Block', 'Like Block, but +2 Parry and 2 less gang-up bonus.'],
  ['Brawler', 'Combat', 'Novice', 'Strength d8, Vigor d8', '+1 Toughness, and your punches and kicks do Str+d4.'],
  ['Bruiser', 'Combat', 'Seasoned', 'Brawler', 'Another +1 Toughness, and your unarmed damage goes up a die (Str+d6).'],
  ['Calculating', 'Combat', 'Novice', 'Smarts d8', 'When your Action Card is 5 or lower, ignore up to 2 points of penalties on one action.'],
  ['Combat Reflexes', 'Combat', 'Seasoned', '—', '+2 to recover from being Shaken or Stunned.'],
  ['Counterattack', 'Combat', 'Seasoned', 'Fighting d8', 'Once per round, when someone misses you in melee, take a free swing back at −2.'],
  ['Improved Counterattack', 'Combat', 'Veteran', 'Counterattack', 'Like Counterattack, but with no −2.'],
  ['Dead Shot', 'Combat', 'Novice', 'Wild Card, Athletics or Shooting d8', 'When you are dealt a Joker, your first ranged hit that turn does double damage.'],
  ['Dodge', 'Combat', 'Seasoned', 'Agility d8', 'Ranged attacks against you get −2 (as long as you know they are coming).'],
  ['Improved Dodge', 'Combat', 'Seasoned', 'Dodge', '+2 when you try to get out of the way of area attacks and the like (Evasion).'],
  ['Double Tap', 'Combat', 'Seasoned', 'Shooting d6', 'Firing one shot at a time with a gun that can do more: +1 to hit and +1 damage.'],
  ['Extraction', 'Combat', 'Novice', 'Agility d8', 'When you back away from a fight, one adjacent enemy doesn\'t get a free attack on you.'],
  ['Improved Extraction', 'Combat', 'Seasoned', 'Extraction', 'Like Extraction, but no adjacent enemy gets a free attack.'],
  ['Feint', 'Combat', 'Novice', 'Fighting d8', 'When you trick a foe with Fighting, they resist with Smarts instead of Agility.'],
  ['First Strike', 'Combat', 'Novice', 'Agility d8', 'Once per round, get a free attack on one foe who steps next to you.'],
  ['Improved First Strike', 'Combat', 'Heroic', 'First Strike', 'Like First Strike, but against every foe who steps next to you.'],
  ['Free Runner', 'Combat', 'Novice', 'Agility d8, Athletics d6', 'Move through rough ground at full speed on foot, and +2 to climbing and foot chases.'],
  ['Frenzy', 'Combat', 'Seasoned', 'Fighting d8', 'Once per turn, roll an extra Fighting die on one melee attack (each die can hit).'],
  ['Improved Frenzy', 'Combat', 'Veteran', 'Frenzy', 'Frenzy works on more of your attacks. Check your book for the details.'],
  ['Giant Killer', 'Combat', 'Veteran', '—', '+1d6 damage against creatures much bigger than you (three or more Sizes larger).'],
  ['Hard to Kill', 'Combat', 'Novice', 'Spirit d8', 'Ignore Wound penalties on rolls to avoid bleeding out or dying.'],
  ['Harder to Kill', 'Combat', 'Veteran', 'Hard to Kill', 'If something would kill you, there\'s a good chance you somehow survive.'],
  ['Improvisational Fighter', 'Combat', 'Seasoned', 'Smarts d6', 'No penalty for fighting with chairs, bottles and other things that aren\'t weapons.'],
  ['Iron Jaw', 'Combat', 'Novice', 'Vigor d8', '+2 to Soak rolls and to avoid being knocked out.'],
  ['Killer Instinct', 'Combat', 'Seasoned', '—', 'You win ties on opposed rolls, and can reroll a 1 on your skill die in them.'],
  ['Level Headed', 'Combat', 'Seasoned', 'Smarts d8', 'Draw an extra Action Card and keep the best. (The bot does this for you.)'],
  ['Improved Level Headed', 'Combat', 'Seasoned', 'Level Headed', 'Draw two extra Action Cards and keep the best.'],
  ['Marksman', 'Combat', 'Seasoned', 'Athletics or Shooting d8', 'If you don\'t move, ignore up to 2 points of penalties (range, cover and so on) on one shot.'],
  ['Martial Artist', 'Combat', 'Novice', 'Fighting d6', 'Your fists count as weapons, +1 to unarmed Fighting, and they do Str+d4.'],
  ['Martial Warrior', 'Combat', 'Seasoned', 'Martial Artist', 'Even better unarmed: bigger bonus and damage die.'],
  ['Mighty Blow', 'Combat', 'Novice', 'Wild Card, Fighting d8', 'When you are dealt a Joker, your first melee hit that turn does double damage.'],
  ['Nerves of Steel', 'Combat', 'Novice', 'Vigor d8', 'Ignore 1 point of Wound penalties.'],
  ['Improved Nerves of Steel', 'Combat', 'Novice', 'Nerves of Steel', 'Ignore 2 points of Wound penalties.'],
  ['No Mercy', 'Combat', 'Seasoned', '—', '+2 damage when you spend a Benny to reroll damage.'],
  ['Rapid Fire', 'Combat', 'Seasoned', 'Shooting d6', 'Once per turn, fire one more shot than the gun normally allows (guns that can fire more than one).'],
  ['Improved Rapid Fire', 'Combat', 'Veteran', 'Rapid Fire', 'Like Rapid Fire, but for up to two attacks per turn.'],
  ['Rock and Roll!', 'Combat', 'Seasoned', 'Shooting d8', 'If you don\'t move, ignore the recoil penalty for firing full-auto.'],
  ['Steady Hands', 'Combat', 'Novice', 'Agility d8', 'No penalty for shooting from a moving vehicle or horse, and less penalty while running.'],
  ['Sweep', 'Combat', 'Novice', 'Strength d8, Fighting d8', 'One Fighting roll at −2 hits everyone next to you, friend or foe.'],
  ['Improved Sweep', 'Combat', 'Veteran', 'Sweep', 'Like Sweep, but without the −2.'],
  ['Trademark Weapon', 'Combat', 'Novice', 'Skill d8 with that weapon', 'Pick one specific weapon: +1 to attack with it, and +1 Parry while you hold it.'],
  ['Improved Trademark Weapon', 'Combat', 'Seasoned', 'Trademark Weapon', 'Like Trademark Weapon, but +2.'],
  ['Two-Fisted', 'Combat', 'Novice', 'Agility d8', 'Attack with a weapon in each hand without the usual multi-action penalty.'],
  ['Two-Gun Kid', 'Combat', 'Novice', 'Agility d8', 'Shoot a gun in each hand without the usual multi-action penalty.'],

  // ---------- Leadership ----------
  ['Command', 'Leadership', 'Novice', 'Smarts d6', 'Allied Extras near you get +1 to recover from Shaken or Stunned.'],
  ['Command Presence', 'Leadership', 'Seasoned', 'Command', 'Your leadership Edges reach much further.'],
  ['Fervor', 'Leadership', 'Veteran', 'Spirit d8, Command', 'Allied Extras near you do +1 melee damage.'],
  ['Hold the Line!', 'Leadership', 'Seasoned', 'Smarts d8, Command', 'Allied Extras near you get +1 Toughness.'],
  ['Inspire', 'Leadership', 'Seasoned', 'Command', 'Once per turn, help everyone nearby on the same kind of roll with one Battle roll.'],
  ['Natural Leader', 'Leadership', 'Seasoned', 'Spirit d8, Command', 'Your leadership Edges work on Wild Cards (other heroes) too, not just Extras.'],
  ['Tactician', 'Leadership', 'Seasoned', 'Smarts d8, Command, Battle d6', 'At the start of a fight, draw an extra Action Card you can hand to an ally.'],
  ['Master Tactician', 'Leadership', 'Veteran', 'Tactician', 'Like Tactician, but two extra cards.'],

  // ---------- Power ----------
  ['Artificer', 'Power', 'Seasoned', 'Arcane Background', 'Put powers into objects others can use.'],
  ['Channeling', 'Power', 'Seasoned', 'Arcane Background', 'A raise when activating a power lowers its Power Point cost by 1.'],
  ['Concentration', 'Power', 'Seasoned', 'Arcane Background', 'Your powers that last a while last twice as long.'],
  ['Extra Effort', 'Power', 'Seasoned', 'Arcane Background (Gifted), Focus d6', 'Spend extra Power Points to boost your Focus total.'],
  ['Gadgeteer', 'Power', 'Seasoned', 'Arcane Background (Weird Science)', 'Once per session, throw together a gadget with a power you don\'t normally have.'],
  ['Holy/Unholy Warrior', 'Power', 'Seasoned', 'Arcane Background (Miracles), Faith d6', 'Spend Power Points to make nearby evil (or holy) supernatural creatures Shaken or worse.'],
  ['Mentalist', 'Power', 'Seasoned', 'Arcane Background (Psionics), Psionics d6', '+2 to Psionics rolls against someone resisting you.'],
  ['New Powers', 'Power', 'Novice', 'Arcane Background', 'Learn two more powers.'],
  ['Power Points', 'Power', 'Novice', 'Arcane Background', '+5 Power Points. You can take it once per Rank.'],
  ['Power Surge', 'Power', 'Novice', 'Wild Card, Arcane Background, arcane skill d8', 'When you are dealt a Joker, get back 10 Power Points.'],
  ['Rapid Recharge', 'Power', 'Seasoned', 'Spirit d6, Arcane Background', 'Get Power Points back twice as fast.'],
  ['Improved Rapid Recharge', 'Power', 'Veteran', 'Rapid Recharge', 'Get Power Points back four times as fast.'],
  ['Soul Drain', 'Power', 'Seasoned', 'Arcane Background, arcane skill d10', 'Take a level of Fatigue to get 5 Power Points right now.'],
  ['Wizard', 'Power', 'Seasoned', 'Arcane Background (Magic), Spellcasting d8', 'Spend 1 extra Power Point to change how a spell looks and feels (its trapping).'],

  // ---------- Professional ----------
  ['Ace', 'Professional', 'Novice', 'Agility d8', '+2 to Boating, Driving and Piloting, and you can spend Bennies to save your vehicle from damage.'],
  ['Acrobat', 'Professional', 'Novice', 'Agility d8, Athletics d8', 'A free reroll on Athletics for flips, balance and tumbling.'],
  ['Combat Acrobat', 'Professional', 'Seasoned', 'Acrobat', 'Attacks against you get −1 while you can move freely.'],
  ['Assassin', 'Professional', 'Novice', 'Agility d8, Fighting d6, Stealth d8', '+2 damage against foes who are Vulnerable or caught off guard.'],
  ['Investigator', 'Professional', 'Novice', 'Smarts d8, Research d8', '+2 to Research, and to Notice when looking for clues.'],
  ['Jack-of-all-Trades', 'Professional', 'Novice', 'Smarts d10', 'Roll Smarts-based skills you don\'t have at d4 without the −2.'],
  ['McGyver', 'Professional', 'Novice', 'Smarts d6, Repair d6, Notice d8', 'Build a useful gadget out of whatever is lying around.'],
  ['Mr. Fix It', 'Professional', 'Novice', 'Repair d8', '+2 to Repair, and a raise halves the time it takes.'],
  ['Scholar', 'Professional', 'Novice', 'Research d8', '+2 to two knowledge skills of your choice (Academics, Occult, Science…).'],
  ['Soldier', 'Professional', 'Novice', 'Strength d6, Vigor d6', 'Carry more gear, and reroll Vigor against heat, cold and other hardships.'],
  ['Thief', 'Professional', 'Novice', 'Agility d8, Stealth d6, Thievery d6', '+1 to Thievery, to climbing, and to sneaking around towns and cities.'],
  ['Woodsman', 'Professional', 'Novice', 'Spirit d6, Survival d8', '+2 to Survival, and to Stealth in the wild.'],

  // ---------- Social ----------
  ['Bolster', 'Social', 'Novice', 'Spirit d8', 'When you beat a foe with a Test, also clear Distracted or Vulnerable from an ally.'],
  ['Common Bond', 'Social', 'Novice', 'Wild Card, Spirit d8', 'Give your Bennies to other heroes.'],
  ['Connections', 'Social', 'Novice', '—', 'You know people in some group (a gang, a church, the army) who can help you out.'],
  ['Humiliate', 'Social', 'Novice', 'Taunt d8', 'A free reroll when you Test someone with Taunt.'],
  ['Menacing', 'Social', 'Novice', 'Bloodthirsty, Mean, Ruthless or Ugly', '+2 to Intimidation.'],
  ['Provoke', 'Social', 'Seasoned', 'Taunt d6', 'A raise on a Taunt Test also makes the foe focus on you: −2 to affect anyone else.'],
  ['Rabble-Rouser', 'Social', 'Seasoned', 'Spirit d8', 'Once per turn, Test a whole group of foes at once with Intimidation or Taunt.'],
  ['Reliable', 'Social', 'Novice', 'Spirit d8', 'A free reroll when you Support an ally.'],
  ['Retort', 'Social', 'Seasoned', 'Taunt or Intimidation d6', 'When someone fails to rattle you with a raise to spare, they become Distracted.'],
  ['Streetwise', 'Social', 'Novice', 'Smarts d6', '+2 to dealing with criminals and the underworld.'],
  ['Strong Willed', 'Social', 'Novice', 'Spirit d8', '+2 to resist Smarts and Spirit Tests (Taunt, Intimidation and so on).'],
  ['Iron Will', 'Social', 'Seasoned', 'Brave, Strong Willed', 'Even harder to rattle, and +2 to resist mind-affecting powers.'],
  ['Work the Room', 'Social', 'Novice', 'Spirit d8', 'Once per turn, roll an extra die when you Support someone with Persuasion or Performance.'],
  ['Work the Crowd', 'Social', 'Seasoned', 'Work the Room', 'Like Work the Room, but two extra dice.'],

  // ---------- Weird ----------
  ['Beast Bond', 'Weird', 'Novice', '—', 'Spend your Bennies on animals you control.'],
  ['Beast Master', 'Weird', 'Novice', 'Spirit d8', 'Animals like you, and you have a loyal animal companion.'],
  ['Champion', 'Weird', 'Novice', 'Spirit d8, Fighting d6', '+2 damage against supernaturally evil creatures.'],
  ['Chi', 'Weird', 'Veteran', 'Martial Warrior', 'Once per fight: reroll a failed attack, make a foe reroll a hit, or add +d6 to an unarmed hit.'],
  ['Danger Sense', 'Weird', 'Novice', '—', 'A sixth sense: a Notice roll at +2 to spot an ambush just before it happens.'],
  ['Healer', 'Weird', 'Novice', 'Spirit d8', '+2 to all Healing rolls, magical or not.'],
  ['Liquid Courage', 'Weird', 'Novice', 'Vigor d8', 'A strong drink makes you tougher for a while and lets you ignore a Wound penalty.'],
  ['Scavenger', 'Weird', 'Novice', 'Notice d8', 'Once per fight, find just the item you need (ammo, a weapon, a medkit).'],

  // ---------- Legendary ----------
  ['Followers', 'Legendary', 'Legendary', 'Wild Card', 'A band of loyal followers joins you.'],
  ['Professional', 'Legendary', 'Legendary', 'd12 in the chosen trait', 'One trait at d12 becomes d12+1.'],
  ['Expert', 'Legendary', 'Legendary', 'Professional in that trait', 'That trait becomes d12+2.'],
  ['Master', 'Legendary', 'Legendary', 'Wild Card, Expert in that trait', 'Your Wild Die is a d10 instead of a d6 for that trait.'],
  ['Sidekick', 'Legendary', 'Legendary', '—', 'A Wild Card sidekick joins you and grows with you.'],
  ['Tough as Nails', 'Legendary', 'Legendary', 'Vigor d8', 'You can take four Wounds instead of three.'],
  ['Tougher than Nails', 'Legendary', 'Legendary', 'Tough as Nails, Vigor d12', 'You can take five Wounds.'],
  ['Weapon Master', 'Legendary', 'Legendary', 'Fighting d12', '+1 Parry, and a bonus damage die on melee hits.'],
  ['Master of Arms', 'Legendary', 'Legendary', 'Weapon Master', '+2 Parry, and a bigger bonus damage die.'],
];

export const EDGE_TYPES = ['Background', 'Combat', 'Leadership', 'Power', 'Professional', 'Social', 'Weird', 'Legendary'];

export const EDGES = Object.fromEntries(E.map(([name, type, rank, reqs, text]) => [name, { name, type, rank, reqs, text }]));

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function findEdge(name) {
  const n = norm(name);
  return Object.values(EDGES).find((e) => norm(e.name) === n) ?? null;
}

/** Search names first, then what the Edge does. */
export function searchEdges(query) {
  const q = norm(query);
  if (!q) return Object.keys(EDGES);
  const scored = Object.values(EDGES).map((e) => {
    const name = norm(e.name);
    let score = 0;
    if (name === q) score = 100;
    else if (name.startsWith(q)) score = 50;
    else if (name.includes(q)) score = 30;
    else if (norm(`${e.text} ${e.type}`).includes(q)) score = 10;
    return [e.name, score];
  });
  return scored.filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
}

/** Does this character's Edge text list the Edge? ("Improved Block" doesn't count as "Block".) */
export function hasEdge(edgesText, name) {
  return String(edgesText ?? '').split(/[,;\n]/).some((e) => norm(e) === norm(name));
}
