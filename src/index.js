import 'dotenv/config';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { openDb } from './db.js';
import { commands, commandData, modalHandlers, autocompleteOverrides, buttonHandlers } from './commands/index.js';
import { autocomplete, ephemeral } from './util.js';
import { setupServer } from './serverSetup.js';
import { getDmScreenChannel } from './sheetsChannel.js';
import { makePlain, wantsPlain } from './plainText.js';
import { startScheduler } from './schedule.js';
import { refreshScheduleCard } from './scheduleChannel.js';
import { ensureBuilderCard } from './heroBuilder.js';
import { ensureVoiceChannelsQuietly } from './voice.js';
import { startBackups } from './backup.js';
import { writePidFile, removePidFile } from './pidFile.js';

if (!process.env.DISCORD_TOKEN) {
  console.error('Missing DISCORD_TOKEN. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const dbPath = process.env.DB_PATH ?? './data/bot.db';
const db = openDb(dbPath);
startBackups(db, dbPath);
// Slash commands only need the Guilds intent: no privileged intents, no message content.
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const ctx = { db, client, dbPath };

client.once(Events.ClientReady, (c) => {
  console.log(`Logged in as ${c.user.tag}, serving ${c.guilds.cache.size} server(s).`);
  // View/Send/Embed/History/Manage Messages, plus Manage Channels and Manage Roles for the server setup.
  console.log(`Invite me to a server: https://discord.com/oauth2/authorize?client_id=${c.application.id}&scope=bot+applications.commands&permissions=271674384`);
  startScheduler(client, db);
  // Bring each #next-game card up to date (and make the channel where a game is already scheduled).
  for (const s of db.allSchedules()) refreshScheduleCard(client, db, s.guild_id, { create: true });
  // Put the "Make my hero" buttons in each #how-to-play (servers set up before they existed get them now).
  for (const g of c.guilds.cache.values()) {
    ensureBuilderCard(client, db, g.id);
    ensureVoiceChannelsQuietly(client, db, g.id); // servers set up before voice channels existed
  }
  // Keep every server's commands up to date with this version (they're only sent on joining otherwise).
  if (process.env.REFRESH_COMMANDS !== 'false') {
    Promise.allSettled(c.guilds.cache.map((g) => g.commands.set(commandData))).then((results) => {
      const failed = results.filter((r) => r.status === 'rejected');
      console.log(`[commands] up to date in ${results.length - failed.length} of ${results.length} server(s).`);
      for (const f of failed) console.warn(`[commands] could not update one server: ${f.reason?.message ?? f.reason}`);
    });
  }
});

// Invited to a new server: register the slash commands there, then set the server up.
// Set AUTO_SETUP=false in .env to only register commands and leave the channels alone.
client.on(Events.GuildCreate, async (guild) => {
  console.log(`Joined ${guild.name} (${guild.id}).`);
  try {
    await guild.commands.set(commandData);
  } catch (err) {
    console.warn(`[join] could not register commands in ${guild.id}: ${err.message}`);
  }
  if (process.env.AUTO_SETUP === 'false') return;
  try {
    const { lines, problems } = await setupServer({ guild, client, db });
    console.log(`[join] set up ${guild.id}: ${lines.length} step(s) done, ${problems.length} problem(s).`);
    // Tell the GMs what happened, where only they can see it.
    const screen = await getDmScreenChannel(client, db, guild.id);
    const note = ['👋 **Thanks for inviting me!** I set the server up:', ...lines];
    if (problems.length) note.push('', '⚠️ Some steps need a permission I don\'t have:', ...problems.map((p) => `• ${p}`), 'Fix my role\'s permissions, then run `/dm setup-server`.');
    note.push('', 'Next: `/gm campaign new` to start a game, or `/tutorial start` in the table channel for a practice run.');
    await screen?.send({ content: note.join('\n').slice(0, 2000), allowedMentions: { parse: [] } });
  } catch (err) {
    console.warn(`[join] setup failed in ${guild.id}: ${err.message}`);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.inGuild()) {
    if (interaction.isRepliable()) await interaction.reply(ephemeral('Use me inside a server.')).catch(() => {});
    return;
  }
  try {
    if (interaction.isAutocomplete()) {
      const override = autocompleteOverrides.get(interaction.commandName);
      return await (override ? override(interaction, db) : autocomplete(interaction, db));
    }
    if (wantsPlain(db, interaction.guildId, interaction.user.id)) makePlain(interaction);
    if (interaction.isModalSubmit()) {
      const id = interaction.customId;
      const handler = modalHandlers.get(id) ?? modalHandlers.get(`${id.split(':')[0]}:`);
      return await handler?.(interaction, ctx);
    }
    if (interaction.isButton() || interaction.isStringSelectMenu()) {
      const handler = buttonHandlers.find(([prefix]) => interaction.customId.startsWith(prefix))?.[1];
      return await handler?.(interaction, ctx);
    }
    if (!interaction.isChatInputCommand()) return;
    const command = commands.get(interaction.commandName);
    if (!command) return;
    await command.execute(interaction, ctx);
  } catch (err) {
    console.error(`Error handling ${interaction.commandName ?? interaction.customId}:`, err);
    if (interaction.isAutocomplete()) return interaction.respond([]).catch(() => {});
    const msg = ephemeral('⚠️ Something went wrong running that command. The details are in the bot console.');
    if (interaction.deferred || interaction.replied) await interaction.followUp(msg).catch(() => {});
    else await interaction.reply(msg).catch(() => {});
  }
});

// Tell the manager app (and anyone else) that the bot is running, and tidy up on the way out.
writePidFile();
process.on('exit', () => removePidFile());

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log('Shutting down.');
  client.destroy();
  try { db.raw.close(); } catch { /* already closed */ }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
// The manager app asks politely over its IPC channel (Windows has no real SIGINT for child processes).
process.on('message', (m) => { if (m === 'shutdown') shutdown(); });

client.login(process.env.DISCORD_TOKEN);
