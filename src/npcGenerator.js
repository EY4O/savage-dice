// /npc generate: quick, ready-to-use NPCs when the players go somewhere you didn't plan for.
// The stat lines are simple generic archetypes written for this bot, with a little random variety
// so a group of five bandits isn't five identical twins. People also get a name and a quirk to play.
import { parseDie, dieLabel, halfDie } from './swade.js';

export const ARCHETYPES = {
  bandit: {
    label: 'Bandit', people: true,
    attrs: { agility: 'd6', smarts: 'd4', spirit: 'd6', strength: 'd6', vigor: 'd6' },
    skills: { Athletics: 'd6', Fighting: 'd6', Intimidation: 'd6', Notice: 'd4', Shooting: 'd6', Stealth: 'd6' },
    armor: 1, gear: 'Leather jerkin (+1)',
    attacks: [
      { name: 'Short sword', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '' },
      { name: 'Bow', skill: 'Shooting', damage: '2d6', ap: 0, range: '12/24/48' },
    ],
  },
  guard: {
    label: 'Guard', people: true,
    attrs: { agility: 'd6', smarts: 'd6', spirit: 'd6', strength: 'd6', vigor: 'd8' },
    skills: { Athletics: 'd6', Fighting: 'd6', Intimidation: 'd6', Notice: 'd6', Shooting: 'd6' },
    armor: 2, gear: 'Chain shirt (+2)',
    attacks: [
      { name: 'Spear', skill: 'Fighting', damage: 'Str+d6', ap: 0, range: '' },
      { name: 'Crossbow', skill: 'Shooting', damage: '2d6', ap: 2, range: '10/20/40' },
    ],
  },
  cultist: {
    label: 'Cultist', people: true,
    attrs: { agility: 'd6', smarts: 'd6', spirit: 'd8', strength: 'd4', vigor: 'd6' },
    skills: { Athletics: 'd4', Fighting: 'd4', Intimidation: 'd6', Notice: 'd6', Occult: 'd6', Stealth: 'd6' },
    armor: 0, gear: 'Robes, ritual dagger',
    attacks: [{ name: 'Ritual dagger', skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '' }],
  },
  commoner: {
    label: 'Townsfolk', people: true,
    attrs: { agility: 'd6', smarts: 'd6', spirit: 'd6', strength: 'd4', vigor: 'd6' },
    skills: { Athletics: 'd4', 'Common Knowledge': 'd6', Fighting: 'd4', Notice: 'd6', Persuasion: 'd6' },
    armor: 0, gear: 'Everyday clothes, a few coins',
    attacks: [{ name: 'Fists', skill: 'Fighting', damage: 'Str', ap: 0, range: '' }],
  },
  merchant: {
    label: 'Merchant', people: true,
    attrs: { agility: 'd4', smarts: 'd8', spirit: 'd6', strength: 'd4', vigor: 'd6' },
    skills: { 'Common Knowledge': 'd6', Fighting: 'd4', Notice: 'd8', Persuasion: 'd8', Research: 'd6' },
    armor: 0, gear: 'Fine clothes, ledger, purse',
    attacks: [{ name: 'Knife', skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '' }],
  },
  captain: {
    label: 'Captain', people: true, wildCard: true,
    attrs: { agility: 'd8', smarts: 'd6', spirit: 'd8', strength: 'd8', vigor: 'd8' },
    skills: { Athletics: 'd6', Fighting: 'd8', Intimidation: 'd8', Notice: 'd6', Persuasion: 'd6', Shooting: 'd6' },
    armor: 2, gear: 'Chain shirt (+2), long sword', edges: 'Command',
    attacks: [{ name: 'Long sword', skill: 'Fighting', damage: 'Str+d8', ap: 0, range: '' }],
  },
  wolf: {
    label: 'Wolf', people: false, pace: 8,
    attrs: { agility: 'd8', smarts: 'd4', spirit: 'd6', strength: 'd6', vigor: 'd6' },
    skills: { Athletics: 'd8', Fighting: 'd6', Intimidation: 'd6', Notice: 'd10', Stealth: 'd6' },
    armor: 0, gear: '', notes: 'Animal: hunts in packs, flees when badly hurt.',
    attacks: [{ name: 'Bite', skill: 'Fighting', damage: 'Str+d4', ap: 0, range: '' }],
  },
};

