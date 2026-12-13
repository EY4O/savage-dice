// One-off repair for GUILD_ID after the "setup gives the runner GM access" bug:
// re-runs server setup (Players role, role-only access to the DM Screen), and takes the bot's GM role
// back from anyone (other than the owner) whom the old setup let in personally.
import 'dotenv/config';
import { Client, Events, GatewayIntentBits, OverwriteType } from 'discord.js';
import { openDb } from '../src/db.js';
import { setupServer } from '../src/serverSetup.js';

const db = openDb(process.env.DB_PATH ?? 'data/bot.db');
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async () => {
  try {
    const guild = await client.guilds.fetch(process.env.GUILD_ID);
    const before = db.getSettings(guild.id);
    const screen = await client.channels.fetch(before.dm_screen_channel_id).catch(() => null);
    const letInPersonally = screen
      ? [...screen.permissionOverwrites.cache.values()].filter((o) => o.type === OverwriteType.Member && o.id !== client.user.id && o.id !== guild.ownerId).map((o) => o.id)
      : [];

    const { lines, problems } = await setupServer({ guild, client, db });
    console.log(lines.join('\n'));
    if (problems.length) console.log('\nPROBLEMS:\n' + problems.join('\n'));

    const gmRoleId = db.getSettings(guild.id).gm_role_id;
    for (const id of letInPersonally) {
      const m = await guild.members.fetch(id).catch(() => null);
      if (m?.roles.cache.has(gmRoleId)) {
        await m.roles.remove(gmRoleId, 'Savage Dice: setup had made this member GM by mistake');
        console.log(`Took the bot's GM role off member ...${id.slice(-4)}.`);
      }
      if (m) console.log(`Member ...${id.slice(-4)} now has: ${m.roles.cache.filter((r) => r.id !== guild.id).map((r) => r.name).join(', ') || '(no roles)'}`);
    }
  } catch (err) {
    console.error('Repair failed:', err.message);
  } finally {
    await client.destroy();
  }
});

client.login(process.env.DISCORD_TOKEN);
