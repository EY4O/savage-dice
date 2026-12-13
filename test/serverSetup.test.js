import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, OverwriteType, PermissionFlagsBits } from 'discord.js';
import { openDb } from '../src/db.js';
import { setupServer } from '../src/serverSetup.js';
import { setupDmScreen } from '../src/sheetsChannel.js';

const PEOPLE = new Set(['bot', 'owner', 'runner']);

/** A pretend Discord server, just enough for setup, that can answer "can this person see that channel?". */
function fakeServer({ roles = [], canManageRoles = true, roleTooLow = false, everyoneCanView = false } = {}) {
  let nextId = 100;
  const channels = new Map();
  const sent = [];
  const withMethods = (r) => Object.assign(r, {
    permissions: r.permissions ?? 0n,
    setPermissions: async (p) => {
      if (roleTooLow) throw new Error('Missing Permissions');
      r.permissions = p.bitfield ?? p;
    },
    setMentionable: async (v) => {
      if (roleTooLow) throw new Error('Missing Permissions');
      r.mentionable = v;
    },
  });
  const roleList = new Map([['everyone', { id: 'everyone', name: '@everyone' }], ...roles.map((r) => [r.id, withMethods(r)])]);
  const memberRoles = new Map([['owner', new Set()], ['runner', new Set()]]);
  const member = (id) => ({
    id,
    roles: {
      cache: { has: (r) => memberRoles.get(id).has(r) },
      add: async (role) => {
        if (roleTooLow) throw new Error('Missing Permissions');
        memberRoles.get(id).add(role.id);
      },
    },
  });

  const makeChannel = (opts) => {
    const cache = new Map();
    const flag = (list, name) => (list ?? []).some((p) => p === PermissionFlagsBits[name]);
    for (const o of opts.permissionOverwrites ?? []) {
      cache.set(o.id, {
        id: o.id, type: PEOPLE.has(o.id) ? OverwriteType.Member : OverwriteType.Role,
        view: flag(o.allow, 'ViewChannel') ? true : flag(o.deny, 'ViewChannel') ? false : undefined,
      });
    }
    const ch = {
      id: String(nextId++), ...opts,
      permissionOverwrites: {
        cache,
        edit: async (id, p) => {
          if (!canManageRoles) throw new Error('Missing Permissions');
          cache.set(id, { id, type: PEOPLE.has(id) ? OverwriteType.Member : OverwriteType.Role, view: p.ViewChannel, send: p.SendMessages });
        },
        delete: async (id) => cache.delete(id),
      },
      send: async (m) => {
        const msg = { id: `msg${sent.length}`, pin: async () => {}, edit: async () => {} };
        sent.push({ channel: opts.name, m, id: msg.id });
        return msg;
      },
      messages: {
        fetch: async (id) => {
          const found = sent.find((x) => x.id === id);
          if (!found) throw new Error('Unknown Message');
          return { id, edit: async () => {} };
        },
      },
    };
    channels.set(ch.id, ch);
    return ch;
  };

  /** Discord's rule, simplified: @everyone, then roles (any allow beats deny), then the person's own override. */
  const canSee = (personId, channelName) => {
    const ch = [...channels.values()].find((c) => c.name === channelName);
    const ow = ch.permissionOverwrites.cache;
    let view = everyoneCanView;
    if (ow.get('everyone')?.view === false) view = false;
    if (ow.get('everyone')?.view === true) view = true;
    const mine = [...(memberRoles.get(personId) ?? [])].map((r) => ow.get(r)).filter(Boolean);
    if (mine.some((o) => o.view === false)) view = false;
    if (mine.some((o) => o.view === true)) view = true;
    if (ow.get(personId)?.view != null) view = ow.get(personId).view;
    return view;
  };

  const guild = {
    id: 'g1',
    ownerId: 'owner',
    roles: {
      everyone: roleList.get('everyone'),
      cache: { find: (fn) => [...roleList.values()].find(fn) },
      fetch: async (id) => roleList.get(id) ?? null,
      create: async (opts) => {
        if (!canManageRoles) throw new Error('Missing Permissions');
        const r = withMethods({ id: String(nextId++), ...opts });
        roleList.set(r.id, r);
        return r;
      },
    },
    members: { me: { id: 'bot' }, fetch: async (id) => (memberRoles.has(id) ? member(id) : null) },
    channels: { create: async (opts) => makeChannel(opts) },
  };
  const client = { channels: { fetch: async (id) => channels.get(id) ?? null } };
  return { guild, client, channels, sent, roleList, memberRoles, canSee };
}

const names = (s) => [...s.channels.values()].map((c) => c.name).sort();

