import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { commands, buttonHandlers } from '../src/commands/index.js';
import { extractJson, importPack, readPack, validDamage } from '../src/campaignPack.js';
import { campaignPrompt } from '../src/campaignPrompt.js';

const examplePack = () => extractJson(campaignPrompt().split('EXAMPLE')[1]);

const pack = (over = {}) => JSON.stringify({
  format: 'savage-dice-campaign', version: 1,
  campaign: { name: 'Test Run', pitch: 'A short one.' },
  npcs: [
    { name: 'Boss', wild_card: true, attributes: { agility: 'd8', smarts: 'd6', spirit: 'd8', strength: 'd10', vigor: 'd8' }, skills: { Fighting: 'd10', Notice: 'd6' }, attacks: [{ name: 'Axe', skill: 'Fighting', damage: 'Str+d8', ap: 1 }], armor: 2, edges: ['Brawny'], gear: ['Key'] },
    { name: 'Goon', attributes: { agility: 'd6', smarts: 'd4', spirit: 'd6', strength: 'd6', vigor: 'd6' }, skills: { Fighting: 'd6' }, attacks: [{ name: 'Club', damage: 'str+d4' }] },
  ],
  scenes: [
    { title: 'Ambush', summary: 'Goons jump the party.', gm_notes: 'Four goons.', npcs: ['Goon'], loot: ['12 silver'] },
    { title: 'The lair', summary: 'Face the boss.', npcs: ['Boss', 'Goon', 'Mystery Man'] },
  ],
  ...over,
});

test('damage and JSON clean-up', () => {
  for (const d of ['Str+d6', 'str + d8', '2d6', '2d6+1', '3d6', 'Str', 'd10+2']) assert.ok(validDamage(d), d);
  for (const d of ['', 'Str+d7', 'lots', '2d6 fire', 'Str++d6']) assert.ok(!validDamage(d), d);
  assert.equal(extractJson('Here you go!\n```json\n{"a":1}\n```\nEnjoy'), '{"a":1}');
  assert.equal(extractJson('{"a":{"b":2}} thanks'), '{"a":{"b":2}}');
});

test('the example in the prompt imports cleanly', () => {
  const { pack: p, errors, warnings } = readPack(examplePack());
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.equal(p.npcs.length, 2);
  assert.match(campaignPrompt({ idea: 'Pirates!', sessions: 4, players: 3 }), /Pirates!\n- Length: about 4 game sessions\.\n- Players: 3 heroes\./);
});

