// Parse a pasted Savage Worlds stat block into an NPC record.
//
//   ★ Orc Chieftain            (★, *, "WC" or "Wild Card" marks a Wild Card)
//   Attributes: Agility d6, Smarts d6, Spirit d8, Strength d10, Vigor d10
//   Skills: Athletics d8, Fighting d10, Intimidation d10, Notice d6, Shooting d6, Stealth d6
//   Pace: 6; Parry: 8; Toughness: 11 (3)
//   Edges: Brawny, Command, Sweep
//   Gear: Plate chest (+3), battle axe (Str+d8), bow (Range 12/24/48, Damage 2d6)
//   Special Abilities:
//   • Infravision: Halves penalties for dark lighting.
//   • Size 1: ...
//
// It is forgiving: anything missing keeps a default, and the result says what was found.
import { ATTRIBUTES, ATTRIBUTE_NAMES, parseDie, dieLabel, canonicalSkillName, halfDie } from './swade.js';

const HEADERS = ['Attributes', 'Skills', 'Pace', 'Parry', 'Toughness', 'Hindrances', 'Edges', 'Gear', 'Special Abilities', 'Powers', 'Treasure'];

/** Text after "Header:" up to the next known header. */
function section(text, header) {
  const start = new RegExp(`(?:^|\\n|;)\\s*${header}\\s*:`, 'i').exec(text);
  if (!start) return '';
  const rest = text.slice(start.index + start[0].length);
  const next = new RegExp(`(?:^|\\n|;)\\s*(?:${HEADERS.join('|')})\\s*:`, 'i').exec(rest);
  return (next ? rest.slice(0, next.index) : rest).trim();
}

/** Split on commas that are not inside parentheses. */
function splitTop(text) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if ((ch === ',' || ch === '\n') && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const DMG_RE = /(Str(?:ength)?\s*(?:[+-]\s*\d*d\d+)*(?:\s*[+-]\s*\d+)?|\d*d\d+(?:\s*[+-]\s*\d*d\d+)*(?:\s*[+-]\s*\d+)?)/i;
const tidy = (s) => s.replace(/\s+/g, '').replace(/^strength/i, 'Str').replace(/^str/i, 'Str');

function attackFromParens(name, inner) {
  const ranged = /range/i.test(inner);
  const dmgText = ranged ? /damage\s*:?\s*([^,;)]+)/i.exec(inner)?.[1] : inner;
  const dmg = dmgText && DMG_RE.exec(dmgText);
  if (!dmg) return null;
  if (!ranged && !/str|d\d/i.test(dmg[1])) return null;
  const ap = /\bAP\s*(\d+)/i.exec(inner);
  const range = /range\s*:?\s*([\d/]+)/i.exec(inner);
  return {
    name: name.replace(/^(and|a|an)\s+/i, '').trim().replace(/^./, (c) => c.toUpperCase()),
    skill: ranged ? 'Shooting' : 'Fighting',
    damage: tidy(dmg[1]),
    ap: ap ? Number(ap[1]) : 0,
    ...(range ? { range: range[1] } : {}),
  };
}

export function parseStatBlock(rawText, nameOverride) {
  const text = rawText.replace(/[−–—]/g, '-').replace(/\r/g, '');
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const found = [];

  const firstLine = lines[0] ?? '';
  const wcMarker = /^[★☆*✪]|\bWC\b|\(wild card\)|wild card/i;
  const npc = {
    name: (nameOverride?.trim() || firstLine.replace(/^[★☆*✪]\s*/, '').replace(/\(?\bwild card\b\)?|\bWC\b/gi, '').trim()) || 'Unnamed NPC',
    wild_card: wcMarker.test(firstLine) || /^wild card$/im.test(text) ? 1 : 0,
    skills: {},
    attacks: [],
  };

  // Attributes
  const attrText = section(text, 'Attributes') || text;
  for (const a of ATTRIBUTES) {
    const m = new RegExp(`${ATTRIBUTE_NAMES[a]}\\s*:?\\s*(d\\d+(?:\\s*[+-]\\s*\\d+)?)`, 'i').exec(attrText);
    const die = m && parseDie(m[1]);
    if (die) npc[a] = dieLabel(die);
  }
  if (ATTRIBUTES.every((a) => npc[a])) found.push('attributes');

  // Skills: "Fighting d8, Language (Elvish) d6, Shooting d12+1"
  for (const part of splitTop(section(text, 'Skills'))) {
    const m = /^(.+?)\s+(d\d+(?:\s*[+-]\s*\d+)?)\.?$/i.exec(part);
    const die = m && parseDie(m[2]);
    if (die) npc.skills[canonicalSkillName(m[1])] = dieLabel(die);
  }
  if (Object.keys(npc.skills).length) found.push(`${Object.keys(npc.skills).length} skills`);

  const pace = /Pace\s*:?\s*(\d+)/i.exec(text);
  npc.pace = pace ? Number(pace[1]) : 6;
  const parry = /Parry\s*:?\s*(\d+)/i.exec(text);
  const fighting = parseDie(npc.skills.Fighting);
  npc.parry = parry ? Number(parry[1]) : 2 + (fighting ? halfDie(fighting) : 0);
  const tough = /Toughness\s*:?\s*(\d+)(?:\s*\((\d+)\))?/i.exec(text);
  npc.armor = tough?.[2] ? Number(tough[2]) : 0;
  npc.toughness = tough ? Number(tough[1]) : 2 + halfDie(parseDie(npc.vigor) ?? { sides: 4, bonus: 0 });
  if (parry) found.push(`Parry ${npc.parry}`);
  if (tough) found.push(`Toughness ${npc.toughness}${npc.armor ? ` (${npc.armor})` : ''}`);

  npc.edges = section(text, 'Edges').replace(/^[-—]+$/, '');
  npc.hindrances = section(text, 'Hindrances').replace(/^[-—]+$/, '');
  npc.gear = section(text, 'Gear');
  const special = section(text, 'Special Abilities');
  const powers = section(text, 'Powers');
  npc.notes = [special && `Special Abilities:\n${special}`, powers && `Powers: ${powers}`].filter(Boolean).join('\n').slice(0, 1800);

  // Weapons from Gear: "battle axe (Str+d8)", "bow (Range 12/24/48, Damage 2d6, AP 1)"
  for (const item of splitTop(npc.gear)) {
    const m = /^(.*?)\s*\((.*)\)\.?$/.exec(item);
    if (!m) continue;
    const atk = attackFromParens(m[1], m[2]);
    if (atk) npc.attacks.push(atk);
  }
  // Natural weapons from Special Abilities: "• Bite/Claws: Str+d6." or "Claws: Str+d4, AP 2."
  for (const line of special.split('\n')) {
    const m = /^[•\-*]?\s*([^:]{1,40}):\s*(Str(?:ength)?\s*\+\s*d\d+(?:\s*[+-]\s*\d+)?)(.*)$/i.exec(line.trim());
    if (!m) continue;
    const ap = /\bAP\s*(\d+)/i.exec(m[3]);
    npc.attacks.push({ name: m[1].trim(), skill: 'Fighting', damage: tidy(m[2]), ap: ap ? Number(ap[1]) : 0 });
  }
  if (npc.attacks.length) found.push(`${npc.attacks.length} attack(s)`);
  if (npc.wild_card) found.push('Wild Card');

  return { npc, found };
}
