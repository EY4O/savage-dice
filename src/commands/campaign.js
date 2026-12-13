// /campaign: start a new playthrough, show the current one, look back at old ones,
// and bring retired heroes back. Retiring never deletes: heroes and NPCs are saved whole.
import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { EPHEMERAL, ephemeral, esc, isGm, requireGm, gmFlags } from '../util.js';
import { removeCharacterSummary, syncCharacter } from '../sheetsChannel.js';
import { noteRetired } from '../rooms.js';
import { STARTING_BENNIES, WILD_CARD_NPC_BENNIES } from './benny.js';

const FRESH = { wounds: 0, fatigue: 0, shaken: 0, incapacitated: 0, conditions: [] };

export const data = new SlashCommandBuilder()
  .setName('campaign')
  .setDescription('Start a new playthrough, or see the current one')
  .addSubcommand((s) => s.setName('new').setDescription('GM: start a new campaign (old heroes are saved, not deleted)')
    .addStringOption((o) => o.setName('name').setDescription('Campaign name, e.g. "The Sunken Crown"').setRequired(true).setMaxLength(80))
    .addStringOption((o) => o.setName('pitch').setDescription('A line or two for the players: where, when, what it is about').setMaxLength(500))
    .addStringOption((o) => o.setName('heroes').setDescription('What happens to the current characters (default: retire them)')
      .addChoices(
        { name: 'Retire them: saved away, everyone makes new ones', value: 'retire' },
        { name: 'Keep them: same heroes, healed, Bennies reset', value: 'keep' },
      ))
    .addStringOption((o) => o.setName('npcs').setDescription('What happens to your NPC stat blocks (default: put them away)')
      .addChoices(
        { name: 'Put them away (saved)', value: 'clear' },
        { name: 'Keep them, healed', value: 'keep' },
      )))
  .addSubcommand((s) => s.setName('info').setDescription('The current campaign, its heroes, and how to join'))
  .addSubcommand((s) => s.setName('history').setDescription('Past campaigns and their saved heroes'))
  .addSubcommand((s) => s.setName('restore').setDescription('GM: bring a retired hero back into play')
    .addStringOption((o) => o.setName('hero').setDescription('Saved hero').setRequired(true).setAutocomplete(true)));

const date = (sqlTime) => (sqlTime ? `<t:${Math.floor(Date.parse(`${sqlTime.replace(' ', 'T')}Z`) / 1000)}:D>` : '?');

/** The public welcome card: what the campaign is and how to join. */
export function campaignEmbed(campaign, party) {
  const embed = new EmbedBuilder()
    .setColor(0xc9a227)
    .setTitle(`🎬 ${campaign ? esc(campaign.name) : 'No campaign yet'}`);
  if (campaign?.pitch) embed.setDescription(esc(campaign.pitch));
  if (!campaign) embed.setDescription('The GM can start one with `/gm campaign new`.');

  embed.addFields({
    name: party.length ? `🛡️ The heroes (${party.length})` : '🛡️ The heroes',
    value: party.length
      ? party.map((c) => `• **${esc(c.name)}**${c.concept ? `, ${esc(c.concept)}` : ''} (<@${c.user_id}>)`).join('\n').slice(0, 1024)
      : 'Nobody yet. Be the first!',
  });
  embed.addFields({
    name: '✨ How to join',
    value: [
      '**1.** Make your hero: `/sheet create name:YourHero`',
      '**2.** Add skills: `/sheet skill skill:Fighting die:d6`',
      '**3.** Add a weapon: `/sheet weapon-add weapon:Sword damage:Str+d8`',
      '**4.** New to the game? `/help` walks you through everything.',
    ].join('\n'),
  });
  if (campaign) embed.setFooter({ text: 'Savage Dice · Savage Worlds Adventure Edition' }).setTimestamp(Date.parse(`${campaign.started_at.replace(' ', 'T')}Z`));
  return embed;
}

