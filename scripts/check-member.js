// Read-only: find user ids the bot knows (from its database) ending in the given digits, and show their roles
// and what they can see. Usage: node scripts/check-member.js 2144
import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import { REST, Routes, PermissionsBitField } from 'discord.js';

const suffix = process.argv[2];
const sqlite = new DatabaseSync(process.env.DB_PATH ?? 'data/bot.db', { readOnly: true });
const ids = new Set();
for (const { name } of sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
  for (const { name: col } of sqlite.prepare(`PRAGMA table_info("${name}")`).all()) {
    if (!/user|owner|starter|_by$/i.test(col)) continue;
    for (const r of sqlite.prepare(`SELECT DISTINCT "${col}" AS v FROM "${name}"`).all()) if (r.v) ids.add(String(r.v));
  }
  // JSON state (e.g. the tutorial) may hold ids too.
  for (const { name: col } of sqlite.prepare(`PRAGMA table_info("${name}")`).all()) {
    if (!/state|stats|notes/.test(col)) continue;
    for (const r of sqlite.prepare(`SELECT "${col}" AS v FROM "${name}"`).all()) for (const m of String(r.v ?? '').matchAll(/\d{17,20}/g)) ids.add(m[0]);
  }
}
const matches = [...ids].filter((i) => i.endsWith(suffix));
if (!matches.length) {
  console.log(`No id ending ${suffix} in the bot's database.`);
  process.exit(0);
}

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
const g = process.env.GUILD_ID;
const roleList = await rest.get(Routes.guildRoles(g));
const roles = new Map(roleList.map((r) => [r.id, r]));
const channels = await rest.get(Routes.guildChannels(g));
const guild = await rest.get(Routes.guild(g));

for (const id of matches) {
  const m = await rest.get(Routes.guildMember(g, id)).catch(() => null);
  if (!m) { console.log(`...${id.slice(-4)}: not in the server`); continue; }
  const mine = [g, ...m.roles];
  let base = 0n;
  for (const r of mine) base |= BigInt(roles.get(r)?.permissions ?? 0);
  const admin = id === guild.owner_id || new PermissionsBitField(base).has('Administrator');
  console.log(`...${id.slice(-4)}: roles ${m.roles.map((r) => roles.get(r)?.name).join(', ') || '(none)'}${id === guild.owner_id ? ' (OWNER)' : ''}${admin ? ' [sees everything: admin/owner]' : ''}`);
  const V = PermissionsBitField.Flags.ViewChannel;
  const sees = [];
  for (const c of channels) {
    if (admin) { sees.push(c.name); continue; }
    let p = base;
    const ow = new Map(c.permission_overwrites.map((o) => [o.id, o]));
    const e = ow.get(g);
    if (e) p = (p & ~BigInt(e.deny)) | BigInt(e.allow);
    let a = 0n; let d = 0n;
    for (const r of m.roles) if (ow.has(r)) { a |= BigInt(ow.get(r).allow); d |= BigInt(ow.get(r).deny); }
    p = (p & ~d) | a;
    const own = ow.get(id);
    if (own) p = (p & ~BigInt(own.deny)) | BigInt(own.allow);
    if (p & V) sees.push(c.type === 4 ? `[${c.name}]` : `#${c.name}`);
  }
  console.log(`  can see: ${sees.join(', ') || '(nothing)'}`);
}
