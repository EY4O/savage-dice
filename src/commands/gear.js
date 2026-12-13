// /gear: what a hero carries, and their money. Players change their own; a GM can hand out loot
// to anyone with `player:`. Shown on the sheet, in #character-sheets and in the hero's room.
import { SlashCommandBuilder } from 'discord.js';
import { ephemeral, esc, resolveCharacter } from '../util.js';
import { syncCharacter } from '../sheetsChannel.js';
import { itemsText, money } from '../sheetEmbed.js';

const MAX_ITEMS = 50;
const nameOpt = (o) => o.setName('name').setDescription('Which character (default: your active one)').setAutocomplete(true);
const playerOpt = (o) => o.setName('player').setDescription("GM: another player's character (to hand out loot)");
const itemOpt = (o) => o.setName('item').setDescription('e.g. Rope, Healing potion, Lantern').setRequired(true).setAutocomplete(true).setMaxLength(60);

export const data = new SlashCommandBuilder()
  .setName('gear')
  .setDescription('Your hero\'s gear and money')
  .addSubcommand((s) => s.setName('list').setDescription('What a hero carries, and their money')
    .addStringOption(nameOpt).addUserOption((o) => o.setName('player').setDescription("Someone else's character")))
  .addSubcommand((s) => s.setName('add').setDescription('Pick something up, buy it, or get it as loot')
    .addStringOption(itemOpt)
    .addIntegerOption((o) => o.setName('qty').setDescription('How many (default 1)').setMinValue(1).setMaxValue(9999))
    .addStringOption((o) => o.setName('note').setDescription('e.g. "50 ft", "3 doses", "+1 Parry"').setMaxLength(100))
    .addIntegerOption((o) => o.setName('cost').setDescription('Bought it? Take this much money off too').setMinValue(0).setMaxValue(10_000_000))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('remove').setDescription('Use up, drop, sell or give away something')
    .addStringOption(itemOpt)
    .addIntegerOption((o) => o.setName('qty').setDescription('How many (default: all of them)').setMinValue(1).setMaxValue(9999))
    .addIntegerOption((o) => o.setName('sold_for').setDescription('Sold it? Add this much money').setMinValue(0).setMaxValue(10_000_000))
    .addStringOption(nameOpt).addUserOption(playerOpt))
  .addSubcommand((s) => s.setName('money').setDescription('Spend or gain money, or set it (heroes usually start with $500)')
    .addIntegerOption((o) => o.setName('change').setDescription('e.g. -20 to spend, 150 for a reward').setMinValue(-10_000_000).setMaxValue(10_000_000))
    .addIntegerOption((o) => o.setName('set').setDescription('Set it to exactly this').setMinValue(0).setMaxValue(100_000_000))
    .addStringOption((o) => o.setName('reason').setDescription('e.g. "Paid the ferryman"').setMaxLength(100))
    .addStringOption(nameOpt).addUserOption(playerOpt));

/** Turn the old free-text gear ("Rope, Torches x5") into a list the first time /gear is used. */
export function itemsOf(char) {
  if (char.items?.length || !char.gear?.trim()) return [...(char.items ?? [])];
  return char.gear.split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean).slice(0, MAX_ITEMS).map((t) => {
    const m = /^(.*?)\s*[x×]\s*(\d+)$/i.exec(t) ?? /^(\d+)\s*[x×]?\s+(.*)$/i.exec(t);
    if (!m) return { name: t.slice(0, 60), qty: 1 };
    const [name, qty] = /^\d+$/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
    return { name: name.slice(0, 60), qty: Math.max(1, Number(qty)) };
  });
}

const find = (items, name) => items.findIndex((i) => i.name.toLowerCase() === name.trim().toLowerCase());
const moneyLine = (char, m) => (m == null ? '' : ` **${esc(char.name)}** has ${money(m)}.`);

async function save(ctx, char, changes) {
  const updated = ctx.db.updateCharacter(char.id, { ...changes, gear: '' });
  await syncCharacter(ctx.client, ctx.db, updated);
  return updated;
}

