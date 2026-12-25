import fs from 'node:fs';
import path from 'node:path';
import { P } from './paths.mjs';

let loaded = false;

/** Load project .env (if present) without overriding variables already set in the environment. */
export function loadEnv() {
  if (loaded) return;
  loaded = true;
  let raw = '';
  try {
    raw = fs.readFileSync(P.envFile, 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export function env(key, fallback = '') {
  loadEnv();
  const v = process.env[key];
  return v === undefined || v === '' ? fallback : v;
}

export function envNumber(key, fallback) {
  const n = Number(env(key, ''));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function normalizeHandle(handle) {
  return String(handle || '').trim().replace(/^@+/, '').toLowerCase();
}

const DEFAULT_HARNESS = 'D:\\PVTstar\\browser-use\\.venv\\Scripts\\browser-harness.exe';
const DEFAULT_OPENCODE = path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe');

/** Browser-only configuration. No X API / OAuth settings exist on purpose. */
export function browserConfig() {
  loadEnv();
  return {
    harness: env('X_BROWSER_HARNESS', DEFAULT_HARNESS),
    handle: normalizeHandle(env('X_BROWSER_HANDLE', 'notshubhamdev')),
    script: env('X_BROWSER_SCRIPT', P.browserScript),
    opTimeoutMs: envNumber('X_BROWSER_OP_TIMEOUT_MS', 240000),
    publishTimeoutMs: envNumber('X_BROWSER_PUBLISH_TIMEOUT_MS', 300000),
    lockTimeoutMs: envNumber('X_BROWSER_LOCK_TIMEOUT_MS', 240000),
  };
}

export function opencodeConfig() {
  loadEnv();
  return {
    bin: env('X_OPENCODE_BIN', fs.existsSync(DEFAULT_OPENCODE) ? DEFAULT_OPENCODE : 'opencode'),
    model: env('X_OPENCODE_MODEL', 'opencode/deepseek-v4.1-flash-free'),
  };
}

/** Remove anything that looks like a bearer token from text before logging. */
export function redact(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(auth_token|ct0|kdt|twid|sessionid|password|passwd|otp)=([^&\s;]+)/gi, '$1=[REDACTED]');
}
