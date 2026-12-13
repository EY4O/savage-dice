import { MessageFlags, PermissionFlagsBits, escapeMarkdown } from 'discord.js';
import { outcomeText } from './dice.js';
import { ATTRIBUTE_NAMES, SKILLS } from './swade.js';

export const EPHEMERAL = MessageFlags.Ephemeral;
export const esc = (s) => escapeMarkdown(String(s ?? ''));

export function ephemeral(content) {
  return { content, flags: EPHEMERAL };
}

/**
 * GM-only commands (/dm, /npc) are hidden from anyone without this permission. Server setup gives it
 * to the GM role, so GMs (and admins) see those commands and players don't. A server admin can still
 * change who sees any command in Server Settings → Integrations → Savage Dice.
 */
export const GM_COMMAND_PERMISSION = PermissionFlagsBits.ManageMessages;

/** GM = anyone with Manage Server, or the role set with /dm gm-role. */
export function isGm(interaction, db) {
  if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return true;
  const { gm_role_id } = db.getSettings(interaction.guildId);
  const roles = interaction.member?.roles;
  if (!gm_role_id || !roles) return false;
  // A cached GuildMember has a role manager; a raw API member has an array of ids.
  return Array.isArray(roles) ? roles.includes(gm_role_id) : roles.cache.has(gm_role_id);
}

/** Reply with an error and return false unless the caller is a GM. */
export async function requireGm(interaction, db) {
  if (isGm(interaction, db)) return true;
  await interaction.reply(ephemeral('🎩 That command is for the GM (Manage Server permission, or the GM role).'));
  return false;
}

/** GM results: shown in the DM screen channel (players can't see it), private to the GM anywhere else. */
export function gmFlags(interaction, db) {
  const { dm_screen_channel_id } = db.getSettings(interaction.guildId);
  return interaction.channelId === dm_screen_channel_id ? undefined : EPHEMERAL;
}

/** Send a hidden GM result, then, if the `reveal` option is on, a short public line to the table. */
export async function gmReply(interaction, db, payload, publicLine) {
  const body = typeof payload === 'string' ? { content: payload.slice(0, 2000) } : payload;
  await interaction.reply({ ...body, flags: gmFlags(interaction, db), allowedMentions: { parse: [] } });
  if (publicLine && interaction.options.getBoolean?.('reveal')) {
    await interaction.followUp({ content: publicLine.slice(0, 2000), allowedMentions: { parse: [] } });
  }
}

/**
 * Find the character a command is about, from its `name` and `player` options.
 * 'read': anyone may look at anyone's character. 'write': only the owner or a GM.
 */
export function resolveCharacter(interaction, db, mode = 'write') {
  const name = interaction.options.getString('name');
  const player = interaction.options.getUser?.('player') ?? null;
  const target = player ?? interaction.user;
  if (mode === 'write' && target.id !== interaction.user.id && !isGm(interaction, db)) {
    return { error: "Only the GM (Manage Server permission, or the GM role) can change another player's character." };
  }
  const char = db.getCharacter(interaction.guildId, target.id, name);
  if (char) return { char, target };
  const whose = target.id === interaction.user.id ? 'You have' : `${esc(target.username)} has`;
  return {
    error: name
      ? `${whose} no character named **${esc(name)}**.`
      : `${whose} no active character yet. Make one with \`/sheet create\`.`,
  };
}

/** Look up a `target` option (a character id from autocomplete, or a typed name). */
export function findTarget(interaction, db, raw) {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const c = db.getById(Number(raw));
    if (c && c.guild_id === interaction.guildId) return c;
  }
  const lower = raw.trim().toLowerCase();
  return db.listCharacters(interaction.guildId).find((c) => c.name.toLowerCase() === lower) ?? null;
}

/** Look up an `npc` option (an id from autocomplete, or a typed name). */
export function findNpc(interaction, db, raw) {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const n = db.getNpcById(Number(raw));
    if (n && n.guild_id === interaction.guildId) return n;
  }
  return db.getNpc(interaction.guildId, raw.trim());
}

/** Two-line result of a Trait roll. */
export function formatTrait({ who, label, r, note }) {
  const tn = r.tn !== 4 ? ` (TN ${r.tn})` : '';
  let out = `🎲 **${esc(who)}** · ${esc(label)}${tn}\n${r.breakdown} = **${r.total}** → ${outcomeText(r)}`;
  if (note) out += `\n-# ${note}`;
  return out;
}

