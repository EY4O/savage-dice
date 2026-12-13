// Campaign files: a GM (or Claude / ChatGPT, with the prompt from /prep prompt) writes the campaign
// as one JSON file, and /prep import loads it: NPCs ready to fight, and the scenes in order with
// notes and loot. This file reads and checks that JSON; nothing is saved unless it's all usable.
import { ATTRIBUTES, SKILLS, canonicalSkillName, halfDie, parseDie, dieLabel } from './swade.js';

export const FORMAT = 'savage-dice-campaign';
export const VERSION = 1;
export const LIMITS = { bytes: 512 * 1024, npcs: 150, scenes: 60, attacks: 6, text: 1500, name: 50 };

const DIE_RE = /^\d*d(4|6|8|10|12)$/i;
const isDamageTerm = (t) => /^str$/i.test(t) || /^\d+$/.test(t) || DIE_RE.test(t);

/** "Str+d6", "2d6+1", "3d6": every term a die, a number or Str. */
export function validDamage(text) {
  const t = String(text ?? '').replace(/\s+/g, '');
  if (!t) return false;
  return t.split(/[+-]/).every((part, i) => (part === '' ? i === 0 : isDamageTerm(part)));
}

/** Pull the JSON out of what an AI wrote: it often wraps it in ```json fences or adds a line before. */
export function extractJson(text) {
  const raw = String(text ?? '').replace(/^﻿/, '');
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const body = fenced ? fenced[1] : raw;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  return start >= 0 && end > start ? body.slice(start, end + 1) : body;
}

const str = (v, max = LIMITS.text) => (v == null ? '' : String(v).trim().slice(0, max));
const list = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map((x) => str(typeof x === 'object' ? x?.name ?? JSON.stringify(x) : x, 200)).filter(Boolean);

function die(value, where, errors, fallback) {
  if (value == null || value === '') return fallback;
  const d = parseDie(String(value).toLowerCase());
  if (!d) {
    errors.push(`${where}: "${value}" isn't a die (use d4, d6, d8, d10 or d12, maybe with +1)`);
    return fallback;
  }
  return dieLabel(d);
}

function int(value, where, errors, { min, max, fallback }) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    errors.push(`${where}: should be a whole number from ${min} to ${max}, not "${value}"`);
    return fallback;
  }
  return n;
}

function readNpc(raw, i, errors, warnings) {
  const where = `NPC ${i + 1}${raw?.name ? ` (${raw.name})` : ''}`;
  if (!raw || typeof raw !== 'object') {
    errors.push(`${where}: should be an object with a name and stats`);
    return null;
  }
  const name = str(raw.name, LIMITS.name);
  if (!name) errors.push(`${where}: needs a name`);
  const attrs = raw.attributes ?? raw;
  const npc = { name, wild_card: raw.wild_card === true || /wild/i.test(String(raw.type ?? '')) ? 1 : 0 };
  for (const a of ATTRIBUTES) npc[a] = die(attrs[a] ?? attrs[a[0].toUpperCase() + a.slice(1)], `${where}, ${a}`, errors, 'd6');

  npc.skills = {};
  const skills = raw.skills ?? {};
  const entries = Array.isArray(skills) ? skills.map((s) => [s?.name, s?.die]) : Object.entries(skills);
  for (const [k, v] of entries) {
    if (!k) continue;
    const skill = canonicalSkillName(String(k));
    if (!SKILLS[skill] && !SKILLS[skill.replace(/\s*\(.*\)$/, '')]) warnings.push(`${where}: "${k}" isn't a core skill; kept as written`);
    npc.skills[skill] = die(v, `${where}, ${skill}`, errors, 'd4');
  }

  npc.attacks = [];
  const attacks = Array.isArray(raw.attacks) ? raw.attacks : raw.attacks ? [raw.attacks] : [];
  if (attacks.length > LIMITS.attacks) warnings.push(`${where}: only the first ${LIMITS.attacks} attacks are kept`);
  attacks.slice(0, LIMITS.attacks).forEach((a, j) => {
    const aw = `${where}, attack ${j + 1}`;
    if (!a?.name) return errors.push(`${aw}: needs a name`);
    if (!validDamage(a.damage)) return errors.push(`${aw} (${a.name}): damage "${a.damage ?? ''}" can't be rolled (write it like Str+d6 or 2d6)`);
    const skill = canonicalSkillName(String(a.skill ?? (a.range ? 'Shooting' : 'Fighting')));
    npc.attacks.push({
      name: str(a.name, 40),
      skill,
      damage: String(a.damage).replace(/\s+/g, '').replace(/^str/i, 'Str').replace(/([+-])str/gi, '$1Str'),
      ap: int(a.ap, `${aw}, AP`, errors, { min: 0, max: 50, fallback: 0 }),
      range: str(a.range, 20),
    });
  });

  npc.pace = int(raw.pace, `${where}, pace`, errors, { min: 0, max: 48, fallback: 6 });
  npc.armor = int(raw.armor, `${where}, armor`, errors, { min: 0, max: 30, fallback: 0 });
  const fighting = parseDie(npc.skills.Fighting ?? '');
  npc.parry = int(raw.parry, `${where}, parry`, errors, { min: 0, max: 30, fallback: 2 + (fighting ? halfDie(fighting) : 0) });
  npc.toughness = int(raw.toughness, `${where}, toughness`, errors, {
    min: 1, max: 60, fallback: 2 + halfDie(parseDie(npc.vigor) ?? { sides: 4, bonus: 0 }) + npc.armor + (Number(raw.size) || 0),
  });
  npc.edges = list(raw.edges).join(', ');
  npc.hindrances = list(raw.hindrances).join(', ');
  npc.gear = list(raw.gear).join(', ');
  npc.notes = [str(raw.description ?? raw.role, 300), str(raw.notes)].filter(Boolean).join('\n');
  if (npc.wild_card) npc.bennies = int(raw.bennies, `${where}, bennies`, errors, { min: 0, max: 10, fallback: 2 });
  return npc;
}

