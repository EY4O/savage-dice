// Storage using Node's built-in SQLite (node:sqlite, Node 22.13+). No native build needed.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const CORE_SKILLS_JSON = JSON.stringify({ Athletics: 'd4', 'Common Knowledge': 'd4', Notice: 'd4', Persuasion: 'd4', Stealth: 'd4' });

const SCHEMA = `
CREATE TABLE IF NOT EXISTS characters (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  name        TEXT NOT NULL,
  concept     TEXT NOT NULL DEFAULT '',
  advances    INTEGER NOT NULL DEFAULT 0,
  agility TEXT NOT NULL DEFAULT 'd4', smarts TEXT NOT NULL DEFAULT 'd4', spirit TEXT NOT NULL DEFAULT 'd4',
  strength TEXT NOT NULL DEFAULT 'd4', vigor TEXT NOT NULL DEFAULT 'd4',
  skills      TEXT NOT NULL DEFAULT '${CORE_SKILLS_JSON}',  -- JSON {"Fighting":"d8"}
  pace        INTEGER NOT NULL DEFAULT 6,
  parry_bonus INTEGER NOT NULL DEFAULT 0,   -- shields, weapons with Parry +1, etc.
  armor       INTEGER NOT NULL DEFAULT 0,
  size        INTEGER NOT NULL DEFAULT 0,
  wounds      INTEGER NOT NULL DEFAULT 0,
  fatigue     INTEGER NOT NULL DEFAULT 0,
  shaken      INTEGER NOT NULL DEFAULT 0,
  incapacitated INTEGER NOT NULL DEFAULT 0,
  bennies     INTEGER NOT NULL DEFAULT 3,
  power_points INTEGER NOT NULL DEFAULT 0,
  max_pp      INTEGER NOT NULL DEFAULT 0,
  edges       TEXT NOT NULL DEFAULT '',
  hindrances  TEXT NOT NULL DEFAULT '',
  gear        TEXT NOT NULL DEFAULT '',
  weapons     TEXT NOT NULL DEFAULT '[]',   -- JSON [{"name","skill","damage","ap","range"}]
  notes       TEXT NOT NULL DEFAULT '',
  active      INTEGER NOT NULL DEFAULT 0,
  summary_message_id TEXT,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (guild_id, user_id, name COLLATE NOCASE)
);
CREATE TABLE IF NOT EXISTS npcs (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id  TEXT NOT NULL,
  name      TEXT NOT NULL,
  wild_card INTEGER NOT NULL DEFAULT 0,
  agility TEXT NOT NULL DEFAULT 'd6', smarts TEXT NOT NULL DEFAULT 'd6', spirit TEXT NOT NULL DEFAULT 'd6',
  strength TEXT NOT NULL DEFAULT 'd6', vigor TEXT NOT NULL DEFAULT 'd6',
  skills    TEXT NOT NULL DEFAULT '{}',
  pace      INTEGER NOT NULL DEFAULT 6,
  parry     INTEGER NOT NULL DEFAULT 2,
  toughness INTEGER NOT NULL DEFAULT 5,
  armor     INTEGER NOT NULL DEFAULT 0,
  attacks   TEXT NOT NULL DEFAULT '[]',
  edges     TEXT NOT NULL DEFAULT '',
  hindrances TEXT NOT NULL DEFAULT '',
  gear      TEXT NOT NULL DEFAULT '',
  notes     TEXT NOT NULL DEFAULT '',
  wounds    INTEGER NOT NULL DEFAULT 0,
  fatigue   INTEGER NOT NULL DEFAULT 0,
  shaken    INTEGER NOT NULL DEFAULT 0,
  incapacitated INTEGER NOT NULL DEFAULT 0,
  bennies   INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (guild_id, name COLLATE NOCASE)
);
CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id             TEXT PRIMARY KEY,
  sheets_channel_id    TEXT,
  dm_screen_channel_id TEXT,
  category_id          TEXT,
  gm_role_id           TEXT,
  gm_bennies           INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS encounters (
  guild_id   TEXT PRIMARY KEY,
  state      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- One row per playthrough. The open one (ended_at IS NULL) is the current campaign.
CREATE TABLE IF NOT EXISTS campaigns (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  name       TEXT NOT NULL,
  pitch      TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at   TEXT
);
-- Characters and NPCs put away when a new campaign starts, kept whole so they can be restored.
CREATE TABLE IF NOT EXISTS archive (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  campaign_id INTEGER,                -- the campaign they came from (NULL: before campaigns were tracked)
  kind        TEXT NOT NULL,          -- 'character' | 'npc'
  name        TEXT NOT NULL,
  user_id     TEXT,
  data        TEXT NOT NULL,          -- the full row as JSON
  archived_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- The GM's imported campaign plan (/gm prep import): its title and pitch, and the scenes in order.
CREATE TABLE IF NOT EXISTS prep (
  guild_id    TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  pitch       TEXT NOT NULL DEFAULT '',
  scenes      TEXT NOT NULL DEFAULT '[]',  -- JSON [{title, summary, gm_notes, npcs: [names], loot: [text]}]
  imported_by TEXT,
  imported_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- The Dramatic Task in progress, if any (one per server).
CREATE TABLE IF NOT EXISTS dramatic_tasks (
  guild_id   TEXT PRIMARY KEY,
  state      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Rolls a player saved to fire off quickly with /r. spec is JSON: {kind: trait|attack|dice, ...}.
CREATE TABLE IF NOT EXISTS saved_rolls (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id  TEXT NOT NULL,
  name     TEXT NOT NULL COLLATE NOCASE,
  spec     TEXT NOT NULL,
  UNIQUE (guild_id, user_id, name)
);
-- Per-player preferences (plain-text results for screen readers).
CREATE TABLE IF NOT EXISTS user_prefs (
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  plain_text INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);
-- The next game session (one per server), for /schedule and its reminders.
CREATE TABLE IF NOT EXISTS schedules (
  guild_id       TEXT PRIMARY KEY,
  at             INTEGER NOT NULL,          -- unix seconds
  timezone       TEXT NOT NULL,
  note           TEXT,
  repeat_days    INTEGER NOT NULL DEFAULT 0, -- 7 = weekly, 14 = every other week
  remind_minutes INTEGER NOT NULL DEFAULT 60,
  channel_id     TEXT,
  lead_sent      INTEGER NOT NULL DEFAULT 0,
  start_sent     INTEGER NOT NULL DEFAULT 0
);
-- A /tutorial practice game in progress (one per server).
CREATE TABLE IF NOT EXISTS tutorials (
  guild_id   TEXT PRIMARY KEY,
  state      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Game sessions: notes jotted during play, and a few numbers the bot counts.
CREATE TABLE IF NOT EXISTS sessions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id    TEXT NOT NULL,
  campaign_id INTEGER,
  number      INTEGER NOT NULL,
  title       TEXT NOT NULL DEFAULT '',
  started_at  TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at    TEXT,
  notes       TEXT NOT NULL DEFAULT '[]',   -- JSON [{by, text, at}]
  stats       TEXT NOT NULL DEFAULT '{}'    -- JSON counters, e.g. {"bennies": 7}
);
-- Bug reports and ideas sent with /feedback.
CREATE TABLE IF NOT EXISTS feedback (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  text       TEXT NOT NULL,
  created_at INTEGER NOT NULL               -- unix seconds
);
`;

