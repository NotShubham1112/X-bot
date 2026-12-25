import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const IST_OFFSET_MIN = 330; // Asia/Kolkata, no DST
export const TZ_LABEL = 'Asia/Kolkata';

export const PILLARS = [
  'ai-agents',
  'opencode-coding-agents',
  'mcp-tool-use',
  'rag-vector-db',
  'llm-infra-local',
  'open-source-ai',
  'ai-experiments',
  'dev-tools-projects',
];

export const FORMATS = [
  'technical-post',
  'educational',
  'thread',
  'project-update',
  'engineering-breakdown',
  'technical-opinion',
  'tool-comparison',
  'research-explainer',
  'experiment-lesson',
];

export class GrowthError extends Error {
  constructor(message, code = 'ERROR', detail = null) {
    super(message);
    this.name = 'GrowthError';
    this.code = code;
    this.detail = detail;
  }
}

export const nowIso = () => new Date().toISOString();

function shifted(d) {
  return new Date(d.getTime() + IST_OFFSET_MIN * 60000);
}

export function istDate(d = new Date()) {
  return shifted(d).toISOString().slice(0, 10);
}

export function istParts(d = new Date()) {
  const iso = shifted(d).toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ (shifted wall clock)
  return {
    date: iso.slice(0, 10),
    time: iso.slice(11, 16),
    stamp: iso.slice(0, 19).replace(/[:T]/g, '-'),
    weekday: weekdayOfDate(iso.slice(0, 10)),
  };
}

/** ISO string with explicit +05:30 offset, for humans and logs. */
export function toIstIso(d = new Date()) {
  return shifted(d).toISOString().slice(0, 19) + '+05:30';
}

/** 0 = Sunday ... 6 = Saturday for a YYYY-MM-DD calendar date (interpreted in IST). */
export function weekdayOfDate(dateStr) {
  return new Date(`${dateStr}T12:00:00+05:30`).getUTCDay();
}

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + n);
  return shifted(new Date(d.getTime() - IST_OFFSET_MIN * 60000)).toISOString().slice(0, 10);
}

/** Monday of the week containing dateStr. */
export function weekStartOf(dateStr) {
  const day = weekdayOfDate(dateStr);
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(dateStr, diff);
}

/** Parse dates as UTC instants; date-only and offset-less datetimes are treated as Asia/Kolkata. */
export function parseDateFlexible(input) {
  if (input instanceof Date) return input;
  if (typeof input !== 'string' || !input.trim()) return null;
  const s = input.trim();
  let d;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    d = new Date(`${s}T00:00:00+05:30`);
  } else if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) {
    d = new Date(`${s.replace(' ', 'T')}+05:30`);
  } else {
    d = new Date(s);
  }
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Normalize to a UTC ISO string; returns null when invalid. */
export function normalizeIso(input) {
  const d = parseDateFlexible(input);
  return d ? d.toISOString() : null;
}

export function isDateOnly(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

export function isHttpUrl(s) {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const URL_RE = /https?:\/\/[^\s]+/g;
const URL_TRAILING = /[.,;:!?)\]}'"]+$/;

/**
 * X weighted character count (approximation of twitter-text v3):
 * - each URL counts as 23
 * - most Latin/etc. code points count 1, others (CJK, emoji, etc.) count 2
 */
export function weightedLength(text) {
  if (typeof text !== 'string') return Infinity;
  let total = 0;
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const before = text.slice(last, m.index);
    total += weightedPlain(before);
    let url = m[0].replace(URL_TRAILING, '');
    total += Math.min(23, [...url].length); // short URLs still count as their length
    // trailing punctuation stays in prose
    const trailing = m[0].length - url.length;
    total += weightedPlain(m[0].slice(url.length, url.length + trailing));
    last = m.index + m[0].length;
  }
  total += weightedPlain(text.slice(last));
  return total;
}

function weightedPlain(s) {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    const light =
      cp <= 4351 ||
      (cp >= 8192 && cp <= 8205) ||
      (cp >= 8208 && cp <= 8223) ||
      (cp >= 8242 && cp <= 8247);
    n += light ? 1 : 2;
  }
  return n;
}

