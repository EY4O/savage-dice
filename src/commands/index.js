import * as roll from './roll.js';
import * as trait from './trait.js';
import * as attack from './attack.js';
import * as damage from './damage.js';
import * as sheet from './sheet.js';
import * as status from './status.js';
import * as condition from './condition.js';
import * as benny from './benny.js';
import * as init from './init.js';
import * as task from './task.js';
import * as dm from './dm.js';
import * as npc from './npc.js';
import * as skill from './skill.js';
import * as edge from './edge.js';
import * as power from './power.js';
import * as advance from './advance.js';
import * as help from './help.js';
import * as campaign from './campaign.js';
import * as session from './session.js';
import * as tutorial from './tutorial.js';
import * as saved from './saved.js';
import * as r from './r.js';
import * as accessibility from './accessibility.js';
import * as schedule from './schedule.js';
import * as gm from './gm.js';
import * as gear from './gear.js';
import * as feedback from './feedback.js';
import { autocomplete } from '../util.js';
import * as rollPanel from '../rollPanel.js';
import * as combatButtons from '../combatButtons.js';
import * as heroBuilder from '../heroBuilder.js';
import * as voice from '../voice.js';
import * as prep from '../prep.js';

const all = [
  help, tutorial, campaign, session, schedule,
  roll, trait, attack, damage, r, saved,
  sheet, gear, advance, status, condition, benny,
  init, task, gm, dm, npc,
  skill, edge, power, accessibility, feedback, prep,
];

export const commands = new Map(all.map((c) => [c.data.name, c]));
// What Discord shows. GM-only subcommands of shared commands are registered under /gm instead,
// so players' command lists only hold what they can use.
export const commandData = all.map((c) => {
  const json = gm.withoutGmParts(c.data.toJSON());
  return c.data.name === 'tutorial' ? gm.withoutSubcommands(json, ['gm', 'gm-end']) : json;
});
// Pop-up boxes, matched by their custom id (or its "prefix:" for ones that carry an id).
export const modalHandlers = new Map([
  [npc.MODAL_ID, npc.handleModal],
  [sheet.BACKGROUND_MODAL, sheet.handleBackgroundModal],
  [heroBuilder.MODAL_PREFIX, heroBuilder.handleModal],
]);
// Commands whose autocomplete isn't the shared character/NPC one.
export const autocompleteOverrides = new Map([
  ['skill', skill.autocompleteSkill],
  ['edge', edge.autocompleteEdge],
  ['power', power.autocompletePower],
  ['campaign', campaign.autocompleteCampaign],
  ['advance', (interaction, db) => advance.autocompleteAdvance(interaction, db, autocomplete)],
  ['saved', (interaction, db) => saved.autocompleteSaved(interaction, db, autocomplete)],
  ['r', (interaction, db) => saved.autocompleteSaved(interaction, db, autocomplete)],
  ['schedule', (interaction, db) => schedule.autocompleteSchedule(interaction, db, autocomplete)],
  ['gear', (interaction, db) => gear.autocompleteGear(interaction, db, autocomplete)],
]);
// /gm <group> … completes like the command the group came from.
autocompleteOverrides.set('gm', (interaction, db) => {
  const from = autocompleteOverrides.get(interaction.options.getSubcommandGroup(false));
  return from && from !== autocompleteOverrides.get('gm') ? from(interaction, db) : autocomplete(interaction, db);
});
// Button clicks, matched by the start of their custom id.
export const buttonHandlers = [
  [help.BUTTON_PREFIX, help.handleButton],
  [tutorial.BUTTON_PREFIX, tutorial.handleButton],
  [rollPanel.PREFIX, rollPanel.handleComponent],
  [combatButtons.PREFIX, combatButtons.handleComponent],
  [heroBuilder.PREFIX, heroBuilder.handleComponent],
  [voice.PREFIX, voice.handleComponent],
  [prep.PREFIX, prep.handleComponent],
];
