// Automatic database backups: a copy of the whole database in data/backups/, once a day while the
// bot runs (and when it starts, if the last one is over a day old). The newest BACKUP_KEEP (14) are kept.
// To restore: stop the bot, copy a backup over data/bot.db, start the bot.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const DAY_MS = 24 * 60 * 60 * 1000;
// Daily backups are "bot-…", ones a GM asks for are "manual-…". Each kind is pruned on its own,
// so asking for lots of manual backups can never push the daily ones out.
const nameRe = (kind) => new RegExp(`^${kind === 'manual' ? 'manual' : 'bot'}-\\d{4}-\\d{2}-\\d{2}_\\d{4}(-\\d+)?\\.db$`);
const MANUAL_KEEP = 5;

export const backupDir = (dbPath) => join(dirname(resolve(dbPath)), 'backups');
const keepCount = (kind) => (kind === 'manual' ? MANUAL_KEEP : Math.max(1, Number(process.env.BACKUP_KEEP) || 14));

/** "bot-2026-12-13_1930-2.db" -> ["2026-12-13_1930", 2] (no suffix = 1). */
function sortKey(name) {
  const m = /(\d{4}-\d{2}-\d{2}_\d{4})(?:-(\d+))?\.db$/.exec(name);
  return [m[1], Number(m[2] ?? 1)];
}

/** Backups of one kind ('daily' or 'manual'), newest first: [{name, path, at (ms), size}]. */
export function listBackups(dbPath, kind = 'daily') {
  const dir = backupDir(dbPath);
  if (!existsSync(dir)) return [];
  const re = nameRe(kind);
  return readdirSync(dir)
    .filter((n) => re.test(n))
    .map((name) => {
      const path = join(dir, name);
      const s = statSync(path);
      return { name, path, at: s.mtimeMs, size: s.size };
    })
    // Newest first by the date in the name: file times change when a folder is copied or restored.
    .sort((a, b) => {
      const [sa, na] = sortKey(a.name);
      const [sb, nb] = sortKey(b.name);
      return sa === sb ? nb - na : sa < sb ? 1 : -1;
    });
}

const stamp = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

/** Write a consistent copy of the database (safe while the bot is running) and prune old ones. */
export function makeBackup(db, dbPath, { now = new Date(), kind = 'daily' } = {}) {
  if (!dbPath || dbPath === ':memory:') throw new Error('This database lives in memory, so there is nothing to back up.');
  const dir = backupDir(dbPath);
  mkdirSync(dir, { recursive: true });
  const prefix = kind === 'manual' ? 'manual' : 'bot';
  let path = join(dir, `${prefix}-${stamp(now)}.db`);
  for (let i = 2; existsSync(path); i++) path = join(dir, `${prefix}-${stamp(now)}-${i}.db`);
  db.raw.prepare('VACUUM INTO ?').run(path);
  const made = { path, name: path.split(/[\\/]/).pop(), size: statSync(path).size };
  const all = listBackups(dbPath, kind);
  for (const old of all.slice(keepCount(kind))) if (old.path !== path) rmSync(old.path, { force: true });
  return { ...made, kept: Math.min(all.length, keepCount(kind)) };
}

/** Back up now if the newest backup is a day old (or there is none). Returns the backup made, or null. */
export function backupIfDue(db, dbPath, nowMs = Date.now()) {
  if (!dbPath || dbPath === ':memory:' || process.env.BACKUPS === 'false') return null;
  const newest = listBackups(dbPath)[0];
  if (newest && nowMs - newest.at < DAY_MS - 60_000) return null;
  return makeBackup(db, dbPath, { now: new Date(nowMs) });
}

/** Check once at start-up and then every hour. */
export function startBackups(db, dbPath) {
  const tick = () => {
    try {
      const made = backupIfDue(db, dbPath);
      if (made) console.log(`[backup] saved ${made.name} (${Math.round(made.size / 1024)} KB).`);
    } catch (err) {
      console.warn(`[backup] failed: ${err.message}`);
    }
  };
  tick();
  return setInterval(tick, 60 * 60 * 1000).unref();
}
