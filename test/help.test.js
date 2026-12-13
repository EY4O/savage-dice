import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helpPage, TOPICS, execute, handleButton, BUTTON_PREFIX } from '../src/commands/help.js';
import { commands } from '../src/commands/index.js';
import { SKILLS } from '../src/swade.js';

test('every help page fits Discord embed limits', () => {
  for (const t of TOPICS) {
    const { embeds, components } = helpPage(t);
    const e = embeds[0].toJSON();
    assert.ok(e.description.length <= 4096, `${t} description`);
    for (const f of e.fields ?? []) assert.ok(f.value.length <= 1024, `${t} field ${f.name}`);
    const total = e.title.length + e.description.length + (e.fields ?? []).reduce((s, f) => s + f.name.length + f.value.length, 0) + e.footer.text.length;
    assert.ok(total <= 6000, `${t} embed total ${total}`);
    const buttons = components[0].toJSON().components;
    assert.equal(buttons.length, 5);
    assert.equal(buttons.find((b) => b.custom_id === `${BUTTON_PREFIX}${t}`).disabled, true, 'current page button disabled');
  }
});

test('skills page lists every skill once', () => {
  const e = helpPage('skills').embeds[0].toJSON();
  const text = e.fields.map((f) => f.value).join('\n');
  for (const k of Object.keys(SKILLS)) assert.equal(text.split(`**${k}**:`).length - 1, 1, k);
});

test('command pages mention every slash command', () => {
  const text = ['player', 'gm', 'start'].map((t) => helpPage(t).embeds[0].toJSON().description).join('\n');
  for (const name of commands.keys()) assert.ok(text.includes(`/${name}`), `/${name} is in the help`);
});

test('/help replies privately by default; buttons switch page', async () => {
  const replies = [];
  await execute({ options: { getString: () => null, getBoolean: () => null }, reply: async (p) => replies.push(p) });
  assert.ok(replies[0].flags, 'private');
  assert.match(replies[0].embeds[0].toJSON().title, /Welcome/);

  const updates = [];
  await handleButton({ customId: `${BUTTON_PREFIX}dice`, update: async (p) => updates.push(p) });
  assert.match(updates[0].embeds[0].toJSON().title, /dice/i);
});
