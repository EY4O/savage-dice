// The running bot leaves its process id in data/bot.pid, so the manager can tell
// when the bot is already running somewhere else (say, in a terminal) and not start a second copy.
import { writeFileSync, readFileSync, unlinkSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

export const PID_FILE = fileURLToPath(new URL('../data/bot.pid', import.meta.url));

export function writePidFile(path = PID_FILE, pid = process.pid) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, String(pid));
}

export function readPidFile(path = PID_FILE) {
  try {
    const n = Number(readFileSync(path, 'utf8').trim());
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Remove the file, but only if it's still ours (another copy may have taken it over). */
export function removePidFile(path = PID_FILE, pid = process.pid) {
  if (readPidFile(path) !== pid) return;
  try { unlinkSync(path); } catch { /* already gone */ }
}

export function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** Process ids get reused: only trust the file if that process is actually Node. */
export function isNodeProcess(pid) {
  return new Promise((resolve) => {
    const done = (err, out) => resolve(!err && /\bnode(\.exe)?\b/i.test(String(out)));
    if (process.platform === 'win32') execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true }, done);
    else execFile('ps', ['-p', String(pid), '-o', 'comm='], done);
  });
}

/** The bot's process id if it's running (started anywhere), else null. Tidies up a stale file. */
export async function findRunningBot(path = PID_FILE) {
  const pid = readPidFile(path);
  if (!pid) return null;
  if (isAlive(pid) && (await isNodeProcess(pid))) return { pid };
  try { unlinkSync(path); } catch { /* already gone */ }
  return null;
}

/** Stop a process we didn't start, and wait (up to timeoutMs) for it to go. */
export async function stopProcess(pid, { timeoutMs = 5000, path = PID_FILE } = {}) {
  try { process.kill(pid); } catch { /* already gone */ }
  const end = Date.now() + timeoutMs;
  while (isAlive(pid) && Date.now() < end) await new Promise((r) => setTimeout(r, 200));
  const gone = !isAlive(pid);
  if (gone) removePidFile(path, pid);
  return gone;
}