// Columns added after the first release. Older databases get them on start-up.
const MIGRATIONS = [
  ['characters', 'conditions', "TEXT NOT NULL DEFAULT '[]'"],   // JSON [{key, round, tick}]
  ['characters', 'advance_log', "TEXT NOT NULL DEFAULT '[]'"],  // JSON [{n, rank, kind, detail, undo, at}]
  ['npcs', 'conditions', "TEXT NOT NULL DEFAULT '[]'"],
  ['guild_settings', 'table_category_id', 'TEXT'],   // the public "Savage Worlds" category from server setup
  ['guild_settings', 'table_channel_id', 'TEXT'],    // #the-table
  ['guild_settings', 'howto_channel_id', 'TEXT'],    // #how-to-play
  ['guild_settings', 'player_role_id', 'TEXT'],      // the Players role
  ['guild_settings', 'plain_text', 'INTEGER NOT NULL DEFAULT 0'], // plain-text results for everyone
  ['guild_settings', 'timezone', 'TEXT'],            // for /schedule
  ['guild_settings', 'rooms_category_id', 'TEXT'],   // the private "Character Rooms" category
  ['guild_settings', 'rooms_enabled', 'INTEGER'],    // null/1 = on, 0 = off
  ['guild_settings', 'schedule_channel_id', 'TEXT'], // read-only #next-game channel
  ['guild_settings', 'schedule_message_id', 'TEXT'], // the live "next game" card in it
  ['guild_settings', 'builder_message_id', 'TEXT'],  // the "Make my hero" card in #how-to-play
  ['guild_settings', 'table_voice_id', 'TEXT'],      // 🎲 Table Voice
  ['guild_settings', 'private_voice_id', 'TEXT'],    // 🔒 GM Private
  ['characters', 'background', 'TEXT'],              // backstory, shown in the hero's room
  ['characters', 'room_channel_id', 'TEXT'],         // the hero's private room
  ['characters', 'room_message_id', 'TEXT'],         // the pinned, live sheet in it
  ['characters', 'items', "TEXT NOT NULL DEFAULT '[]'"], // JSON [{name, qty, note}] from /gear
  ['characters', 'money', 'INTEGER'],                // $; null until first set
];