const FIRST = ['Ada', 'Bram', 'Cass', 'Dov', 'Edda', 'Finn', 'Greta', 'Hob', 'Ines', 'Jory', 'Kit', 'Lusa', 'Mott', 'Nell', 'Osk', 'Pim', 'Quill', 'Rosa', 'Sten', 'Tamsin', 'Ulla', 'Vey', 'Wren', 'Yara', 'Zed'];
const LAST = ['Ashby', 'Brine', 'Coldwater', 'Dunmore', 'Fenn', 'Greaves', 'Hollow', 'Kettle', 'Larch', 'Marrow', 'Nettles', 'Oakes', 'Pike', 'Quarry', 'Rook', 'Sallow', 'Thorne', 'Underhill', 'Vane', 'Wick'];
const QUIRKS = [
  'talks too fast when nervous', 'never makes eye contact', 'hums the same tune over and over', 'laughs at their own jokes',
  'counts coins out loud', 'is suspicious of anyone with clean boots', 'chews on a stalk of straw', 'calls everyone "friend"',
  'keeps glancing at the door', 'is missing two fingers and tells a different story about it each time', 'speaks very formally',
  'is terribly superstitious', 'collects buttons', 'is overly polite, even when threatening', 'sneezes at the worst moments',
];
const WANTS = [
  'to pay off a debt', 'to get out of this town', 'news of a missing sibling', 'a quiet life', 'respect', 'revenge on an old rival',
  'to impress their boss', 'a good meal and a dry bed', 'to keep a secret buried', 'a bit of excitement',
];

const STEPS = [4, 6, 8, 10, 12];
function shift(die, by) {
  const d = parseDie(die);
  const i = Math.max(0, Math.min(STEPS.length - 1, STEPS.indexOf(d.sides) + by));
  return dieLabel({ sides: STEPS[i], bonus: d.bonus });
}
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/** One NPC record (not saved). rng is Math.random-like, so tests can make it predictable. */
export function makeNpc(kind, { name, wildCard, rng = Math.random } = {}) {
  const a = ARCHETYPES[kind];
  if (!a) throw new Error(`Unknown kind: ${kind}`);
  const attrs = { ...a.attrs };
  const skills = { ...a.skills };
  // A little variety: one trait a step better, one a step worse.
  const keys = [...Object.keys(attrs).map((k) => ['a', k]), ...Object.keys(skills).map((k) => ['s', k])];
  const [up, down] = [pick(keys, rng), pick(keys, rng)];
  if (up !== down) {
    for (const [[t, k], by] of [[up, 1], [down, -1]]) {
      if (t === 'a') attrs[k] = shift(attrs[k], by);
      else skills[k] = shift(skills[k], by);
    }
  }
  const fighting = parseDie(skills.Fighting ?? 'd4');
  const wild = wildCard ?? Boolean(a.wildCard);
  const personal = a.people ? `${pick(FIRST, rng)} ${pick(LAST, rng)}` : null;
  const notes = [
    personal ? `${personal}: ${pick(QUIRKS, rng)}; wants ${pick(WANTS, rng)}.` : '',
    a.notes ?? '',
    'Made by /npc generate.',
  ].filter(Boolean).join(' ');
  return {
    name: name ?? personal ?? a.label,
    wild_card: wild ? 1 : 0,
    ...attrs,
    skills,
    pace: a.pace ?? 6,
    parry: 2 + (skills.Fighting ? halfDie(fighting) : 0),
    toughness: 2 + halfDie(parseDie(attrs.vigor)) + a.armor,
    armor: a.armor,
    attacks: a.attacks.map((x) => ({ ...x })),
    edges: a.edges ?? '',
    gear: a.gear ?? '',
    notes,
    bennies: wild ? 2 : 0,
  };
}

/** A name not already taken in this server: "Bandit", "Bandit 2", … */
export function freeName(db, guildId, base) {
  if (!db.getNpc(guildId, base)) return base;
  for (let i = 2; ; i++) if (!db.getNpc(guildId, `${base} ${i}`)) return `${base} ${i}`;
}

/** The first free "Base 1", "Base 2", … */
function numbered(db, guildId, base) {
  for (let i = 1; ; i++) if (!db.getNpc(guildId, `${base} ${i}`)) return `${base} ${i}`;
}

/**
 * Make and save `count` NPCs. Groups of people are named after their role ("Bandit 1", "Bandit 2")
 * with the personal name kept in the notes; a single person is named by their own name.
 */
export function generateNpcs(db, guildId, { kind, count = 1, wildCard, name, rng = Math.random }) {
  const a = ARCHETYPES[kind];
  const out = [];
  for (let i = 0; i < count; i++) {
    const npc = makeNpc(kind, { wildCard, rng });
    const base = name ?? (count > 1 || !a.people ? a.label : npc.name);
    npc.name = count > 1 ? numbered(db, guildId, base) : freeName(db, guildId, base);
    out.push(db.createNpc(guildId, npc));
  }
  return out;
}
