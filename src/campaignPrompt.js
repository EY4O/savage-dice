// The prompt a GM pastes into Claude or ChatGPT to get a campaign file the bot can import.
// /prep prompt sends it as a text file, with the GM's idea filled in.
import { FORMAT, VERSION } from './campaignPack.js';

const EXAMPLE = {
  format: FORMAT,
  version: VERSION,
  campaign: { name: 'The Salt Road', pitch: 'Caravan guards cross a haunted salt desert to reach the free city of Varo before the storms close the road.' },
  npcs: [
    {
      name: 'Matron Ysolde', wild_card: true, description: 'Caravan master; hired the heroes; hides a debt to the Saltborn.',
      attributes: { agility: 'd6', smarts: 'd8', spirit: 'd8', strength: 'd6', vigor: 'd6' },
      skills: { Fighting: 'd6', Persuasion: 'd10', Notice: 'd8', Riding: 'd6', Intimidation: 'd6' },
      attacks: [{ name: 'Short sword', skill: 'Fighting', damage: 'Str+d6', ap: 0 }],
      armor: 1, edges: ['Command'], hindrances: ['Greedy (Minor)'], gear: ['Ledger', 'Signet ring'],
      notes: 'Pays 200 a head at Varo. If the debt comes out she begs the heroes to keep it quiet.',
    },
    {
      name: 'Saltborn Raider', wild_card: false, description: 'Desert raider wrapped in white cloth.',
      attributes: { agility: 'd8', smarts: 'd4', spirit: 'd6', strength: 'd6', vigor: 'd6' },
      skills: { Fighting: 'd6', Shooting: 'd6', Stealth: 'd8', Notice: 'd6', Athletics: 'd6' },
      attacks: [{ name: 'Spear', skill: 'Fighting', damage: 'Str+d6' }, { name: 'Short bow', skill: 'Shooting', damage: '2d6', range: '12/24/48' }],
      armor: 1,
    },
  ],
  scenes: [
    {
      title: 'Night attack at the well', summary: 'Raiders hit the caravan while it waters at the last well.',
      gm_notes: 'Six raiders, one per hero plus two. They flee when half are down. One carries a map with the Matron\'s seal.',
      npcs: ['Saltborn Raider', 'Matron Ysolde'], loot: ['Map with the Matron\'s seal', '3 water skins'],
    },
  ],
};

export function campaignPrompt({ idea = '', sessions = null, players = null } = {}) {
  return `You are helping a Game Master prepare a Savage Worlds (Adventure Edition) campaign for a Discord dice bot called Savage Dice.
Write the campaign, then give it to me as ONE JSON file in the exact format below, so the bot can import it.

THE CAMPAIGN
${idea.trim() || '(Describe your idea here: setting, tone, what the heroes do, anything you want in it.)'}
${sessions ? `- Length: about ${sessions} game sessions.\n` : ''}${players ? `- Players: ${players} heroes.\n` : ''}- Give it a clear start, middle and end, with scenes in the order they're likely to happen.
- Each scene: what happens, what the GM should know (secrets, how foes act, what changes if the heroes win or lose), who's there, and any loot.
- Make every NPC the heroes might talk to or fight, with full stats.

STAT GUIDELINES (Savage Worlds)
- Traits are dice: d4 (poor), d6 (average), d8 (good), d10 (great), d12 (exceptional). Use d12+1 or d12+2 only for monsters.
- "wild_card": true for important named characters (bosses, rivals, key allies); false for ordinary foes and crowds ("Extras").
- Ordinary foes: mostly d6, one or two d8. Tough foes: d8s and a d10. Bosses: d10s and d12s, wild_card true.
- Skills use the core skill names: ${['Athletics', 'Fighting', 'Shooting', 'Notice', 'Stealth', 'Persuasion', 'Intimidation', 'Spellcasting', 'Faith', 'Healing', 'Survival', 'Riding', 'Taunt', 'Thievery', 'Academics', 'Occult', 'Repair', 'Common Knowledge'].join(', ')}, and so on.
- Damage: "Str+d6" for melee weapons (Strength plus a die), "2d6" style for ranged weapons and spells. "ap" is armor piercing (0 if none). "range" like "12/24/48" for ranged attacks.
- "armor" is a number (0 none, 1 leather, 2 to 3 mail, 4 plate). Parry and Toughness are worked out by the bot; leave them out.
- Creatures: put claws or bites under "attacks" (e.g. "Str+d6"), and size or special abilities in "notes".

THE FORMAT
Reply with ONLY the JSON, nothing before or after it, no comments. Use exactly these field names:
- "format": "${FORMAT}", "version": ${VERSION}
- "campaign": { "name", "pitch" (one or two sentences for the players) }
- "npcs": a list; each has "name" (unique, under 50 characters), "wild_card", "description" (one line), "attributes" (agility, smarts, spirit, strength, vigor), "skills" (name: die), "attacks" (list of {name, skill, damage, ap, range}), "armor", "pace" (6 if normal), "edges", "hindrances", "gear" (lists of short text), "notes" (for the GM).
- "scenes": a list in play order; each has "title", "summary", "gm_notes", "npcs" (names from the npcs list), "loot" (list of short text).
- A group of the same foe is ONE NPC (e.g. "Saltborn Raider"); say how many in the scene's gm_notes.

EXAMPLE (a tiny one, just to show the shape; make yours complete):
${JSON.stringify(EXAMPLE, null, 2)}
`;
}
