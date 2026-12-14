// Runs the bot as a child process: start, stop, restart, keep its log, and restart it if it crashes.
import { spawn as realSpawn } from 'node:child_process';
import { findRunningBot, stopProcess } from '../src/pidFile.js';

// Anything shaped like a Discord bot token never reaches the manager page.
const TOKEN_LIKE = /[\w-]{23,28}\.[\w-]{6,7}\.[\w-]{27,}/g;
export function redact(text) {
  return String(text).replace(TOKEN_LIKE, '[hidden]');
}

const CRASH_WINDOW_MS = 2 * 60 * 1000;
const MAX_CRASHES = 3;

export class BotProcess {
  constructor({
    cwd,
    spawn = realSpawn,
    findOther = () => findRunningBot(),
    stopOther = (pid) => stopProcess(pid),
    autoRestart = true,
    restartDelayMs = 5000,
    stopTimeoutMs = 8000,
    maxLines = 1000,
    now = Date.now,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
  } = {}) {
    Object.assign(this, { cwd, spawn, findOther, stopOther, autoRestart, restartDelayMs, stopTimeoutMs, maxLines, now, setTimer, clearTimer });
    this.state = 'stopped'; // stopped | starting | running | stopping | crashed
    this.child = null;
    this.since = null;
    this.info = {};
    this.lines = [];
    this.nextLine = 1;
    this.crashes = [];
    this.restartTimer = null;
    this.exited = null;
  }

  log(text, stream = 'manager') {
    for (const line of redact(text).split(/\r?\n/)) {
      if (!line.trim()) continue;
      this.lines.push({ n: this.nextLine++, t: this.now(), stream, text: line });
      this.readLine(line);
    }
    if (this.lines.length > this.maxLines) this.lines.splice(0, this.lines.length - this.maxLines);
  }

  readLine(line) {
    const login = line.match(/Logged in as (.+), serving (\d+) server/);
    if (login && this.child) {
      this.state = 'running';
      this.info.tag = login[1];
      this.info.servers = Number(login[2]);
    }
    const invite = line.match(/Invite me to a server: (\S+)/);
    if (invite) this.info.invite = invite[1];
  }

  logsAfter(n = 0) {
    return this.lines.filter((l) => l.n > n);
  }

  clearLogs() {
    this.lines = [];
  }

  async status() {
    const base = {
      state: this.state,
      pid: this.child?.pid ?? null,
      since: this.since,
      autoRestart: this.autoRestart,
      restartPending: Boolean(this.restartTimer),
      ...this.info,
    };
    if (this.child || this.restartTimer) return base;
    const other = await this.findOther();
    return other ? { ...base, state: 'elsewhere', pid: other.pid } : base;
  }

  async start() {
    this.cancelRestart();
    if (this.child) return { ok: false, message: 'The bot is already running.' };
    const other = await this.findOther();
    if (other) {
      return { ok: false, message: `The bot is already running in another window (process ${other.pid}). Press Stop to close that copy first.` };
    }
    let child;
    try {
      child = this.spawn(process.execPath, ['src/index.js'], {
        cwd: this.cwd,
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        env: { ...process.env, FORCE_COLOR: '0' },
        windowsHide: true,
      });
    } catch (err) {
      this.state = 'crashed';
      this.log(`✖ Couldn't start the bot: ${err.message}`);
      return { ok: false, message: `Couldn't start the bot: ${err.message}` };
    }
    this.child = child;
    this.state = 'starting';
    this.since = this.now();
    this.info = {};
    this.wantStop = false;
    this.log('▶ Starting the bot…');
    this.exited = new Promise((resolve) => {
      child.once('exit', (code, signal) => {
        this.onExit(child, code, signal);
        resolve();
      });
    });
    child.on('error', (err) => this.log(`✖ ${err.message}`));
    for (const [name, stream] of [['out', child.stdout], ['err', child.stderr]]) {
      if (!stream) continue;
      stream.setEncoding?.('utf8');
      let partial = '';
      stream.on('data', (chunk) => {
        const parts = (partial + chunk).split(/\r?\n/);
        partial = parts.pop();
        if (parts.length) this.log(parts.join('\n'), name);
      });
      stream.on('end', () => { if (partial) this.log(partial, name); partial = ''; });
    }
    return { ok: true, message: 'Starting the bot.' };
  }

  onExit(child, code, signal) {
    if (this.child !== child) return;
    this.child = null;
    this.since = null;
    if (this.wantStop) {
      this.state = 'stopped';
      this.log('■ The bot is stopped.');
      return;
    }
    this.state = 'crashed';
    this.log(`✖ The bot stopped unexpectedly (${signal ? `signal ${signal}` : `exit code ${code}`}).`);
    if (!this.autoRestart) return;
    const t = this.now();
    this.crashes = this.crashes.filter((c) => t - c < CRASH_WINDOW_MS);
    this.crashes.push(t);
    if (this.crashes.length > MAX_CRASHES) {
      this.log(`It crashed ${this.crashes.length} times in 2 minutes, so I've stopped restarting it. Check the messages above, then press Start.`);
      return;
    }
    this.log(`↻ Restarting in ${Math.round(this.restartDelayMs / 1000)} seconds…`);
    this.restartTimer = this.setTimer(() => {
      this.restartTimer = null;
      this.start();
    }, this.restartDelayMs);
  }

  cancelRestart() {
    if (!this.restartTimer) return false;
    this.clearTimer(this.restartTimer);
    this.restartTimer = null;
    return true;
  }

  async stop() {
    const cancelled = this.cancelRestart();
    const child = this.child;
    if (child) {
      this.wantStop = true;
      this.state = 'stopping';
      this.log('■ Stopping the bot…');
      try { child.send('shutdown'); } catch { child.kill(); }
      const force = this.setTimer(() => {
        if (this.child === child) {
          this.log('It didn\'t stop in time, so I closed it.');
          child.kill();
        }
      }, this.stopTimeoutMs);
      await this.exited;
      this.clearTimer(force);
      return { ok: true, message: 'Stopped the bot.' };
    }
    if (cancelled) {
      this.state = 'stopped';
      this.log('■ Cancelled the restart.');
      return { ok: true, message: 'Cancelled the restart.' };
    }
    const other = await this.findOther();
    if (other) {
      this.log(`■ Stopping the copy running in another window (process ${other.pid})…`);
      const gone = await this.stopOther(other.pid);
      this.state = 'stopped';
      this.log(gone ? '■ That copy is stopped.' : '✖ That copy didn\'t stop. Close its window by hand.');
      return gone ? { ok: true, message: 'Stopped the other copy.' } : { ok: false, message: 'That copy didn\'t stop. Close its window by hand.' };
    }
    this.state = 'stopped';
    return { ok: true, message: 'The bot was already stopped.' };
  }

  async restart() {
    const stopped = await this.stop();
    if (!stopped.ok) return stopped;
    this.crashes = [];
    return this.start();
  }
}