export async function execute(interaction, ctx) {
  const { db } = ctx;
  const o = interaction.options;
  const sub = o.getSubcommand();
  const { char, error } = resolveCharacter(interaction, db, sub === 'list' ? 'read' : 'write');
  if (error) return interaction.reply(ephemeral(error));
  const items = itemsOf(char);

  if (sub === 'list') {
    const lines = [`🎒 **${esc(char.name)}**`, items.length ? itemsText(items) : '*Nothing yet.* Add things with `/gear add`.'];
    lines.push(`💰 ${char.money == null ? 'Money not set yet: `/gear money set:500`' : money(char.money)}`);
    return interaction.reply({ content: lines.join('\n').slice(0, 2000), flags: o.getBoolean?.('secret') ? 64 : undefined });
  }

  if (sub === 'add') {
    const name = o.getString('item', true).trim();
    const qty = o.getInteger('qty') ?? 1;
    const note = o.getString('note')?.trim();
    const cost = o.getInteger('cost');
    const i = find(items, name);
    if (i >= 0) {
      items[i] = { ...items[i], qty: items[i].qty + qty, ...(note ? { note } : {}) };
    } else {
      if (items.length >= MAX_ITEMS) return interaction.reply(ephemeral(`That's ${MAX_ITEMS} different things already. Remove something first.`));
      items.push({ name, qty, ...(note ? { note } : {}) });
    }
    const m = cost != null ? (char.money ?? 0) - cost : char.money;
    await save(ctx, char, { items, ...(cost != null ? { money: m } : {}) });
    const total = items[i >= 0 ? i : items.length - 1].qty;
    const paid = cost != null ? ` Paid ${money(cost)}.${moneyLine(char, m)}${m < 0 ? ' ⚠️ That\'s less than nothing!' : ''}` : '';
    return interaction.reply({ content: `🎒 **${esc(char.name)}** got ${qty > 1 ? `${qty} × ` : ''}**${esc(name)}**${total > qty ? ` (now ${total})` : ''}.${paid}`, allowedMentions: { parse: [] } });
  }

  if (sub === 'remove') {
    const name = o.getString('item', true);
    const i = find(items, name);
    if (i < 0) return interaction.reply(ephemeral(`**${esc(char.name)}** has no "${esc(name)}". \`/gear list\` shows what they carry.`));
    const item = items[i];
    const qty = Math.min(o.getInteger('qty') ?? item.qty, item.qty);
    if (qty >= item.qty) items.splice(i, 1);
    else items[i] = { ...item, qty: item.qty - qty };
    const sold = o.getInteger('sold_for');
    const m = sold != null ? (char.money ?? 0) + sold : char.money;
    await save(ctx, char, { items, ...(sold != null ? { money: m } : {}) });
    const left = qty < item.qty ? ` (${item.qty - qty} left)` : '';
    return interaction.reply({ content: `🗑️ **${esc(char.name)}** no longer has ${qty > 1 ? `${qty} × ` : ''}**${esc(item.name)}**${left}.${sold != null ? ` Sold for ${money(sold)}.${moneyLine(char, m)}` : ''}`, allowedMentions: { parse: [] } });
  }

  // money
  const change = o.getInteger('change');
  const set = o.getInteger('set');
  if (change == null && set == null) return interaction.reply(ephemeral('Say how much: `change:-20` to spend, `change:150` to gain, or `set:500`.'));
  const before = char.money ?? 0;
  const after = set ?? before + change;
  await save(ctx, char, { money: after, items });
  const reason = o.getString('reason') ? ` (${esc(o.getString('reason'))})` : '';
  const what = set != null ? `now has ${money(after)}` : change >= 0 ? `gained ${money(change)}, now ${money(after)}` : `spent ${money(-change)}, now ${money(after)}`;
  return interaction.reply({ content: `💰 **${esc(char.name)}** ${what}${reason}.${after < 0 ? ' ⚠️ That\'s less than nothing!' : ''}`, allowedMentions: { parse: [] } });
}

/** `item` completes from the hero's own gear (typing something new is fine too). */
export function autocompleteGear(interaction, db, fallback) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== 'item') return fallback(interaction, db);
  const ownerId = interaction.options.get('player')?.value ?? interaction.user.id;
  const char = db.getCharacter(interaction.guildId, ownerId, interaction.options.get('name')?.value || undefined);
  const typed = String(focused.value ?? '').toLowerCase();
  const list = (char ? itemsOf(char) : [])
    .filter((i) => i.name.toLowerCase().includes(typed))
    .map((i) => ({ name: `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ''}`.slice(0, 100), value: i.name.slice(0, 100) }));
  if (typed && !list.some((c) => c.value.toLowerCase() === typed)) list.unshift({ name: String(focused.value).slice(0, 100), value: String(focused.value).slice(0, 100) });
  return interaction.respond(list.slice(0, 25));
}