function readScene(raw, i, errors) {
  const where = `Scene ${i + 1}`;
  if (!raw || typeof raw !== 'object') {
    errors.push(`${where}: should be an object with a title`);
    return null;
  }
  const title = str(raw.title ?? raw.name, 100);
  if (!title) errors.push(`${where}: needs a title`);
  return {
    title,
    summary: str(raw.summary ?? raw.description),
    gm_notes: str(raw.gm_notes ?? raw.notes ?? raw.secrets),
    npcs: list(raw.npcs),
    loot: list(raw.loot ?? raw.rewards),
  };
}

/**
 * Read a campaign file. Returns {pack, errors, warnings}. pack is null when it can't be used.
 * pack: {name, pitch, npcs: [db-ready NPC rows], scenes: [{title, summary, gm_notes, npcs, loot}]}
 */
export function readPack(text) {
  const errors = [];
  const warnings = [];
  if (Buffer.byteLength(String(text ?? '')) > LIMITS.bytes) return { pack: null, errors: [`The file is too big (over ${LIMITS.bytes / 1024} KB).`], warnings };
  let data;
  try {
    data = JSON.parse(extractJson(text));
  } catch (err) {
    return { pack: null, errors: [`That isn't valid JSON (${err.message}). Ask the AI to "reply with only the JSON, nothing else".`], warnings };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { pack: null, errors: ['The file should be one JSON object, starting with {.'], warnings };
  if (data.format && data.format !== FORMAT) warnings.push(`"format" says "${data.format}", expected "${FORMAT}"; reading it anyway`);
  if (data.version && Number(data.version) > VERSION) warnings.push(`made for a newer version (${data.version}); some parts may be skipped`);

  const campaign = data.campaign ?? {};
  const name = str(campaign.name ?? data.name, 80);
  if (!name) errors.push('The campaign needs a name ("campaign": {"name": "…"})');

  const rawNpcs = Array.isArray(data.npcs) ? data.npcs : [];
  const rawScenes = Array.isArray(data.scenes) ? data.scenes : [];
  if (!rawNpcs.length && !rawScenes.length) errors.push('There are no "npcs" or "scenes" to import.');
  if (rawNpcs.length > LIMITS.npcs) errors.push(`Too many NPCs (${rawNpcs.length}); the most is ${LIMITS.npcs}.`);
  if (rawScenes.length > LIMITS.scenes) errors.push(`Too many scenes (${rawScenes.length}); the most is ${LIMITS.scenes}.`);

  const npcs = rawNpcs.slice(0, LIMITS.npcs).map((n, i) => readNpc(n, i, errors, warnings)).filter(Boolean);
  const seen = new Set();
  for (const n of npcs) {
    const key = n.name.toLowerCase();
    if (key && seen.has(key)) errors.push(`Two NPCs are called "${n.name}"; names must be different`);
    seen.add(key);
  }
  const scenes = rawScenes.slice(0, LIMITS.scenes).map((s, i) => readScene(s, i, errors)).filter(Boolean);
  for (const [i, s] of scenes.entries()) {
    for (const who of s.npcs) if (!seen.has(who.toLowerCase())) warnings.push(`Scene ${i + 1} (${s.title}) mentions "${who}", who isn't in the NPC list`);
  }
  return { pack: errors.length ? null : { name, pitch: str(campaign.pitch ?? data.pitch), npcs, scenes }, errors, warnings };
}

/**
 * Save a checked pack: NPCs (new ones made; ones with the same name kept, or overwritten with replace),
 * and the scenes (the plan is replaced as a whole). Returns {made, replaced, kept}.
 */
export function importPack(db, guildId, pack, { replace = false, by = null } = {}) {
  const made = [];
  const replaced = [];
  const kept = [];
  db.transaction(() => {
    for (const npc of pack.npcs) {
      const existing = db.getNpc(guildId, npc.name);
      if (!existing) {
        db.createNpc(guildId, npc);
        made.push(npc.name);
      } else if (replace) {
        db.updateNpc(existing.id, { ...npc, wounds: 0, fatigue: 0, shaken: 0, incapacitated: 0, conditions: [] });
        replaced.push(npc.name);
      } else {
        kept.push(npc.name);
      }
    }
    db.savePrep(guildId, { name: pack.name, pitch: pack.pitch, scenes: pack.scenes }, by);
  });
  return { made, replaced, kept };
}