// Columns that belong to a row's place in the table, not to the character itself.
const NOT_COPIED = ['id', 'guild_id', 'user_id', 'active', 'summary_message_id', 'updated_at'];

const JSON_FIELDS = { characters: ['skills', 'weapons', 'conditions', 'advance_log', 'items'], npcs: ['skills', 'attacks', 'conditions'] };
const SETTING_KEYS = [
  'sheets_channel_id', 'dm_screen_channel_id', 'category_id', 'gm_role_id', 'gm_bennies',
  'table_category_id', 'table_channel_id', 'howto_channel_id', 'player_role_id', 'plain_text', 'timezone',
  'rooms_category_id', 'rooms_enabled', 'schedule_channel_id', 'schedule_message_id',
  'builder_message_id', 'table_voice_id', 'private_voice_id',
];

function hydrate(table, row) {
  if (!row) return null;
  const out = { ...row };
  for (const k of JSON_FIELDS[table]) out[k] = JSON.parse(row[k]);
  return out;
}

function dehydrate(table, fields) {
  const out = { ...fields };
  for (const k of JSON_FIELDS[table]) if (k in out) out[k] = JSON.stringify(out[k]);
  return out;
}

const COLUMN_RE = /^[a-z_]+$/;

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  for (const [table, column, definition] of MIGRATIONS) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
    if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }

  const insert = (table, fields) => {
    const data = dehydrate(table, fields);
    const cols = Object.keys(data);
    if (!cols.every((c) => COLUMN_RE.test(c))) throw new Error('Bad column name');
    const sql = `INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
    return Number(db.prepare(sql).run(...Object.values(data)).lastInsertRowid);
  };
  const update = (table, id, fields) => {
    const data = dehydrate(table, fields);
    const cols = Object.keys(data);
    if (!cols.length) return;
    if (!cols.every((c) => COLUMN_RE.test(c))) throw new Error('Bad column name');
    db.prepare(`UPDATE ${table} SET ${cols.map((c) => `"${c}" = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
      .run(...Object.values(data), id);
  };

  const q = {
    charById: db.prepare('SELECT * FROM characters WHERE id = ?'),
    charByName: db.prepare('SELECT * FROM characters WHERE guild_id = ? AND user_id = ? AND name = ? COLLATE NOCASE'),
    charActive: db.prepare('SELECT * FROM characters WHERE guild_id = ? AND user_id = ? AND active = 1'),
    charsOfUser: db.prepare('SELECT * FROM characters WHERE guild_id = ? AND user_id = ? ORDER BY name'),
    charsOfGuild: db.prepare('SELECT * FROM characters WHERE guild_id = ? ORDER BY name'),
    party: db.prepare('SELECT * FROM characters WHERE guild_id = ? AND active = 1 ORDER BY name'),
    clearActive: db.prepare('UPDATE characters SET active = 0 WHERE guild_id = ? AND user_id = ?'),
    setActive: db.prepare('UPDATE characters SET active = 1 WHERE id = ?'),
    delChar: db.prepare('DELETE FROM characters WHERE id = ?'),
    setSummary: db.prepare('UPDATE characters SET summary_message_id = ? WHERE id = ?'),
    npcById: db.prepare('SELECT * FROM npcs WHERE id = ?'),
    npcByName: db.prepare('SELECT * FROM npcs WHERE guild_id = ? AND name = ? COLLATE NOCASE'),
    npcs: db.prepare('SELECT * FROM npcs WHERE guild_id = ? ORDER BY name'),
    delNpc: db.prepare('DELETE FROM npcs WHERE id = ?'),
    settings: db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?'),
    getEnc: db.prepare('SELECT state FROM encounters WHERE guild_id = ?'),
    putEnc: db.prepare(`INSERT INTO encounters (guild_id, state) VALUES (?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET state = excluded.state, updated_at = datetime('now')`),
    delEnc: db.prepare('DELETE FROM encounters WHERE guild_id = ?'),
    campaignNow: db.prepare('SELECT * FROM campaigns WHERE guild_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1'),
    endCampaigns: db.prepare("UPDATE campaigns SET ended_at = datetime('now') WHERE guild_id = ? AND ended_at IS NULL"),
    addCampaign: db.prepare('INSERT INTO campaigns (guild_id, name, pitch) VALUES (?, ?, ?)'),
    campaignById: db.prepare('SELECT * FROM campaigns WHERE id = ?'),
    campaigns: db.prepare(`SELECT c.*,
        (SELECT COUNT(*) FROM archive a WHERE a.campaign_id = c.id AND a.kind = 'character') AS heroes_saved
      FROM campaigns c WHERE c.guild_id = ? ORDER BY c.id DESC`),
    addArchive: db.prepare('INSERT INTO archive (guild_id, campaign_id, kind, name, user_id, data) VALUES (?, ?, ?, ?, ?, ?)'),
    archived: db.prepare(`SELECT a.id, a.kind, a.name, a.user_id, a.campaign_id, a.archived_at, c.name AS campaign_name
      FROM archive a LEFT JOIN campaigns c ON c.id = a.campaign_id
      WHERE a.guild_id = ? AND a.kind = ? ORDER BY a.id DESC`),
    archivedById: db.prepare('SELECT * FROM archive WHERE id = ?'),
    delArchive: db.prepare('DELETE FROM archive WHERE id = ?'),
    getTask: db.prepare('SELECT state FROM dramatic_tasks WHERE guild_id = ?'),
    putTask: db.prepare(`INSERT INTO dramatic_tasks (guild_id, state) VALUES (?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET state = excluded.state, updated_at = datetime('now')`),
    delTask: db.prepare('DELETE FROM dramatic_tasks WHERE guild_id = ?'),
    listSaved: db.prepare('SELECT * FROM saved_rolls WHERE guild_id = ? AND user_id = ? ORDER BY name'),
    getSaved: db.prepare('SELECT * FROM saved_rolls WHERE guild_id = ? AND user_id = ? AND name = ?'),
    getSavedById: db.prepare('SELECT * FROM saved_rolls WHERE id = ?'),
    putSaved: db.prepare(`INSERT INTO saved_rolls (guild_id, user_id, name, spec) VALUES (?, ?, ?, ?)
      ON CONFLICT(guild_id, user_id, name) DO UPDATE SET spec = excluded.spec`),
    delSaved: db.prepare('DELETE FROM saved_rolls WHERE guild_id = ? AND user_id = ? AND name = ?'),
    getPrefs: db.prepare('SELECT * FROM user_prefs WHERE guild_id = ? AND user_id = ?'),
    putPlain: db.prepare(`INSERT INTO user_prefs (guild_id, user_id, plain_text) VALUES (?, ?, ?)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET plain_text = excluded.plain_text`),
    getSchedule: db.prepare('SELECT * FROM schedules WHERE guild_id = ?'),
    allSchedules: db.prepare('SELECT * FROM schedules'),
    putSchedule: db.prepare(`INSERT OR REPLACE INTO schedules
      (guild_id, at, timezone, note, repeat_days, remind_minutes, channel_id, lead_sent, start_sent)
      VALUES (:guild_id, :at, :timezone, :note, :repeat_days, :remind_minutes, :channel_id, :lead_sent, :start_sent)`),
    delSchedule: db.prepare('DELETE FROM schedules WHERE guild_id = ?'),
    getTutorial: db.prepare('SELECT state FROM tutorials WHERE guild_id = ?'),
    putTutorial: db.prepare(`INSERT INTO tutorials (guild_id, state) VALUES (?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET state = excluded.state, updated_at = datetime('now')`),
    delTutorial: db.prepare('DELETE FROM tutorials WHERE guild_id = ?'),
    sessionNow: db.prepare('SELECT * FROM sessions WHERE guild_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1'),
    sessionById: db.prepare('SELECT * FROM sessions WHERE id = ?'),
    sessionByNumber: db.prepare('SELECT * FROM sessions WHERE guild_id = ? AND campaign_id IS ? AND number = ?'),
    lastSessionNumber: db.prepare('SELECT MAX(number) AS n FROM sessions WHERE guild_id = ? AND campaign_id IS ?'),
    sessions: db.prepare('SELECT * FROM sessions WHERE guild_id = ? AND campaign_id IS ? ORDER BY number DESC'),
    addSession: db.prepare('INSERT INTO sessions (guild_id, campaign_id, number, title) VALUES (?, ?, ?, ?)'),
    saveSession: db.prepare('UPDATE sessions SET notes = ?, stats = ? WHERE id = ?'),
    endSession: db.prepare("UPDATE sessions SET ended_at = datetime('now') WHERE id = ?"),
    addFeedback: db.prepare('INSERT INTO feedback (guild_id, user_id, kind, text, created_at) VALUES (?, ?, ?, ?, ?)'),
    feedback: db.prepare('SELECT * FROM feedback WHERE guild_id = ? ORDER BY id DESC LIMIT ?'),
    feedbackSince: db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE guild_id = ? AND user_id = ? AND created_at >= ?'),
  };
  const session = (row) => (row ? { ...row, notes: JSON.parse(row.notes), stats: JSON.parse(row.stats) } : null);
  const toArchive = (row) => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([k]) => !NOT_COPIED.includes(k))));
  const char = (row) => hydrate('characters', row);
  const npc = (row) => hydrate('npcs', row);

  return {
    raw: db,

    // ---- /feedback ----
    addFeedback(guildId, userId, kind, text, at = Math.floor(Date.now() / 1000)) {
      return Number(q.addFeedback.run(guildId, userId, kind, text, at).lastInsertRowid);
    },
    listFeedback(guildId, limit = 10) {
      return q.feedback.all(guildId, limit);
    },
    feedbackCountSince(guildId, userId, sinceSec) {
      return q.feedbackSince.get(guildId, userId, sinceSec).n;
    },

    // ---- player characters ----
    createCharacter(guildId, userId, fields) {
      const id = insert('characters', { guild_id: guildId, user_id: userId, ...fields });
      if (!q.charActive.get(guildId, userId)) q.setActive.run(id); // first character becomes active
      return char(q.charById.get(id));
    },
    getCharacter(guildId, userId, name) {
      return char(name ? q.charByName.get(guildId, userId, name) : q.charActive.get(guildId, userId));
    },
    getById(id) {
      return char(q.charById.get(id));
    },
    listCharacters(guildId, userId) {
      return (userId ? q.charsOfUser.all(guildId, userId) : q.charsOfGuild.all(guildId)).map(char);
    },
    /** Every player's active character (the party). */
    party(guildId) {
      return q.party.all(guildId).map(char);
    },
    setActive(c) {
      q.clearActive.run(c.guild_id, c.user_id);
      q.setActive.run(c.id);
    },
    updateCharacter(id, fields) {
      update('characters', id, fields);
      return char(q.charById.get(id));
    },
    deleteCharacter(c) {
      q.delChar.run(c.id);
      if (c.active) {
        const next = q.charsOfUser.get(c.guild_id, c.user_id);
        if (next) q.setActive.run(next.id);
      }
    },
    setSummaryMessage(id, messageId) {
      q.setSummary.run(messageId, id);
    },

    // ---- NPCs (GM stat blocks) ----
    createNpc(guildId, fields) {
      return npc(q.npcById.get(insert('npcs', { guild_id: guildId, ...fields })));
    },
    getNpc(guildId, name) {
      return npc(q.npcByName.get(guildId, name));
    },
    getNpcById(id) {
      return npc(q.npcById.get(id));
    },
    listNpcs(guildId) {
      return q.npcs.all(guildId).map(npc);
    },
    updateNpc(id, fields) {
      update('npcs', id, fields);
      return npc(q.npcById.get(id));
    },
    deleteNpc(id) {
      q.delNpc.run(id);
    },

    // ---- settings ----
    getSettings(guildId) {
      const blank = Object.fromEntries(SETTING_KEYS.map((k) => [k, null]));
      return { ...blank, gm_bennies: 0, guild_id: guildId, ...q.settings.get(guildId) };
    },
    setSetting(guildId, key, value) {
      if (!SETTING_KEYS.includes(key)) throw new Error(`Unknown setting ${key}`);
      db.prepare(
        `INSERT INTO guild_settings (guild_id, "${key}") VALUES (?, ?)
         ON CONFLICT(guild_id) DO UPDATE SET "${key}" = excluded."${key}"`,
      ).run(guildId, value);
    },

    // ---- encounter (Action Deck) ----
    getEncounter(guildId) {
      const row = q.getEnc.get(guildId);
      return row ? JSON.parse(row.state) : null;
    },
    saveEncounter(guildId, state) {
      q.putEnc.run(guildId, JSON.stringify(state));
    },
    endEncounter(guildId) {
      q.delEnc.run(guildId);
    },

    // ---- imported campaign plan ----
    getPrep(guildId) {
      const row = db.prepare('SELECT * FROM prep WHERE guild_id = ?').get(guildId);
      return row ? { ...row, scenes: JSON.parse(row.scenes) } : null;
    },
    savePrep(guildId, { name, pitch = '', scenes = [] }, by = null) {
      db.prepare(`INSERT INTO prep (guild_id, name, pitch, scenes, imported_by) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(guild_id) DO UPDATE SET name = excluded.name, pitch = excluded.pitch, scenes = excluded.scenes,
          imported_by = excluded.imported_by, imported_at = datetime('now')`)
        .run(guildId, name, pitch, JSON.stringify(scenes), by);
    },

    // ---- campaigns (playthroughs) ----
    /** Run fn inside one transaction: all of it happens, or none of it. */
    transaction(fn) {
      db.exec('BEGIN');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    currentCampaign(guildId) {
      return q.campaignNow.get(guildId) ?? null;
    },
    /** Close the current campaign (if any) and open a new one. */
    startCampaign(guildId, { name, pitch = '' }) {
      q.endCampaigns.run(guildId);
      return q.campaignById.get(Number(q.addCampaign.run(guildId, name, pitch).lastInsertRowid));
    },
    listCampaigns(guildId) {
      return q.campaigns.all(guildId);
    },
    /** Put a character away (saved whole) and take it off the active list. */
    archiveCharacter(c, campaignId) {
      q.addArchive.run(c.guild_id, campaignId ?? null, 'character', c.name, c.user_id, toArchive(c));
      q.delChar.run(c.id);
    },
    archiveNpc(n, campaignId) {
      q.addArchive.run(n.guild_id, campaignId ?? null, 'npc', n.name, null, toArchive(n));
      q.delNpc.run(n.id);
    },
    /** Saved characters or NPCs, newest first, with the campaign they came from. */
    listArchived(guildId, kind = 'character') {
      return q.archived.all(guildId, kind);
    },
    getArchived(id) {
      return q.archivedById.get(id) ?? null;
    },
    // ---- Dramatic Task ----
    getTask(guildId) {
      const row = q.getTask.get(guildId);
      return row ? JSON.parse(row.state) : null;
    },
    saveTask(guildId, state) {
      q.putTask.run(guildId, JSON.stringify(state));
    },
    endTask(guildId) {
      q.delTask.run(guildId);
    },

    // ---- saved rolls ----
    listSaved(guildId, userId) {
      return q.listSaved.all(guildId, userId).map((r) => ({ ...r, spec: JSON.parse(r.spec) }));
    },
    getSaved(guildId, userId, name) {
      const r = q.getSaved.get(guildId, userId, name);
      return r ? { ...r, spec: JSON.parse(r.spec) } : null;
    },
    getSavedById(id) {
      const r = q.getSavedById.get(id);
      return r ? { ...r, spec: JSON.parse(r.spec) } : null;
    },
    saveRoll(guildId, userId, name, spec) {
      q.putSaved.run(guildId, userId, name, JSON.stringify(spec));
      return this.getSaved(guildId, userId, name);
    },
    deleteSaved(guildId, userId, name) {
      return q.delSaved.run(guildId, userId, name).changes > 0;
    },

    // ---- preferences ----
    getPrefs(guildId, userId) {
      return q.getPrefs.get(guildId, userId) ?? { guild_id: guildId, user_id: userId, plain_text: 0 };
    },
    setPlainText(guildId, userId, on) {
      q.putPlain.run(guildId, userId, on ? 1 : 0);
    },

    // ---- schedule ----
    getSchedule(guildId) {
      return q.getSchedule.get(guildId) ?? null;
    },
    allSchedules() {
      return q.allSchedules.all();
    },
    saveSchedule(s) {
      q.putSchedule.run({
        note: null, repeat_days: 0, remind_minutes: 60, channel_id: null, lead_sent: 0, start_sent: 0, ...s,
      });
      return this.getSchedule(s.guild_id);
    },
    endSchedule(guildId) {
      q.delSchedule.run(guildId);
    },

    // ---- tutorial ----
    getTutorial(guildId) {
      const row = q.getTutorial.get(guildId);
      return row ? JSON.parse(row.state) : null;
    },
    saveTutorial(guildId, state) {
      q.putTutorial.run(guildId, JSON.stringify(state));
    },
    endTutorial(guildId) {
      q.delTutorial.run(guildId);
    },

    // ---- sessions ----
    currentSession(guildId) {
      return session(q.sessionNow.get(guildId));
    },
    /** Open session number N+1 of the current campaign (closing any open one). */
    startSession(guildId, title = '') {
      const open = q.sessionNow.get(guildId);
      if (open) q.endSession.run(open.id);
      const campaignId = q.campaignNow.get(guildId)?.id ?? null;
      const number = (q.lastSessionNumber.get(guildId, campaignId)?.n ?? 0) + 1;
      return session(q.sessionById.get(Number(q.addSession.run(guildId, campaignId, number, title).lastInsertRowid)));
    },
    saveSession(s) {
      q.saveSession.run(JSON.stringify(s.notes), JSON.stringify(s.stats), s.id);
    },
    endSession(id) {
      q.endSession.run(id);
      return session(q.sessionById.get(id));
    },
    /** Sessions of the current campaign, newest first. */
    listSessions(guildId) {
      return q.sessions.all(guildId, q.campaignNow.get(guildId)?.id ?? null).map(session);
    },
    getSessionByNumber(guildId, number) {
      return session(q.sessionByNumber.get(guildId, q.campaignNow.get(guildId)?.id ?? null, number));
    },
    /** Count something in the open session's stats (no-op if no session is open). */
    bumpStat(guildId, key, by = 1) {
      const s = session(q.sessionNow.get(guildId));
      if (!s) return;
      s.stats[key] = (s.stats[key] ?? 0) + by;
      q.saveSession.run(JSON.stringify(s.notes), JSON.stringify(s.stats), s.id);
    },

    /** Bring a saved character back to its player. Throws if they already have one with that name. */
    restoreCharacter(archiveId) {
      const row = q.archivedById.get(archiveId);
      if (!row || row.kind !== 'character') return null;
      const fields = JSON.parse(row.data);
      return this.transaction(() => {
        const restored = this.createCharacter(row.guild_id, row.user_id, fields);
        q.delArchive.run(archiveId);
        return restored;
      });
    },
  };
}
