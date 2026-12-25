/**
 * Browser-only X adapter.
 *
 * Every X interaction goes through browser-use/browser-harness driving the
 * already-logged-in local browser. There is NO X API / OAuth code path here.
 *
 * Properties:
 *  - one global file lock serialises harness operations across processes;
 *  - each operation runs scripts/py/x_browser_ops.py via browser-harness.exe and
 *    receives one structured result on a marker line;
 *  - the Python script opens its own background tab and always closes it;
 *  - live operations are gated by the emergency stop + recorded consent;
 *  - no passwords, OTPs, cookies or tokens are ever asked for or logged.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { P, ensureDirs } from './paths.mjs';
import { browserConfig } from './env.mjs';
import { assertOperational, limits } from './control.mjs';
import { getUsage, bumpUsage } from './db.mjs';
import { GrowthError, nowIso, sleep, appendLog, truncate } from './util.mjs';

const MARKER = '@@XGROWTH@@';

function logBrowser(entry) {
  try {
    appendLog(P.browserLog, JSON.stringify({ at: nowIso(), ...entry }));
  } catch {
    /* logging must never break an operation */
  }
}

function touch(file) {
  try {
    const t = new Date();
    fs.utimesSync(file, t, t);
  } catch {
    /* ignore */
  }
}

async function acquireLock(timeoutMs) {
  ensureDirs();
  const file = path.join(P.locks, 'browser.lock');
  const started = Date.now();
  for (;;) {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: nowIso() }));
      fs.closeSync(fd);
      return () => {
        try {
          fs.unlinkSync(file);
        } catch {
          /* already gone */
        }
      };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      // Break a lock left behind by a crashed process.
      try {
        const st = fs.statSync(file);
        if (Date.now() - st.mtimeMs > timeoutMs) {
          fs.unlinkSync(file);
          continue;
        }
      } catch {
        /* lock disappeared; retry immediately */
        continue;
      }
      if (Date.now() - started > timeoutMs) {
        throw new GrowthError(
          `Browser lock is busy (${file}). Another x-growth browser operation is running or a stale lock exists. Wait, or remove the lock file if no operation is running.`,
          'BROWSER_BUSY'
        );
      }
      await sleep(250 + Math.floor(Math.random() * 200));
    }
  }
}

function killTree(child) {
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      child.kill('SIGKILL');
    }
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }
}

function executeHarness(payload, { timeoutMs, scriptPath }) {
  const cfg = browserConfig();
  const script = scriptPath || cfg.script;
  return new Promise((resolve) => {
    let scriptText;
    try {
      scriptText = fs.readFileSync(script, 'utf8');
    } catch (err) {
      resolve({
        spawnError: new GrowthError(
          `Browser operations script not found: ${script} (${err.message})`,
          'BROWSER_SCRIPT_MISSING'
        ),
      });
      return;
    }
    if (!fs.existsSync(cfg.harness)) {
      resolve({
        spawnError: new GrowthError(
          `browser-harness executable not found: ${cfg.harness}. Set X_BROWSER_HARNESS in .env to the venv entry point that has browser_use installed.`,
          'BROWSER_HARNESS_MISSING'
        ),
      });
      return;
    }
    let child;
    try {
      child = spawn(cfg.harness, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        env: {
          ...process.env,
          X_GROWTH_BROWSER_PAYLOAD: JSON.stringify(payload),
          PYTHONIOENCODING: 'utf-8',
          PYTHONUTF8: '1',
        },
      });
    } catch (err) {
      resolve({ spawnError: new GrowthError(`Could not start browser-harness: ${err.message}`, 'BROWSER_SPAWN_FAILED') });
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, Math.max(5000, timeoutMs));

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      stdout += d;
      if (stdout.length > 4_000_000) stdout = stdout.slice(-2_000_000);
    });
    child.stderr.on('data', (d) => {
      stderr += d;
      if (stderr.length > 400_000) stderr = stderr.slice(-200_000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr,
        spawnError: new GrowthError(`Could not run browser-harness: ${err.message}`, 'BROWSER_SPAWN_FAILED'),
      });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code, timedOut });
    });
    try {
      child.stdin.end(scriptText, 'utf8');
    } catch (err) {
      /* surfaced through close/error */
      stderr += `\nstdin write failed: ${err.message}`;
    }
  });
}

