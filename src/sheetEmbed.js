import { EmbedBuilder, escapeMarkdown } from 'discord.js';
import { ATTRIBUTES, ATTRIBUTE_NAMES, rank, parryOf, toughnessOf, statusLine } from './swade.js';

const COLORS = [0x3ba55d, 0xfaa61a, 0xf47b20, 0xed4245];

function clip(text, max = 1024) {
  const t = String(text ?? '').trim();
  if (!t) return '—';
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function skillsText(skills) {
  const entries = Object.entries(skills).sort(([a], [b]) => a.localeCompare(b));
  return entries.length ? entries.map(([k, v]) => `${escapeMarkdown(k)} ${v}`).join(', ') : '—';
}

function attacksText(list) {
  if (!list.length) return '—';
  return list
    .map((w) => `**${escapeMarkdown(w.name)}** (${w.skill}) ${w.damage}${w.ap ? `, AP ${w.ap}` : ''}${w.range ? `, Range ${w.range}` : ''}`)
    .join('\n');
}

export const money = (n) => `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US')}`;

/** "Rope ×2 (50 ft), Torch ×5" */
export function itemsText(items) {
  return items.map((i) => `${escapeMarkdown(i.name)}${i.qty > 1 ? ` ×${i.qty}` : ''}${i.note ? ` (${escapeMarkdown(i.note)})` : ''}`).join(', ');
}

function attributeLine(e) {
  return ATTRIBUTES.map((a) => `${ATTRIBUTE_NAMES[a]} ${e[a]}`).join(' · ');
}

export function sheetEmbed(char) {
  const parry = parryOf(char);
  const tough = toughnessOf(char);
  const embed = new EmbedBuilder()
    .setTitle(`★ ${char.name}`)
    .setDescription(
      [
        `${rank(char.advances)} (${char.advances} advances)${char.concept ? ` · ${escapeMarkdown(char.concept)}` : ''}`,
        `Played by <@${char.user_id}>${char.active ? '' : ' · *(not active)*'}`,
        statusLine(char),
      ].join('\n'),
    )
    .setColor(char.incapacitated ? 0x4b4b4b : COLORS[Math.min(char.wounds, 3)])
    .addFields(
      { name: 'Attributes', value: attributeLine(char) },
      { name: 'Pace', value: String(char.pace), inline: true },
      { name: 'Parry', value: String(parry), inline: true },
      { name: 'Toughness', value: `${tough}${char.armor ? ` (${char.armor})` : ''}`, inline: true },
      { name: '🪙 Bennies', value: String(char.bennies), inline: true },
    );
  if (char.max_pp > 0) embed.addFields({ name: '✨ Power Points', value: `${char.power_points}/${char.max_pp}`, inline: true });
  if (char.money != null) embed.addFields({ name: '💰 Money', value: money(char.money), inline: true });
  embed.addFields(
    { name: 'Skills', value: clip(skillsText(char.skills)) },
    { name: 'Weapons', value: clip(attacksText(char.weapons)) },
    { name: 'Edges', value: clip(escapeMarkdown(char.edges)), inline: true },
    { name: 'Hindrances', value: clip(escapeMarkdown(char.hindrances)), inline: true },
  );
  if (char.items?.length) embed.addFields({ name: '🎒 Gear', value: clip(itemsText(char.items)) });
  else if (char.gear) embed.addFields({ name: '🎒 Gear', value: clip(escapeMarkdown(char.gear)) });
  if (char.notes) embed.addFields({ name: 'Notes', value: clip(escapeMarkdown(char.notes)) });
  embed.setFooter({ text: `Updated ${char.updated_at} UTC` });
  return embed;
}

export function npcEmbed(npc) {
  const embed = new EmbedBuilder()
    .setTitle(`${npc.wild_card ? '★ ' : ''}${npc.name}`)
    .setDescription(`${npc.wild_card ? 'Wild Card' : 'Extra'}\n${statusLine(npc, { wildCard: Boolean(npc.wild_card) })}${npc.wild_card ? ` · 🪙 ${npc.bennies}` : ''}`)
    .setColor(npc.incapacitated ? 0x4b4b4b : npc.wild_card ? 0x9b59b6 : 0x95a5a6)
    .addFields(
      { name: 'Attributes', value: attributeLine(npc) },
      { name: 'Skills', value: clip(skillsText(npc.skills)) },
      { name: 'Pace', value: String(npc.pace), inline: true },
      { name: 'Parry', value: String(npc.parry), inline: true },
      { name: 'Toughness', value: `${npc.toughness}${npc.armor ? ` (${npc.armor})` : ''}`, inline: true },
      { name: 'Attacks', value: clip(attacksText(npc.attacks)) },
    );
  if (npc.edges) embed.addFields({ name: 'Edges', value: clip(escapeMarkdown(npc.edges)), inline: true });
  if (npc.hindrances) embed.addFields({ name: 'Hindrances', value: clip(escapeMarkdown(npc.hindrances)), inline: true });
  if (npc.gear) embed.addFields({ name: 'Gear', value: clip(escapeMarkdown(npc.gear)) });
  if (npc.notes) embed.addFields({ name: 'Notes', value: clip(escapeMarkdown(npc.notes)) });
  return embed;
}