export function modifierNote(parts) {
  const shown = parts.filter(([, v]) => v).map(([label, v]) => `${label} ${v > 0 ? '+' : ''}${v}`);
  return shown.length ? `Modifiers: ${shown.join(', ')}` : '';
}

// ---------- autocomplete ----------

function filterChoices(list, typed) {
  const t = String(typed).toLowerCase();
  return list.filter((c) => c.name.toLowerCase().includes(t)).slice(0, 25);
}

export async function autocomplete(interaction, db) {
  const focused = interaction.options.getFocused(true);
  const o = interaction.options;
  const guildId = interaction.guildId;
  let list = [];

  const ownerId = o.get('player')?.value ?? interaction.user.id;
  const ownChar = () => {
    const name = o.get('name')?.value;
    return db.getCharacter(guildId, ownerId, name || undefined);
  };
  const npcFromOption = () => findNpc(interaction, db, String(o.get('npc')?.value ?? ''));

  switch (focused.name) {
    case 'name':
      list = db.listCharacters(guildId, ownerId).map((c) => ({ name: `${c.name}${c.active ? ' ⭐' : ''}`, value: c.name }));
      break;
    case 'target':
      list = db
        .listCharacters(guildId)
        .sort((a, b) => b.active - a.active)
        .map((c) => ({ name: `${c.name}${c.active ? '' : ' (inactive)'}`, value: String(c.id) }));
      break;
    case 'npc':
      if (!isGm(interaction, db)) break;
      list = db.listNpcs(guildId).map((n) => ({ name: `${n.wild_card ? '★ ' : ''}${n.name}`, value: String(n.id) }));
      break;
    case 'attack':
      list = (npcFromOption()?.attacks ?? []).map((a) => ({ name: `${a.name} (${a.skill}, ${a.damage})`, value: a.name }));
      break;
    case 'weapon':
      list = (ownChar()?.weapons ?? []).map((w) => ({ name: `${w.name} (${w.skill}, ${w.damage})`, value: w.name }));
      break;
    case 'trait':
    case 'skill': {
      const entity = o.get('npc') ? npcFromOption() : ownChar();
      const own = Object.entries(entity?.skills ?? {}).map(([k, v]) => ({ name: `${k} ${v}`, value: k }));
      const attrs = focused.name === 'trait' ? Object.values(ATTRIBUTE_NAMES).map((a) => ({ name: `${a}${entity?.[a.toLowerCase()] ? ` ${entity[a.toLowerCase()]}` : ''}`, value: a })) : [];
      const known = new Set(own.map((s) => s.value.toLowerCase()));
      const rest = Object.keys(SKILLS).filter((k) => !known.has(k.toLowerCase())).map((k) => ({ name: focused.name === 'trait' ? `${k} (unskilled d4-2)` : k, value: k }));
      list = [...attrs, ...own, ...rest];
      // Let people type setting skills such as "Language (Elvish)".
      if (focused.value && !list.some((c) => c.value.toLowerCase() === String(focused.value).toLowerCase())) {
        list.unshift({ name: String(focused.value), value: String(focused.value) });
      }
      break;
    }
    case 'foe': {
      // NPCs in the current fight (anyone can see who they're fighting); the GM sees every NPC.
      const inFight = new Set((db.getEncounter(guildId)?.combatants ?? []).map((c) => c.key));
      list = db.listNpcs(guildId)
        .filter((n) => inFight.has(`npc:${n.id}`) || isGm(interaction, db))
        .sort((a, b) => a.incapacitated - b.incapacitated)
        .map((n) => ({ name: `${n.name}${n.incapacitated ? ' (down)' : n.shaken ? ' (Shaken)' : ''}`, value: String(n.id) }));
      break;
    }
    case 'combatant':
      list = (db.getEncounter(guildId)?.combatants ?? []).map((c) => ({ name: c.name, value: c.key }));
      break;
    default:
      break;
  }
  return interaction.respond(filterChoices(list, focused.value).map((c) => ({ name: c.name.slice(0, 100), value: c.value.slice(0, 100) })));
}