export function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(URL_RE, ' ')
    .replace(/@[a-z0-9_]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokensOf(text) {
  const stop = new Set(['the', 'a', 'an', 'to', 'of', 'and', 'in', 'is', 'it', 'for', 'on', 'that', 'this', 'with', 'as', 'at', 'be', 'are', 'or', 'by', 'from', 'you', 'your', 'we', 'i']);
  return new Set(normalizeText(text).split(' ').filter((w) => w.length > 1 && !stop.has(w)));
}

export function jaccard(a, b) {
  const A = a instanceof Set ? a : tokensOf(a);
  const B = b instanceof Set ? b : tokensOf(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Duplicate if normalized text matches or token Jaccard is high. */
export function isNearDuplicate(a, b, threshold = 0.72) {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 40 && (na.includes(nb) || nb.includes(na))) return true;
  if (tokensOf(na).size < 5 || tokensOf(nb).size < 5) return false;
  return jaccard(tokensOf(na), tokensOf(nb)) >= threshold;
}

export function truncate(s, n = 120) {
  const str = String(s ?? '').replace(/\s+/g, ' ').trim();
  return str.length <= n ? str : str.slice(0, n - 1) + '…';
}

export function mdCell(s, n = 140) {
  return truncate(String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' '), n) || '—';
}

export function safeJsonParse(s, fallback = null) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

export function shortHash(s, len = 8) {
  return crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, len);
}

/** Canonical hash binding an approval / editor pass to the exact tweet texts (array of strings). */
export function contentHash(tweets) {
  return crypto.createHash('sha256').update(JSON.stringify(tweets)).digest('hex');
}

export function randomToken(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function atomicWrite(file, content, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content, mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}

export function appendLog(file, line) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, line.endsWith('\n') ? line : line + '\n');
  } catch {
    /* logging must never crash the tool */
  }
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Minimal CLI argument parser: positionals in `_`, --key value / --key=value / boolean flags. */
export function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      let key;
      let val;
      if (eq > 0) {
        key = a.slice(2, eq);
        val = a.slice(eq + 1);
      } else {
        key = a.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          val = next;
          i++;
        } else {
          val = true;
        }
      }
      if (Object.prototype.hasOwnProperty.call(args, key)) {
        args[key] = Array.isArray(args[key]) ? [...args[key], val] : [args[key], val];
      } else {
        args[key] = val;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

export function todayIst(d = new Date()) {
  return istDate(d);
}

const MONTH_NUMBERS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/**
 * Infer a tweet timestamp from the date label X renders on timeline articles.
 * Accepts "Nov 25", "Dec 31, 2025", "Nov 25, 2026" or an explicit datetime attr.
 * Without a year, picks the most recent occurrence that is not in the future (IST).
 */
export function inferTweetDate(label, datetime = null, now = new Date()) {
  if (datetime) {
    const d = new Date(datetime);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const raw = String(label || '').trim();
  if (!raw) return null;
  const m = raw.match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2})(?:,\s*(\d{4}))?$/);
  if (!m) return null;
  const month = MONTH_NUMBERS[m[1].toLowerCase()];
  const day = Number(m[2]);
  if (!month || !day) return null;
  const istNow = new Date(now.getTime() + IST_OFFSET_MIN * 60000); // shifted wall clock
  const nowY = istNow.getUTCFullYear();
  let year;
  if (m[3]) {
    year = Number(m[3]);
  } else {
    year = nowY;
    const candidate = Date.UTC(year, month - 1, day);
    const today = Date.UTC(nowY, istNow.getUTCMonth(), istNow.getUTCDate());
    if (candidate > today + 86400000) year -= 1;
  }
  // X renders dates in the viewer's timezone; anchor at 12:00 IST to avoid date drift.
  return new Date(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T12:00:00+05:30`).toISOString();
}

export function isSunday(dateStr = todayIst()) {
  return weekdayOfDate(dateStr) === 0;
}
