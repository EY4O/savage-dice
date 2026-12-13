// Plain-language power reference for /power. Our own short summaries, not rulebook text.
// Power Point costs, ranges and modifiers can differ by setting: check your book.
//
// Each entry: [name, rank, Power Points, range, duration, what it does, what a raise adds]
// Range "Smarts" means a number of inches (tabletop squares) equal to the caster's Smarts die.

const P = [
  ['Arcane Protection', 'Novice', '1', 'Smarts', '5 rounds', 'Powers aimed at the target get −2.', '−4 instead.'],
  ['Banish', 'Veteran', '3', 'Smarts', 'Instant', 'Send a spirit, demon or summoned creature back where it came from (it resists with Spirit).', '—'],
  ['Barrier', 'Seasoned', '2', 'Smarts', '5 rounds', 'Raise a wall of stone, fire, ice or force.', 'The wall is tougher.'],
  ['Beast Friend', 'Novice', '1+', 'Smarts', '10 minutes', 'Talk to and command animals. Bigger or more animals cost more.', 'Better control.'],
  ['Blast', 'Seasoned', '3', 'Smarts ×2', 'Instant', 'An explosion: 2d6 damage to everyone in a Medium Blast Template.', '3d6 damage.'],
  ['Blind', 'Novice', '2', 'Smarts', 'Instant', 'Target gets −2 to anything that needs sight. They can shake it off with Vigor on their turn.', '−4 instead.'],
  ['Bolt', 'Novice', '1', 'Smarts ×2', 'Instant', 'A magic missile: 2d6 damage to one target.', '3d6 damage.'],
  ['Boost/Lower Trait', 'Novice', '2', 'Smarts', '5 rounds', 'Raise a friend\'s trait one die type, or lower a foe\'s (they resist with Spirit).', 'Two die types.'],
  ['Burrow', 'Novice', '2', 'Smarts', '5 rounds', 'Move through earth and stone, popping out to surprise foes.', 'Move faster.'],
  ['Burst', 'Novice', '2', 'Cone', 'Instant', 'A gout of flame, frost or energy: 2d6 damage to everyone in a Cone Template.', '3d6 damage.'],
  ['Confusion', 'Novice', '1', 'Smarts', 'Instant', 'Target becomes Distracted or Vulnerable (your choice).', 'Both.'],
  ['Damage Field', 'Seasoned', '4', 'Touch', '5 rounds', 'Anyone next to the target at the end of its turn takes 2d4 damage.', 'More damage.'],
  ['Darksight', 'Novice', '1', 'Smarts', '1 hour', 'Ignore penalties for dim light and darkness.', 'Ignore more of them.'],
  ['Deflection', 'Novice', '3', 'Smarts', '5 rounds', 'Attacks against the target get −2.', '−4 instead.'],
  ['Detect/Conceal Arcana', 'Novice', '2', 'Sight', '5 rounds (detect) / 1 hour (conceal)', 'See magic, magical creatures and enchanted items, or hide them from being seen.', 'Stronger.'],
  ['Disguise', 'Seasoned', '2', 'Touch', '10 minutes', 'Make the target look like someone else.', 'Harder to see through.'],
  ['Dispel', 'Seasoned', '1', 'Smarts', 'Instant', 'End another power (an opposed roll against whoever cast it).', '—'],
  ['Divination', 'Master', '5', 'Self', '1 minute', 'Ask the spirits (or gods, or the future) questions.', 'Clearer answers.'],
  ['Drain Power Points', 'Veteran', '2', 'Smarts', 'Instant', 'Steal Power Points from another caster.', 'Steal more.'],
  ['Elemental Manipulation', 'Novice', '1', 'Smarts', 'Instant', 'Small tricks with air, earth, fire or water: light a candle, move a puddle, raise a breeze.', '—'],
  ['Empathy', 'Novice', '1', 'Smarts', '5 rounds', 'Read someone\'s feelings: +1 to Intimidation, Performance, Persuasion and Taunt against them.', '+2 instead.'],
  ['Entangle', 'Novice', '2', 'Smarts', 'Instant', 'Vines, webs or chains hold the target: Entangled.', 'Bound instead.'],
  ['Environmental Protection', 'Novice', '2', 'Touch', '1 hour', 'Breathe underwater, ignore heat, cold or bad air.', 'Also move freely in water.'],
  ['Fear', 'Novice', '2', 'Smarts', 'Instant', 'Everyone in a Large Blast Template makes a Fear check.', 'They roll at −2.'],
  ['Fly', 'Veteran', '3', 'Touch', '5 rounds', 'The target can fly.', 'Faster.'],
  ['Growth/Shrink', 'Seasoned', '2', 'Touch', '5 rounds', 'Make the target bigger and stronger, or smaller.', 'Bigger change.'],
  ['Havoc', 'Novice', '2', 'Smarts', 'Instant', 'A blast of wind or force throws everyone in a Medium Blast or Cone around.', 'Harder to resist.'],
  ['Healing', 'Novice', '3', 'Touch', 'Instant', 'Remove a Wound taken within the last hour or so.', 'Remove two.'],
  ['Illusion', 'Novice', '3', 'Smarts', '5 rounds', 'Create a fake sight or sound.', 'Harder to see through.'],
  ['Intangibility', 'Veteran', '5', 'Touch', '5 rounds', 'Become ghostly: walk through walls and ignore normal attacks.', '—'],
  ['Invisibility', 'Seasoned', '5', 'Touch', '5 rounds', 'The target can\'t be seen: −4 to notice or attack them.', '−6 instead.'],
  ['Light/Darkness', 'Novice', '2', 'Smarts', '10 minutes', 'Fill an area with light, or with magical darkness.', 'Stronger.'],
  ['Mind Link', 'Novice', '1', 'Smarts', '30 minutes', 'Speak mind to mind with willing people.', 'Works over longer range.'],
  ['Mind Reading', 'Novice', '2', 'Smarts', 'Instant', 'Read one truthful answer from someone\'s mind (they resist with Smarts).', 'More detail.'],
  ['Mind Wipe', 'Veteran', '3', 'Smarts', 'Permanent', 'Erase or change a memory (they resist with Spirit).', 'Bigger memories.'],
  ['Object Reading', 'Seasoned', '2', 'Touch', 'Instant', 'See the past of an object: who held it and what happened around it.', 'Clearer vision.'],
  ['Protection', 'Novice', '1', 'Smarts', '5 rounds', 'Magical armor for the target.', 'More protection.'],
  ['Puppet', 'Veteran', '3', 'Smarts', '5 rounds', 'Take control of someone (they resist with Spirit).', 'Stronger control.'],
  ['Relief', 'Novice', '1', 'Touch', 'Instant', 'Remove Shaken, or ease Fatigue and pain.', 'Removes more, even Stunned.'],
  ['Resurrection', 'Heroic', '30', 'Touch', 'Instant', 'Bring the dead back to life. Rare, costly and risky.', '—'],
  ['Shape Change', 'Novice', 'varies', 'Self', '5 rounds', 'Turn into an animal. Bigger, tougher animals cost more and need higher Rank.', 'Keep more of yourself.'],
  ['Sloth/Speed', 'Novice', '2', 'Smarts', 'Instant (sloth) / 5 rounds (speed)', 'Halve a foe\'s Pace, or double a friend\'s.', 'Speed also lowers multi-action penalties.'],
  ['Slumber', 'Seasoned', '2', 'Smarts', '1 hour', 'Put people in a Medium Blast Template to sleep (they resist with Spirit).', 'Harder to resist.'],
  ['Smite', 'Novice', '2', 'Touch', '5 rounds', 'A weapon does +2 damage.', '+4 instead.'],
  ['Sound/Silence', 'Novice', '1', 'Smarts', 'Instant (sound) / 5 rounds (silence)', 'Make a sound somewhere, or silence an area.', 'Stronger.'],
  ['Speak Language', 'Novice', '1', 'Touch', '10 minutes', 'Speak and understand any language.', 'Also read and write it.'],
  ['Stun', 'Novice', '2', 'Smarts', 'Instant', 'Everyone in a Medium Blast Template must make a Vigor roll or be Stunned.', 'Vigor at −2.'],
  ['Summon Ally', 'Novice', '2+', 'Smarts', '5 rounds', 'Call up a creature or servant to fight or help. Stronger allies cost more.', 'A tougher ally.'],
  ['Telekinesis', 'Seasoned', '5', 'Smarts', '5 rounds', 'Move objects (or people) with your mind.', 'Lift heavier things.'],
  ['Teleport', 'Seasoned', '2', 'Smarts', 'Instant', 'Vanish and reappear a short distance away.', 'Go twice as far.'],
  ['Wall Walker', 'Novice', '2', 'Touch', '5 rounds', 'Walk on walls and ceilings.', 'Move at full Pace.'],
  ['Warrior\'s Gift', 'Seasoned', '4', 'Touch', '5 rounds', 'The target gains a Combat Edge for a while.', 'The Improved version.'],
  ['Zombie', 'Veteran', '3', 'Smarts', '1 hour', 'Raise a corpse as an undead servant.', 'A tougher one.'],
];

export const POWERS = Object.fromEntries(P.map(([name, rank, pp, range, duration, text, raise]) => [name, { name, rank, pp, range, duration, text, raise }]));

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Matches either half of a pair: "speed" finds Sloth/Speed. */
export function findPower(name) {
  const n = norm(name);
  return Object.values(POWERS).find((p) => norm(p.name) === n || p.name.split('/').some((part) => norm(part) === n)) ?? null;
}

export function searchPowers(query) {
  const q = norm(query);
  if (!q) return Object.keys(POWERS);
  const scored = Object.values(POWERS).map((p) => {
    const name = norm(p.name);
    let score = 0;
    if (name === q || p.name.split('/').some((part) => norm(part) === q)) score = 100;
    else if (name.startsWith(q)) score = 50;
    else if (name.includes(q)) score = 30;
    else if (norm(p.text).includes(q)) score = 10;
    return [p.name, score];
  });
  return scored.filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
}
