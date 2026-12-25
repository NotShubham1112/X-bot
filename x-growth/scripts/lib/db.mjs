import { DatabaseSync } from 'node:sqlite';
import { P, ensureDirs } from './paths.mjs';
import { nowIso, istDate, safeJsonParse, toIstIso } from './util.mjs';

let _db = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  taken_at TEXT NOT NULL,
  followers INTEGER, following INTEGER, tweet_count INTEGER, listed_count INTEGER, like_count INTEGER,
  impressions INTEGER, engagements INTEGER, likes INTEGER, replies INTEGER, reposts INTEGER, quotes INTEGER, bookmarks INTEGER,
  profile_visits INTEGER, link_clicks INTEGER,
  source TEXT,
  raw TEXT
);
CREATE TABLE IF NOT EXISTS baseline_tweets (
  id TEXT PRIMARY KEY,
  created_at TEXT,
  text TEXT,
  kind TEXT,
  impressions INTEGER, likes INTEGER, replies INTEGER, reposts INTEGER, quotes INTEGER, bookmarks INTEGER,
  url TEXT,
  raw TEXT
);
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  pillar TEXT,
  format TEXT,
  title TEXT,
  tweets_json TEXT NOT NULL,
  text TEXT NOT NULL,
  target_tweet_id TEXT,
  target_author TEXT,
  target_url TEXT,
  source_refs TEXT,
  claim_notes TEXT,
  author TEXT,
  revision_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  editor_verdict TEXT,
  editor_notes TEXT,
  reviewed_at TEXT,
  scheduled_for TEXT,
  approved_at TEXT,
  approved_by TEXT,
  approved_hash TEXT,
  editor_hash TEXT,
  published_at TEXT,
  published_tweet_ids TEXT,
  published_url TEXT,
  publish_error TEXT,
  experiment TEXT,
  metrics_json TEXT,
  metrics_updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
