// Registers the slash commands with Discord. Run once, and again whenever commands change:
//   npm run deploy
// With GUILD_ID set, commands appear in that server instantly; without it they're
// registered globally, which can take up to an hour to show up.
import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { commandData } from './commands/index.js';

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error('Set DISCORD_TOKEN and CLIENT_ID in .env first.');
  process.exit(1);
}

const rest = new REST().setToken(DISCORD_TOKEN);
const route = GUILD_ID ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID) : Routes.applicationCommands(CLIENT_ID);
const result = await rest.put(route, { body: commandData });
console.log(`Registered ${result.length} commands ${GUILD_ID ? `in server ${GUILD_ID}` : 'globally'}.`);