test('reading a campaign: stats worked out, problems listed', () => {
  const { pack: p, errors, warnings } = readPack(`Sure! \`\`\`json\n${pack()}\n\`\`\``);
  assert.deepEqual(errors, []);
  const boss = p.npcs[0];
  assert.equal(boss.wild_card, 1);
  assert.equal(boss.parry, 7, '2 + half Fighting d10');
  assert.equal(boss.toughness, 8, '2 + half Vigor d8 + armor 2');
  assert.equal(boss.bennies, 2);
  assert.equal(boss.edges, 'Brawny');
  assert.equal(p.npcs[1].attacks[0].damage, 'Str+d4');
  assert.equal(p.npcs[1].attacks[0].skill, 'Fighting');
  assert.match(warnings.join('\n'), /Mystery Man/);

  const bad = readPack(pack({
    npcs: [
      { name: 'A', attributes: { agility: 'd7' } },
      { name: 'a', attacks: [{ name: 'Zap', damage: 'lots' }] },
      { attributes: {} },
    ],
  }));
  assert.equal(bad.pack, null);
  const text = bad.errors.join('\n');
  assert.match(text, /agility: "d7" isn't a die/);
  assert.match(text, /damage "lots" can't be rolled/);
  assert.match(text, /needs a name/);
  assert.match(text, /Two NPCs are called "a"/);

  assert.match(readPack('not json at all').errors[0], /isn't valid JSON/);
  assert.match(readPack('{"campaign":{"name":"x"}}').errors[0], /no "npcs" or "scenes"/);
});

test('importing: new NPCs made, same names kept unless replace, scenes replaced', () => {
  const db = openDb(':memory:');
  db.createNpc('g1', { name: 'Goon', agility: 'd4' });
  const { pack: p } = readPack(pack());
  let r = importPack(db, 'g1', p);
  assert.deepEqual(r, { made: ['Boss'], replaced: [], kept: ['Goon'] });
  assert.equal(db.getNpc('g1', 'Goon').agility, 'd4');
  assert.equal(db.getNpc('g1', 'Boss').attacks[0].ap, 1);
  assert.equal(db.getPrep('g1').scenes.length, 2);

  db.updateNpc(db.getNpc('g1', 'Goon').id, { wounds: 2 });
  r = importPack(db, 'g1', p, { replace: true });
  assert.deepEqual(r.replaced, ['Boss', 'Goon']);
  assert.equal(db.getNpc('g1', 'Goon').agility, 'd6');
  assert.equal(db.getNpc('g1', 'Goon').wounds, 0);

  const { pack: smaller } = readPack(pack({ scenes: [{ title: 'Only one' }] }));
  importPack(db, 'g1', smaller);
  assert.deepEqual(db.getPrep('g1').scenes.map((s) => s.title), ['Only one']);
});

function gm(db, sub, options = {}, { files = {} } = {}) {
  const out = [];
  const i = {
    guildId: 'g1', channelId: 'somewhere', user: { id: 'gm1' }, member: { roles: [] }, memberPermissions: { has: () => true },
    options: {
      getSubcommandGroup: () => null, getSubcommand: () => sub,
      getString: (k) => options[k] ?? null, getInteger: (k) => options[k] ?? null, getBoolean: (k) => options[k] ?? null,
      getAttachment: (k) => files[k],
    },
    reply: async (p) => out.push(p), deferReply: async () => {}, editReply: async (p) => out.push(typeof p === 'string' ? { content: p } : p),
  };
  return commands.get('prep').execute(i, { db, client: {} }).then(() => out);
}

test('/gm prep prompt, import and show', async (t) => {
  const db = openDb(':memory:');
  let [r] = await gm(db, 'prompt', { idea: 'A heist in a floating city' });
  assert.equal(r.files[0].name, 'savage-dice-campaign-prompt.txt');
  assert.match(r.files[0].attachment.toString(), /A heist in a floating city/);

  [r] = await gm(db, 'show');
  assert.match(r.content, /No campaign plan yet/);

  const served = { good: pack(), broken: '{"npcs": [{"name": "X", "attributes": {"vigor": "huge"}}], "campaign": {"name": "Y"}}' };
  t.mock.method(globalThis, 'fetch', async (url) => ({ ok: true, status: 200, text: async () => served[url] }));
  [r] = await gm(db, 'import', {}, { files: { file: { name: 'broken.json', url: 'broken', size: 100 } } });
  assert.match(r.content, /couldn't import broken\.json/);
  assert.match(r.content, /"huge" isn't a die/);
  assert.equal(db.getPrep('g1'), null, 'nothing saved');

  [r] = await gm(db, 'import', {}, { files: { file: { name: 'campaign.json', url: 'good', size: 1000 } } });
  assert.match(r.content, /Imported "Test Run"\*\*: 2 scenes/);
  assert.match(r.content, /NPCs: 2 new/);
  assert.match(r.content, /Mystery Man/, 'warnings shown');
  [r] = await gm(db, 'import', {}, { files: { file: { name: 'big.json', url: 'good', size: 10_000_000 } } });
  assert.match(r.content, /the most is 512 KB/);

  [r] = await gm(db, 'show');
  assert.equal(r.embeds[0].data.title, '📖 Test Run');
  assert.match(r.embeds[0].data.description, /\*\*2\.\*\* The lair · Boss, Goon, Mystery Man/);
  [r] = await gm(db, 'show', { scene: 1 });
  const scene = r.embeds[0].data;
  assert.equal(scene.title, '🎬 Scene 1 of 2: Ambush');
  assert.match(scene.fields.map((f) => f.value).join('\n'), /Four goons/);
  assert.match(scene.fields.map((f) => f.value).join('\n'), /\*\*Goon\*\*: Parry 5, Toughness 5 · Club Str\+d4/);
  assert.match(scene.fields.map((f) => f.value).join('\n'), /12 silver/);

  // ◀ ▶ buttons: GMs only.
  const handler = buttonHandlers.find(([p]) => 'pp:s:2'.startsWith(p))[1];
  const res = {};
  const click = (isGmUser) => handler({
    customId: 'pp:s:2', guildId: 'g1', user: { id: 'u' }, member: { roles: [] }, memberPermissions: { has: () => isGmUser },
    reply: async (p) => Object.assign(res, { reply: p }), update: async (p) => Object.assign(res, { update: p }),
  }, { db });
  await click(false);
  assert.match(res.reply.content, /Only a GM/);
  await click(true);
  assert.equal(res.update.embeds[0].data.title, '🎬 Scene 2 of 2: The lair');
});