export async function execute(interaction, ctx) {
  const { db, client } = ctx;
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (sub === 'info') {
    return interaction.reply({ embeds: [campaignEmbed(db.currentCampaign(guildId), db.party(guildId))], allowedMentions: { parse: [] } });
  }

  if (sub === 'history') {
    const list = db.listCampaigns(guildId);
    if (!list.length) return interaction.reply(ephemeral('No campaigns yet. The GM can start one with `/gm campaign new`.'));
    const lines = list.slice(0, 20).map((c) => {
      const when = c.ended_at ? `${date(c.started_at)} to ${date(c.ended_at)}` : `since ${date(c.started_at)} · **now playing**`;
      const saved = c.heroes_saved ? ` · ${c.heroes_saved} hero${c.heroes_saved === 1 ? '' : 'es'} saved` : '';
      return `• **${esc(c.name)}**: ${when}${saved}`;
    });
    if (isGm(interaction, db) && db.listArchived(guildId).length) lines.push('', 'Bring a hero back with `/gm campaign restore`.');
    return interaction.reply({ content: `📚 **Campaigns**\n${lines.join('\n')}`, flags: EPHEMERAL });
  }

  if (!(await requireGm(interaction, db))) return;

  if (sub === 'restore') {
    const id = Number(interaction.options.getString('hero', true));
    const saved = Number.isInteger(id) ? db.getArchived(id) : null;
    if (!saved || saved.guild_id !== guildId || saved.kind !== 'character') {
      return interaction.reply(ephemeral('Pick a saved hero from the list.'));
    }
    if (db.getCharacter(guildId, saved.user_id, saved.name)) {
      return interaction.reply(ephemeral(`<@${saved.user_id}> already has a character called **${esc(saved.name)}**. Rename or delete that one first.`));
    }
    const hero = db.restoreCharacter(id);
    await interaction.reply({ content: `↩️ **${esc(hero.name)}** is back in play for <@${hero.user_id}>!`, allowedMentions: { parse: [] } });
    return syncCharacter(client, db, hero);
  }

  // ---- new ----
  const o = interaction.options;
  const name = o.getString('name', true).trim();
  const pitch = (o.getString('pitch') ?? '').trim();
  const heroes = o.getString('heroes') ?? 'retire';
  const npcs = o.getString('npcs') ?? 'clear';
  const previous = db.currentCampaign(guildId);
  const characters = db.listCharacters(guildId);
  const npcList = db.listNpcs(guildId);

  // Take retired heroes' cards out of #character-sheets before their rows go away.
  // Their private rooms stay (with any handouts), marked as retired.
  if (heroes === 'retire') {
    for (const c of characters) {
      await removeCharacterSummary(client, db, c);
      await noteRetired(client, db, c);
    }
  }

  const campaign = db.transaction(() => {
    db.endEncounter(guildId);
    for (const c of characters) {
      if (heroes === 'retire') db.archiveCharacter(c, previous?.id);
      else db.updateCharacter(c.id, { ...FRESH, bennies: STARTING_BENNIES, power_points: c.max_pp });
    }
    for (const n of npcList) {
      if (npcs === 'clear') db.archiveNpc(n, previous?.id);
      else db.updateNpc(n.id, { ...FRESH, bennies: n.wild_card ? WILD_CARD_NPC_BENNIES : 0 });
    }
    const started = db.startCampaign(guildId, { name, pitch });
    db.setSetting(guildId, 'gm_bennies', db.party(guildId).length);
    return started;
  });

  if (heroes === 'keep') for (const c of db.listCharacters(guildId)) await syncCharacter(client, db, c);

  const party = db.party(guildId);
  await interaction.reply({
    content: '📣 **A new adventure begins!**',
    embeds: [campaignEmbed(campaign, party)],
    allowedMentions: { parse: [] },
  });

  // What changed, for the GM's eyes.
  const notes = [
    `🎬 Started **${esc(campaign.name)}**${previous ? ` (closed **${esc(previous.name)}**)` : ''}.`,
    heroes === 'retire'
      ? `• ${characters.length} character(s) retired and saved. \`/gm campaign restore\` brings one back.`
      : `• ${characters.length} character(s) kept: Wounds, Fatigue and Shaken cleared, ${STARTING_BENNIES} Bennies each, Power Points refilled.`,
    npcs === 'clear'
      ? `• ${npcList.length} NPC(s) put away.`
      : `• ${npcList.length} NPC(s) kept and healed.`,
    '• Any fight in progress was ended.',
    `• GM Benny pool: ${party.length} (one per hero).`,
  ];
  if (gmFlags(interaction, db) === undefined) {
    notes.push('', '⚠️ You ran this in the DM screen, so players can\'t see the welcome. Run `/campaign info` in the table channel to show it to them.');
  }
  return interaction.followUp({ content: notes.join('\n'), flags: EPHEMERAL, allowedMentions: { parse: [] } });
}

/** Autocomplete for `hero` in /gm campaign restore: saved heroes, newest first. */
export async function autocompleteCampaign(interaction, db) {
  const typed = String(interaction.options.getFocused() ?? '').toLowerCase();
  const choices = db.listArchived(interaction.guildId, 'character')
    .filter((a) => a.name.toLowerCase().includes(typed))
    .slice(0, 25)
    .map((a) => ({ name: `${a.name} (from ${a.campaign_name ?? 'earlier games'})`.slice(0, 100), value: String(a.id) }));
  return interaction.respond(choices);
}