CREATE INDEX IF NOT EXISTS idx_posts_published ON posts(published_at);
CREATE TABLE IF NOT EXISTS research (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  source_type TEXT,
  published_at TEXT,
  found_at TEXT NOT NULL,
  pillar TEXT,
  summary TEXT,
  why_it_matters TEXT,
  evidence_level TEXT,
  claims TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  used_in TEXT
);
CREATE TABLE IF NOT EXISTS opportunities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tweet_id TEXT NOT NULL UNIQUE,
  author_handle TEXT,
  author_name TEXT,
  tweet_url TEXT,
  tweet_text TEXT,
  tweet_created_at TEXT,
  conversation_context TEXT,
  why_relevant TEXT,
  pillar TEXT,
  discovered_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  draft_id TEXT,
  replied_tweet_id TEXT
);
CREATE TABLE IF NOT EXISTS people (
  handle TEXT PRIMARY KEY,
  name TEXT,
  bio TEXT,
  focus TEXT,
  follower_count INTEGER,
  relevance TEXT,
  relation TEXT,
  notes TEXT,
  url TEXT,
  first_seen TEXT,
  last_seen TEXT
);
CREATE TABLE IF NOT EXISTS learnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  area TEXT NOT NULL,
  text TEXT NOT NULL,
  evidence TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  week_start TEXT,
  name TEXT,
  hypothesis TEXT,
  variable TEXT,
  variants_json TEXT,
  metric TEXT,
  status TEXT,
  result TEXT,
  decision TEXT,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS calendar (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  scheduled_time TEXT,
  slot TEXT NOT NULL DEFAULT 'main',
  pillar TEXT,
  format TEXT,
  topic TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'planned',
  post_id TEXT,
  UNIQUE(date, slot)
);
CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT,
  action TEXT NOT NULL,
  target TEXT,
  status TEXT NOT NULL,
  detail TEXT,
  tweet_id TEXT,
  url TEXT
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT,
  phase TEXT,
  agent TEXT,
  started_at TEXT,
  ended_at TEXT,
  status TEXT,
  exit_code INTEGER,
  summary TEXT,
  error TEXT,
  meta_json TEXT
);
CREATE TABLE IF NOT EXISTS checkpoints (
  job TEXT NOT NULL,
  cursor TEXT NOT NULL,
  updated_at TEXT,
  PRIMARY KEY(job, cursor)
);
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);
`;

export function getDb() {
  if (_db) return _db;
  ensureDirs();
  const db = new DatabaseSync(P.db);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  migrate(db);
  _db = db;
  return db;
}

/** Add columns introduced after the first schema revision (safe for existing databases). */
function migrate(db) {
  const cols = new Set(db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name));
  for (const [name, type] of [
    ['approved_hash', 'TEXT'],
    ['editor_hash', 'TEXT'],
  ]) {
    if (!cols.has(name)) db.exec(`ALTER TABLE posts ADD COLUMN ${name} ${type}`);
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_posts_kind ON posts(kind);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_posts_target ON posts(target_tweet_id);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_actions_at ON actions(at);');
}

export function closeDb() {
  if (_db) {
    try {
      _db.close();
    } catch {
      /* ignore */
    }
    _db = null;
  }
}

export function inTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw err;
  }
}

export function getMeta(key, fallback = null) {
  const row = getDb().prepare('SELECT value FROM meta WHERE key = ?').get(key);
  if (!row) return fallback;
  return row.value;
}

export function getMetaJson(key, fallback = null) {
  const v = getMeta(key);
  return v === null ? fallback : safeJsonParse(v, fallback);
}

export function setMeta(key, value) {
  const v = typeof value === 'string' ? value : JSON.stringify(value);
  getDb()
    .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, v);
}

export function deleteMeta(key) {
  getDb().prepare('DELETE FROM meta WHERE key = ?').run(key);
}

export function usingMockWithoutAuth() {
  return Boolean(process.env.X_GROWTH_TEST_MOCK === '1');
}

/** Record a public action / attempt in the audit trail. Never pass secrets in detail. */
export function logAction({ actor = 'system', action, target = null, status, detail = null, tweetId = null, url = null }) {
  getDb()
    .prepare(
      'INSERT INTO actions (at, actor, action, target, status, detail, tweet_id, url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(toIstIso(), actor, action, target, status, detail, tweetId, url);
}

export function bumpUsage(kind, day = istDate()) {
  getDb()
    .prepare(
      'INSERT INTO usage (day, kind, count) VALUES (?, ?, 1) ON CONFLICT(day, kind) DO UPDATE SET count = count + 1'
    )
    .run(day, kind);
}

export function getUsage(kind, day = istDate()) {
  const row = getDb().prepare('SELECT count FROM usage WHERE day = ? AND kind = ?').get(day, kind);
  return row ? row.count : 0;
}

export function insertRun({ runId, phase, agent = null, startedAt = nowIso(), status = 'running', meta = null }) {
  const info = getDb()
    .prepare('INSERT INTO runs (run_id, phase, agent, started_at, status, meta_json) VALUES (?, ?, ?, ?, ?, ?)')
    .run(runId, phase, agent, startedAt, status, meta ? JSON.stringify(meta) : null);
  return Number(info.lastInsertRowid);
}

export function finishRun(id, { status, exitCode = null, summary = null, error = null, meta = null }) {
  getDb()
    .prepare(
      'UPDATE runs SET ended_at = ?, status = ?, exit_code = ?, summary = ?, error = ?, meta_json = COALESCE(?, meta_json) WHERE id = ?'
    )
    .run(nowIso(), status, exitCode, summary, error, meta ? JSON.stringify(meta) : null, id);
}

export function countRunsToday({ withAgentOnly = true } = {}) {
  const start = new Date(`${istDate()}T00:00:00+05:30`).toISOString();
  const end = new Date(new Date(`${istDate()}T00:00:00+05:30`).getTime() + 86400000).toISOString();
  const row = withAgentOnly
    ? getDb()
        .prepare(
          "SELECT COUNT(*) AS n FROM runs WHERE started_at >= ? AND started_at < ? AND agent IS NOT NULL AND status IN ('success','failed','running','timeout','stopped')"
        )
        .get(start, end)
    : getDb()
        .prepare("SELECT COUNT(*) AS n FROM runs WHERE started_at >= ? AND started_at < ? AND status IN ('success','failed','running','timeout','stopped')")
        .get(start, end);
  return row.n;
}

export function setCheckpoint(job, cursor) {
  getDb()
    .prepare('INSERT INTO checkpoints (job, cursor, updated_at) VALUES (?, ?, ?) ON CONFLICT(job, cursor) DO UPDATE SET updated_at = excluded.updated_at')
    .run(job, String(cursor), nowIso());
}