function parseMarker(stdout) {
  const idx = stdout.lastIndexOf(MARKER);
  if (idx < 0) return null;
  const rest = stdout.slice(idx + MARKER.length);
  const nl = rest.indexOf('\n');
  const line = (nl >= 0 ? rest.slice(0, nl) : rest).trim();
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

/**
 * Run one browser operation. Resolves with the structured result or throws a
 * GrowthError whose `.result` holds the raw structured result (including
 * `clicked` / `clickAttempted` for write operations).
 */
export async function runBrowserOp(op, payload = {}, { timeoutMs, requireConsent = true, scriptPath } = {}) {
  assertOperational();
  if (!requireConsent) {
    // Reserved for future read-only diagnostics; never used by publish paths.
  }
  const cfg = browserConfig();
  if (!op || typeof op !== 'string') throw new GrowthError('Browser operation name required.', 'BAD_INPUT');
  const willClick = op === 'publish' && payload.dryRun !== true;
  const lim = limits();
  if (willClick) {
    if (getUsage('x_writes') >= Number(lim.max_x_writes_per_day || 25)) {
      throw new GrowthError(
        `Daily X write cap reached (${lim.max_x_writes_per_day} write actions today). Raise limits.max_x_writes_per_day in config/control.json only if you mean to.`,
        'DAILY_WRITE_CAP'
      );
    }
  } else if (getUsage('x_reads') >= Number(lim.max_x_reads_per_day || 400)) {
    throw new GrowthError(
      `Daily browser read cap reached (${lim.max_x_reads_per_day} reads today). It resets at midnight IST.`,
      'DAILY_READ_CAP'
    );
  }
  const fullPayload = { ...payload, op };
  const lockTimeout = cfg.lockTimeoutMs;
  const release = await acquireLock(lockTimeout);
  const heartbeat = setInterval(() => touch(path.join(P.locks, 'browser.lock')), 15000);
  const started = Date.now();
  let res;
  try {
    res = await executeHarness(fullPayload, {
      timeoutMs: timeoutMs || (op === 'publish' ? cfg.publishTimeoutMs : cfg.opTimeoutMs),
      scriptPath: scriptPath || cfg.script,
    });
  } finally {
    clearInterval(heartbeat);
    release();
  }
  const ms = Date.now() - started;
  if (res.spawnError) {
    logBrowser({ op, ok: false, errorKind: res.spawnError.code, ms });
    throw res.spawnError;
  }
  const parsed = parseMarker(res.stdout || '');
  if (!parsed) {
    const tail = truncate(String(res.stderr || res.stdout || '').replace(/\s+/g, ' '), 400);
    const why = res.timedOut
      ? `Browser operation "${op}" timed out after ${timeoutMs || cfg.opTimeoutMs}ms.`
      : `Browser operation "${op}" produced no structured result (exit ${res.code}).`;
    logBrowser({ op, ok: false, errorKind: res.timedOut ? 'BROWSER_TIMEOUT' : 'BROWSER_NO_RESULT', ms, tail });
    throw new GrowthError(`${why} ${tail}`, res.timedOut ? 'BROWSER_TIMEOUT' : 'BROWSER_NO_RESULT');
  }
  const ok = parsed.ok !== false;
  // Every live attempt is counted. A write is counted when a click was attempted
  // (including an uncertain one), so a crash can never lead to uncounted reposts.
  try {
    if (willClick) {
      if (parsed.clickAttempted || parsed.clicked) bumpUsage('x_writes');
      else bumpUsage('x_reads');
    } else {
      bumpUsage('x_reads');
    }
  } catch {
    /* usage accounting must not mask the operation result */
  }
  logBrowser({
    op,
    ok,
    errorKind: ok ? null : parsed.errorKind,
    clicked: Boolean(parsed.clicked),
    clickAttempted: Boolean(parsed.clickAttempted),
    ms,
  });
  if (!ok) {
    const err = new GrowthError(parsed.error || `Browser operation "${op}" failed.`, parsed.errorKind || 'BROWSER_OP_FAILED');
    err.result = parsed;
    throw err;
  }
  return parsed;
}

const READ_DEFAULTS = { maxScrolls: 2, staleLimit: 2 };

function withDefaults(payload, defaults, handle) {
  return { handle, ...defaults, ...payload };
}

function defaultHandle(handle) {
  return String(handle || browserConfig().handle || '').trim().replace(/^@+/, '').toLowerCase();
}

export function browserPublish(payload, { timeoutMs } = {}) {
  return runBrowserOp('publish', payload, { timeoutMs });
}

export function browserProfile({ handle, tab = 'posts', maxScrolls = 8, staleLimit = 3, maxTweets = 0 } = {}) {
  return runBrowserOp('profile', { handle: defaultHandle(handle), tab, maxScrolls, staleLimit, maxTweets });
}

export function browserUser(handle) {
  return runBrowserOp('user', { handle: defaultHandle(handle) });
}

export function browserWhoami() {
  return runBrowserOp('whoami', { handle: defaultHandle() });
}

export function browserSearch({ query, mode = 'latest', maxScrolls = 2, staleLimit = 2, maxTweets = 0 }) {
  return runBrowserOp('search', { query, mode, maxScrolls, staleLimit, maxTweets });
}

export function browserTweet({ url, handle, tweetId, maxScrolls = 1, staleLimit = 2, maxTweets = 0 }) {
  return runBrowserOp('tweet', { url, handle: handle ? defaultHandle(handle) : undefined, tweetId, maxScrolls, staleLimit, maxTweets });
}

export function browserMentions({ maxScrolls = 2, staleLimit = 2, maxTweets = 40 } = {}) {
  return runBrowserOp('mentions', { maxScrolls, staleLimit, maxTweets });
}

export function browserAnalytics({ url, handle, tweetId } = {}) {
  return runBrowserOp('analytics', { url, handle: handle ? defaultHandle(handle) : undefined, tweetId });
}

/** Default adapter object; tests may pass their own object with the same methods. */
export const browserAdapter = {
  whoami: browserWhoami,
  profile: browserProfile,
  user: browserUser,
  search: browserSearch,
  tweet: browserTweet,
  mentions: browserMentions,
  analytics: browserAnalytics,
  publish: browserPublish,
};

export const _internals = { runBrowserOp, parseMarker, acquireLock };
