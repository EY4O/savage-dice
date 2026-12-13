// Read-only check of a server's roles and the bot's channels. Prints names and permissions, never the token.
// Usage: node scripts/inspect-server.js
import 'dotenv/config';
import { REST, Routes, PermissionsBitField } from 'discord.js';
import { openDb } from '../src/db.js';

const guildId = process.env.GUILD_ID;
const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
const db = openDb(process.env.DB_PATH ?? 'data/bot.db');
const s = db.getSettings(guildId);

const guild = await rest.get(Routes.guild(guildId));
const roles = await rest.get(Routes.guildRoles(guildId));
const channels = await rest.get(Routes.guildChannels(guildId));
const roleName = new Map(roles.map((r) => [r.id, r.name]));
const perms = (bits) => new PermissionsBitField(BigInt(bits));

console.log(`Owner is the server owner id ending ...${guild.owner_id.slice(-4)}`);
console.log('\nRoles (top first):');
for (const r of [...roles].sort((a, b) => b.position - a.position)) {
  const p = perms(r.permissions);
  const flags = ['Administrator', 'ManageGuild', 'ManageChannels', 'ManageRoles'].filter((f) => p.has(f));
  const tags = [r.id === s.gm_role_id ? 'BOT GM ROLE' : '', r.managed ? 'bot/integration' : ''].filter(Boolean);
  console.log(`  ${r.position}. ${r.name} ${flags.length ? `[${flags.join(', ')}]` : ''} ${tags.length ? `<- ${tags.join(', ')}` : ''}`);
}

console.log('\nSettings:', Object.fromEntries(Object.entries(s).filter(([k]) => k.endsWith('_id')).map(([k, v]) => [k, v ? (channels.find((c) => c.id === v)?.name ?? roleName.get(v) ?? `${v} (missing)`) : null])));

for (const key of ['category_id', 'dm_screen_channel_id', 'sheets_channel_id']) {
  const ch = channels.find((c) => c.id === s[key]);
  if (!ch) continue;
  console.log(`\n#${ch.name} overwrites:`);
  for (const o of ch.permission_overwrites) {
    const who = o.type === 0 ? `role ${roleName.get(o.id) ?? o.id}` : `member ...${o.id.slice(-4)}${o.id === guild.owner_id ? ' (owner)' : ''}`;
    console.log(`  ${who}: allow [${perms(o.allow).toArray().join(', ')}] deny [${perms(o.deny).toArray().join(', ')}]`);
  }
}
