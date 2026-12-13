import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SKILLS } from '../src/swade.js';
import { SKILL_INFO, findSkillInfo, searchSkills } from '../src/skillinfo.js';
import { skillEmbed, execute, autocompleteSkill } from '../src/commands/skill.js';
import { openDb } from '../src/db.js';

test('every core skill has a reference entry, and nothing extra', () => {
  assert.deepEqual(Object.keys(SKILL_INFO).sort(), Object.keys(SKILLS).sort());
  for (const [name, info] of Object.entries(SKILL_INFO)) {
    assert.ok(info.summary && info.vs && info.uses.length, `${name} is complete`);
  }
});

test('every entry fits in a Discord embed', () => {
  for (const name of Object.keys(SKILL_INFO)) {
    const e = skillEmbed(findSkillInfo(name), 'You have d8').toJSON();
    for (const f of e.fields) assert.ok(f.value.length <= 1024, `${name} field ${f.name}`);
    assert.ok(e.description.length <= 4096);
  }
});

test('lookup by name, setting skill, prefix and description', () => {
  assert.equal(findSkillInfo('healing').name, 'Healing');
  assert.equal(findSkillInfo('Language (Elvish)').name, 'Language');
  assert.equal(findSkillInfo('weird').name, 'Weird Science');
  assert.equal(findSkillInfo('Notice').core, true);
  assert.equal(findSkillInfo('basket weaving'), null);
  assert.equal(searchSkills('lock')[0], 'Thievery');
  assert.ok(searchSkills('trap').includes('Notice'));
  assert.equal(searchSkills('climb')[0], 'Athletics');
  assert.equal(searchSkills('').length, 32);
});

function fakeSkill(options, user = 'u1') {
  const replies = [];
  return {
    guildId: 'g1',
    user: { id: user },
    replies,
    options: {
      getString: (n) => options[n] ?? null,
      getBoolean: (n) => options[n] ?? null,
      getFocused: () => options.skill ?? '',
    },
    reply: async (p) => replies.push(p),
    respond: async (c) => replies.push({ choices: c }),
  };
}

test('/skill shows your own die, is private unless shared', async () => {
  const db = openDb(':memory:');
  db.createCharacter('g1', 'u1', { name: 'Red', skills: { Healing: 'd8', 'Language (Elvish)': 'd6' } });

  let i = fakeSkill({ skill: 'Healing' });
  await execute(i, { db });
  let embed = i.replies[0].embeds[0].toJSON();
  assert.equal(embed.title, 'Healing (Smarts)');
  assert.match(embed.fields.at(-1).value, /Red\*\* has Healing \*\*d8\*\*/);
  assert.ok(i.replies[0].flags, 'private by default');

  i = fakeSkill({ skill: 'Language', share: true });
  await execute(i, { db });
  embed = i.replies[0].embeds[0].toJSON();
  assert.match(embed.fields.at(-1).value, /Language \(Elvish\) \*\*d6\*\*/);
  assert.equal(i.replies[0].flags, undefined);

  i = fakeSkill({ skill: 'Stealth' }, 'nobody');
  await execute(i, { db });
  assert.equal(i.replies[0].embeds[0].toJSON().fields.some((f) => f.name === '🧙 You'), false);

  i = fakeSkill({ skill: 'xyzzy' });
  await execute(i, { db });
  assert.match(i.replies[0].content, /No skill matches/);

  i = fakeSkill({ skill: 'trap' });
  await autocompleteSkill(i);
  assert.ok(i.replies[0].choices.some((c) => c.value === 'Thievery'));
  assert.ok(i.replies[0].choices.every((c) => c.name.length <= 100));
});
