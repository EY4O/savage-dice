// Read-only: who has a personal overwrite on #dm-screen, their roles, and which roles can view channels server-wide.
import 'dotenv/config';
import { REST, Routes, PermissionsBitField } from 'discord.js';

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
const g = process.env.GUILD_ID;
const roleList = await rest.get(Routes.guildRoles(g));
const roles = new Map(roleList.map((r) => [r.id, r.name]));
const channels = await rest.get(Routes.guildChannels(g));

console.log('Server-wide View Channels per role:');
for (const r of roleList) console.log(`  ${r.name}: ${new PermissionsBitField(BigInt(r.permissions)).has('ViewChannel') ? 'yes' : 'NO'}`);

const ids = channels.find((c) => c.name === 'dm-screen').permission_overwrites.filter((o) => o.type === 1).map((o) => o.id);
console.log('\nPeople with personal access to #dm-screen:');
for (const id of ids) {
  const m = await rest.get(Routes.guildMember(g, id)).catch(() => null);
  console.log(`  ...${id.slice(-4)}: ${m?.user?.bot ? 'BOT' : 'person'}; roles: ${m ? m.roles.map((r) => roles.get(r)).join(', ') || '(none)' : '?'}`);
}

const everyone = await rest.get(`${Routes.guildMembers(g)}?limit=100`).catch((e) => ({ error: e.message }));
console.log('\nAll members and their roles:');
if (everyone.error) console.log(`  (can't list members: ${everyone.error})`);
else for (const m of everyone) console.log(`  ...${m.user.id.slice(-4)}${m.user.bot ? ' (bot)' : ''}: ${m.roles.map((r) => roles.get(r)).join(', ') || '(no roles)'}`);

console.log('\nChannels and their role overwrites:');
for (const c of channels.sort((a, b) => a.position - b.position)) {
  const ow = c.permission_overwrites.filter((o) => o.type === 0).map((o) => {
    const a = new PermissionsBitField(BigInt(o.allow)).has('ViewChannel') ? '+view' : '';
    const d = new PermissionsBitField(BigInt(o.deny)).has('ViewChannel') ? '-view' : '';
    return a || d ? `${roles.get(o.id)} ${a}${d}` : null;
  }).filter(Boolean);
  console.log(`  ${c.type === 4 ? '[category]' : '#'}${c.name}${c.parent_id ? ` (in ${channels.find((p) => p.id === c.parent_id)?.name})` : ''}: ${ow.join(', ') || 'no view overrides'}`);
}