test('joining a server sets it up: GM and Players roles, public and private channels', async () => {
  const db = openDb(':memory:');
  const s = fakeServer();
  const { lines, problems } = await setupServer({ guild: s.guild, client: s.client, db });
  assert.deepEqual(problems, []);
  assert.deepEqual(names(s), ['DM Screen', 'Savage Worlds', 'character-sheets', 'dm-screen', 'how-to-play', 'the-table', '🎲 Table Voice', '🔒 GM Private']);

  const settings = db.getSettings('g1');
  const gm = s.roleList.get(settings.gm_role_id);
  const players = s.roleList.get(settings.player_role_id);

  // Voice: the party talks in Table Voice; GM Private is for GMs only.
  s.memberRoles.set('p1', new Set([players.id]));
  assert.equal(s.channels.get(settings.table_voice_id).type, ChannelType.GuildVoice);
  assert.equal(s.channels.get(settings.table_voice_id).parent, settings.table_category_id);
  assert.equal(s.canSee('p1', '🎲 Table Voice'), true);
  assert.equal(s.canSee('owner', '🎲 Table Voice'), true);
  assert.equal(s.canSee('owner', '🔒 GM Private'), true, 'the GM');
  assert.equal(s.canSee('p1', '🔒 GM Private'), false, 'a player');
  assert.equal(s.canSee('runner', '🔒 GM Private'), false, 'someone with no role');
  assert.match(lines.join('\n'), /Voice: <#\d+> for the whole table/);
  assert.equal(gm.name, 'GM');
  assert.equal(players.name, 'Players');
  assert.ok(s.memberRoles.get('owner').has(gm.id), 'the owner is made GM');
  assert.ok((BigInt(gm.permissions) & PermissionFlagsBits.ManageMessages) !== 0n, 'GMs get the permission that shows /dm and /npc');
  assert.equal((BigInt(players.permissions) & PermissionFlagsBits.ManageMessages), 0n, 'players do not');
  assert.match(lines.join('\n'), /hidden from players/);
  assert.match(lines.join('\n'), /Made the <@&\d+> role/);

  const welcome = s.sent.find((x) => x.channel === 'how-to-play').m;
  const builder = s.sent.filter((x) => x.channel === 'how-to-play')[1]?.m;
  assert.match(builder?.content ?? '', /Make your hero, step by step/, 'the hero builder buttons go under the welcome');
  assert.match(welcome.content, /\/tutorial start/);
  assert.ok(welcome.content.includes(`<#${settings.table_channel_id}>`), 'the welcome links the table channel');
  assert.ok(s.sent.some((x) => x.channel === 'the-table'));
  const howto = s.channels.get(settings.howto_channel_id);
  assert.equal(howto.type, ChannelType.GuildText);
  assert.equal(howto.permissionOverwrites.cache.get(players.id).send, false, 'players read #how-to-play but cannot post');
});

test('a player sees the table but not the DM screen; a GM sees both (even when @everyone sees nothing)', async () => {
  const db = openDb(':memory:');
  const s = fakeServer({ everyoneCanView: false });
  await setupServer({ guild: s.guild, client: s.client, db, by: 'runner' });
  const { gm_role_id: gm, player_role_id: players } = db.getSettings('g1');
  s.memberRoles.get('runner').add(players);

  assert.equal(s.canSee('runner', 'the-table'), true);
  assert.equal(s.canSee('runner', 'how-to-play'), true);
  assert.equal(s.canSee('runner', 'dm-screen'), false, 'running setup does not give personal access');
  assert.equal(s.canSee('runner', 'character-sheets'), false);
  assert.equal(s.memberRoles.get('runner').has(gm), false, 'running setup does not make you GM');

  assert.equal(s.canSee('owner', 'dm-screen'), true);
  assert.equal(s.canSee('owner', 'the-table'), true);
});

test('setup removes personal access left by an earlier /dm setup', async () => {
  const db = openDb(':memory:');
  const s = fakeServer();
  await setupDmScreen({ guild: s.guild, client: s.client, db, userId: 'runner' });
  assert.equal(s.canSee('runner', 'dm-screen'), true);
  const { lines } = await setupServer({ guild: s.guild, client: s.client, db, by: 'runner' });
  assert.equal(s.canSee('runner', 'dm-screen'), false);
  assert.match(lines.join('\n'), /Removed 3 personal access overrides/);
  assert.ok([...s.channels.values()].every((c) => !c.permissionOverwrites.cache.has('bot') || c.permissionOverwrites.cache.get('bot').type === OverwriteType.Member), 'the bot keeps its own access');
  assert.ok([...s.channels.values()].filter((c) => /dm|sheets|DM/.test(c.name)).every((c) => c.permissionOverwrites.cache.has('bot')));
});

test('running setup again makes nothing new and posts nothing twice', async () => {
  const db = openDb(':memory:');
  const s = fakeServer();
  await setupServer({ guild: s.guild, client: s.client, db });
  const before = { channels: s.channels.size, sent: s.sent.length, roles: s.roleList.size };
  const { lines, problems } = await setupServer({ guild: s.guild, client: s.client, db, by: 'owner' });
  assert.deepEqual(problems, []);
  assert.equal(s.channels.size, before.channels);
  assert.equal(s.roleList.size, before.roles);
  assert.equal(s.sent.length, before.sent);
  assert.match(lines.join('\n'), /GMs: <@&\d+>/);
});

test('existing "DM" and "Player" roles are reused', async () => {
  const db = openDb(':memory:');
  const s = fakeServer({ roles: [{ id: 'r9', name: 'DM' }, { id: 'r8', name: 'Player', mentionable: false }, { id: 'r7', name: 'gm', managed: true }] });
  await setupServer({ guild: s.guild, client: s.client, db });
  assert.equal(db.getSettings('g1').gm_role_id, 'r9');
  assert.equal(db.getSettings('g1').player_role_id, 'r8');
  assert.equal(s.roleList.get('r8').mentionable, true, 'players can be pinged for game reminders');
  assert.equal(s.roleList.size, 4, 'no extra roles made');
});

test('missing permissions are reported, and the rest still happens', async () => {
  const db = openDb(':memory:');
  const s = fakeServer({ canManageRoles: false });
  const { problems } = await setupServer({ guild: s.guild, client: s.client, db });
  assert.ok(problems.some((p) => /GM role/.test(p)));
  assert.ok(problems.some((p) => /Players role/.test(p)));
  assert.equal(s.channels.size, 8, 'channels still made (6 text and category, 2 voice)');

  const t = fakeServer({ roleTooLow: true });
  const r = await setupServer({ guild: t.guild, client: t.client, db: openDb(':memory:') });
  assert.equal(r.problems.length, 2);
  assert.ok(r.problems.some((p) => /GM-only commands/.test(p)));
  assert.ok(r.problems.some((p) => /server owner/.test(p)));
});
