/**
 * Validated ingestion of agent outputs (and human planning input) into SQLite.
 *
 * Agents write JSON payloads to state/inbox/ and run `node scripts/x.mjs ingest <file>`.
 * Nothing in a payload is trusted: every item is validated, deduplicated against
 * existing state, capacity-capped and audited.
 */

import fs from 'node:fs';
import { P, ensureDirs } from './paths.mjs';
import { getDb, setMeta, logAction, getMetaJson } from './db.mjs';
import { limits } from './control.mjs';
import {
  PILLARS,
  FORMATS,
  GrowthError,
  nowIso,
  todayIst,
  weekStartOf,
  normalizeIso,
  isDateOnly,
  isHttpUrl,
  weightedLength,
  isNearDuplicate,
  normalizeText,
  truncate,
  contentHash,
  shortHash,
  randomToken,
  atomicWrite,
  istDate,
} from './util.mjs';
import { renderMemory } from './memory.mjs';

const EVIDENCE_LEVELS = ['primary', 'reputable', 'community', 'unverified'];
const LEARNING_AREAS = ['performance', 'research', 'process', 'account', 'writing_style', 'strategy'];
const EXPERIMENT_STATUSES = ['planned', 'running', 'completed', 'abandoned'];
const TYPES = ['research', 'drafts', 'replies', 'opportunities', 'people', 'learnings', 'plan', 'editor_review'];

class ItemError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function fail(code, message) {
  throw new ItemError(code, message);
}

function cleanText(s) {
  return String(s ?? '').replace(/\r\n?/g, '\n').trim();
}

function handleOf(h) {
  const v = String(h ?? '').trim().replace(/^@+/, '').toLowerCase();
  return /^[a-z0-9_]{1,15}$/.test(v) ? v : null;
}

function dayBounds() {
  const start = new Date(`${todayIst()}T00:00:00+05:30`).toISOString();
  const end = new Date(new Date(start).getTime() + 86400000).toISOString();
  return { start, end };
}

function newPostId(db, prefix) {
  for (let i = 0; i < 20; i++) {
    const id = `${prefix}-${istDate().replace(/-/g, '')}-${randomToken(3)}`;
    const exists = db.prepare('SELECT 1 AS x FROM posts WHERE id = ?').get(id);
    if (!exists) return id;
  }
  throw new Error('Could not allocate a unique post id');
}

function normalizeSourceRefs(refs) {
  if (refs === undefined || refs === null) return [];
  const arr = Array.isArray(refs) ? refs : [refs];
  for (const r of arr) {
    if (!isHttpUrl(String(r))) fail('INVALID_SOURCE_REF', `source_refs must be http(s) URLs (got ${JSON.stringify(r)})`);
  }
  return arr.map(String);
}

/** Validate and normalize tweet parts for a post kind. */
function validateParts(kind, item) {
  let parts;
  if (kind === 'reply' || kind === 'original') {
    if (Array.isArray(item.tweets)) parts = item.tweets;
    else if (typeof item.text === 'string') parts = [item.text];
    else fail('MISSING_TEXT', 'text (or a one-element tweets array) is required');
  } else if (kind === 'thread') {
    if (!Array.isArray(item.tweets)) fail('MISSING_THREAD_PARTS', 'thread drafts need a tweets array with 2–7 parts');
    parts = item.tweets;
  } else {
    fail('BAD_KIND', `Unsupported post kind: ${kind}`);
  }
  parts = parts.map((p) => cleanText(p));
  if (kind === 'reply' || kind === 'original') {
    if (parts.length !== 1) fail('BAD_PARTS', `${kind} needs exactly one text part`);
  } else if (parts.length < 2 || parts.length > 7) {
    fail('BAD_PARTS', `thread needs 2–7 parts (got ${parts.length})`);
  }
  parts.forEach((p, i) => {
    if (!p) fail('EMPTY_PART', `part ${i + 1} is empty`);
    const len = weightedLength(p);
    if (len > 280) fail('TOO_LONG', `part ${i + 1} is ${len} weighted characters (max 280)`);
  });
  return parts;
}

const BAIT_PATTERNS = [
  /game[\s-]?changer/i,
  /let'?s dive in/i,
  /here'?s why/i,
  /like and (re)?(tweet|post|share)/i,
  /(follow|repost) (for|to win)/i,
  /drop your (portfolio|link|handle)/i,
  /who'?s with me/i,
  /let that sink in/i,
  /you won'?t believe/i,
  /thread\s*🧵/i,
  /agree\?/i,
  /thoughts\?/i,
];

/** Soft style warnings; never block ingestion. */
export function styleWarnings(texts, label = 'post') {
  const joined = texts.join('\n');
  const warnings = [];
  const hashtags = joined.match(/#[\p{L}\p{N}_]+/gu) || [];
  if (hashtags.length > 2) warnings.push(`${label}: ${hashtags.length} hashtags — hashtag piles are off-style`);
  for (const re of BAIT_PATTERNS) {
    const m = joined.match(re);
    if (m) warnings.push(`${label}: engagement-bait phrase "${m[0]}" — rewrite without bait`);
  }
  if ((joined.match(/👇|⬇️|🧵/gu) || []).length > 1) warnings.push(`${label}: multiple hook emoji — likely repetitive hook`);
  return warnings;
}

function findDuplicate(db, joined, excludeId = null) {
  const rows = db.prepare("SELECT id, text, status FROM posts WHERE status != 'rejected'").all();
  for (const r of rows) {
    if (excludeId && r.id === excludeId) continue;
    if (isNearDuplicate(joined, r.text || '')) return r;
  }
  return null;
}

function normalizeDateField(v, code = 'INVALID_DATE') {
  if (v === undefined || v === null || v === '') return null;
  if (isDateOnly(String(v))) return String(v);
  const iso = normalizeIso(String(v));
  if (!iso) fail(code, `Not a valid date: ${JSON.stringify(v)}`);
  return iso;
}

function normalizeDateTimeField(v, code = 'INVALID_DATETIME') {
  if (v === undefined || v === null || v === '') return null;
  const iso = normalizeIso(String(v));
  if (!iso) fail(code, `Not a valid date/time: ${JSON.stringify(v)}`);
  return iso;
}

function checkPillar(p) {
  if (p === undefined || p === null || p === '') return null;
  if (!PILLARS.includes(p)) fail('INVALID_PILLAR', `Unknown pillar ${JSON.stringify(p)}. Use one of: ${PILLARS.join(', ')}`);
  return p;
}

function checkFormat(f, required = true) {
  if (f === undefined || f === null || f === '') {
    if (required) fail('INVALID_FORMAT', `format is required. Use one of: ${FORMATS.join(', ')}`);
    return null;
  }
  if (!FORMATS.includes(f)) fail('INVALID_FORMAT', `Unknown format ${JSON.stringify(f)}. Use one of: ${FORMATS.join(', ')}`);
  return f;
}

function shorten(s, n = 160) {
  return truncate(String(s || ''), n);
}

// ---------------------------------------------------------------------------
// Per-type handlers. Each returns {ingested, updated, skipped, ids, notes} and
// pushes warnings; errors are captured per item by the caller wrapper below.
// ---------------------------------------------------------------------------

function ingestResearch(db, data, ctx) {
  const items = Array.isArray(data.items) ? data.items : fail('BAD_INPUT', 'research payload needs an items array');
  let ingested = 0;
  let skipped = 0;
  for (const it of items) {
    try {
      const title = cleanText(it.title);
      if (!title) fail('MISSING_TITLE', 'title is required');
      const url = String(it.url || '').trim();
      if (!isHttpUrl(url)) fail('INVALID_URL', `url must be http(s): ${JSON.stringify(it.url)}`);
      const pillar = it.pillar && it.pillar !== 'general' ? checkPillar(it.pillar) : (it.pillar || null);
      const evidence = it.evidence_level || 'unverified';
      if (!EVIDENCE_LEVELS.includes(evidence)) fail('INVALID_EVIDENCE', `evidence_level must be one of ${EVIDENCE_LEVELS.join(', ')}`);
      const claims = it.claims === undefined ? null : typeof it.claims === 'string' ? JSON.stringify([it.claims]) : JSON.stringify(it.claims);
      const published = normalizeDateField(it.published_at);
      const info = db
        .prepare(
          'INSERT OR IGNORE INTO research (title, url, source_type, published_at, found_at, pillar, summary, why_it_matters, evidence_level, claims, status, used_in) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
        )
        .run(
          title.slice(0, 300),
          url,
          String(it.source_type || 'other').slice(0, 40),
          published,
          nowIso(),
          pillar,
          it.summary ? truncate(cleanText(it.summary), 1200) : null,
          it.why_it_matters ? truncate(cleanText(it.why_it_matters), 800) : null,
          evidence,
          claims,
          'new',
          null
        );
      if (info.changes > 0) {
        ingested++;
        ctx.ids.push(`research:${url}`);
      } else skipped++;
    } catch (err) {
      ctx.errors.push({ type: 'research', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
    }
  }
  return { ingested, updated: 0, skipped };
}

function titleOf(it) {
  if (!it || typeof it !== 'object') return String(it);
  return shorten(it.title || it.name || it.post_id || it.id || it.handle || it.target_tweet_id || JSON.stringify(it), 80);
}

function ingestDrafts(db, data, ctx) {
  const drafts = Array.isArray(data.drafts) ? data.drafts : fail('BAD_INPUT', 'drafts payload needs a drafts array');
  const lim = limits();
  const { start, end } = dayBounds();
  let ingested = 0;
  let updated = 0;
  for (const it of drafts) {
    try {
      const kind = it.kind === undefined ? (Array.isArray(it.tweets) && it.tweets.length > 1 ? 'thread' : 'original') : it.kind;
      if (!['original', 'thread'].includes(kind)) fail('BAD_KIND', `draft kind must be original or thread (got ${JSON.stringify(kind)})`);
      const parts = validateParts(kind, it);
      const pillar = checkPillar(it.pillar);
      const format = checkFormat(it.format, true);
      const refs = normalizeSourceRefs(it.source_refs);
      const joined = parts.join('\n\n');
      const label = it.id || titleOf(it);
      ctx.warnings.push(...styleWarnings(parts, label));

      const existingId = it.id ? String(it.id) : null;
      let existing = null;
      if (existingId) {
        existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(existingId);
        if (!existing) fail('POST_NOT_FOUND', `No draft with id ${existingId}`);
        if (!['draft', 'needs_revision', 'ready'].includes(existing.status)) {
          fail('NOT_EDITABLE', `Draft ${existingId} is ${existing.status}; only draft/needs_revision/ready content can be revised by the writer`);
        }
      }
      // Duplicate check against every non-rejected post (and earlier items in this payload).
      const dup = findDuplicate(db, joined, existingId);
      const inPayloadDup = ctx.acceptedTexts.find((t) => t.id !== existingId && isNearDuplicate(joined, t.text));
      if (dup) fail('DUPLICATE', `Near-duplicate of existing post ${dup.id} (${dup.status}): ${shorten(dup.text, 90)}`);
      if (inPayloadDup) fail('DUPLICATE', `Near-duplicate of another draft in this same payload (${inPayloadDup.id})`);

      const tweetsJson = JSON.stringify(parts);
      if (existing) {
        db.prepare(
          `UPDATE posts SET kind = ?, pillar = ?, format = ?, title = ?, tweets_json = ?, text = ?, source_refs = ?, claim_notes = ?, author = ?, experiment = ?,
             revision_count = revision_count + 1, updated_at = ?, status = 'draft', editor_verdict = NULL, editor_notes = NULL, reviewed_at = NULL,
             editor_hash = NULL, approved_hash = NULL, approved_at = NULL, approved_by = NULL, scheduled_for = NULL WHERE id = ?`
        ).run(
          kind,
          pillar,
          format,
          it.title ? String(it.title).slice(0, 140) : null,
          tweetsJson,
          joined,
          JSON.stringify(refs),
          it.claim_notes ? truncate(cleanText(it.claim_notes), 1500) : null,
          String(it.author || ctx.actor || 'x-writer').slice(0, 60),
          it.experiment ? String(it.experiment).slice(0, 60) : null,
          nowIso(),
          existing.id
        );
        ctx.acceptedTexts.push({ id: existing.id, text: joined });
        ctx.ids.push(existing.id);
        updated++;
        logAction({ actor: ctx.actor, action: 'draft_revised', target: existing.id, status: 'success', detail: `${kind}/${format} parts=${parts.length} rev=${(existing.revision_count || 0) + 1}` });
      } else {
        const createdToday = db
          .prepare("SELECT COUNT(*) AS n FROM posts WHERE created_at >= ? AND created_at < ? AND kind IN ('original','thread')")
          .get(start, end).n;
        if (createdToday >= Number(lim.max_original_drafts_per_day || 2)) {
          fail('DRAFT_CAP', `Daily limit of ${lim.max_original_drafts_per_day} new original/thread drafts reached (${createdToday} created today IST)`);
        }
        const id = newPostId(db, 'P');
        const now = nowIso();
        db.prepare(
          `INSERT INTO posts (id, kind, status, pillar, format, title, tweets_json, text, source_refs, claim_notes, author, revision_count, created_at, updated_at, experiment)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?,?,?)`
        ).run(id, kind, 'draft', pillar, format, it.title ? String(it.title).slice(0, 140) : null, tweetsJson, joined, JSON.stringify(refs), it.claim_notes ? truncate(cleanText(it.claim_notes), 1500) : null, String(it.author || ctx.actor || 'x-writer').slice(0, 60), now, now, it.experiment ? String(it.experiment).slice(0, 60) : null);
        ctx.acceptedTexts.push({ id, text: joined });
        ctx.ids.push(id);
        ingested++;
        logAction({ actor: ctx.actor, action: 'draft_created', target: id, status: 'success', detail: `${kind}/${format} parts=${parts.length}` });
      }
    } catch (err) {
      ctx.errors.push({ type: 'drafts', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
    }
  }
  return { ingested, updated, skipped: 0 };
}

function ingestReplies(db, data, ctx) {
  const replies = Array.isArray(data.replies) ? data.replies : fail('BAD_INPUT', 'replies payload needs a replies array');
  const lim = limits();
  const { start, end } = dayBounds();
  let ingested = 0;
  for (const it of replies) {
    try {
      const targetId = String(it.target_tweet_id ?? '').trim();
      if (!/^\d{6,25}$/.test(targetId)) fail('INVALID_TARGET', 'target_tweet_id must be the numeric status id of the tweet being replied to');
      const author = handleOf(it.target_author);
      if (!author) fail('INVALID_TARGET_AUTHOR', 'target_author must be a valid X handle');
      const text = cleanText(it.text);
      if (!text) fail('MISSING_TEXT', 'text is required');
      const len = weightedLength(text);
      if (len > 280) fail('TOO_LONG', `reply is ${len} weighted characters (max 280)`);
      const refs = normalizeSourceRefs(it.source_refs);
      const pillar = checkPillar(it.pillar);
      const targetUrl = it.target_url ? String(it.target_url) : `https://x.com/${author}/status/${targetId}`;
      if (!/^https:\/\/x\.com\/[A-Za-z0-9_]+\/status\/\d+/.test(targetUrl)) fail('INVALID_TARGET_URL', 'target_url must be an x.com status URL');
      const label = it.target_tweet_id;
      ctx.warnings.push(...styleWarnings([text], `reply→@${author}`));

      const dupTarget = db.prepare("SELECT id, status FROM posts WHERE kind = 'reply' AND target_tweet_id = ? AND status != 'rejected'").get(targetId);
      if (dupTarget) fail('DUPLICATE_TARGET', `A reply draft for tweet ${targetId} already exists (${dupTarget.id}, ${dupTarget.status})`);
      const dup = findDuplicate(db, text, null);
      if (dup) fail('DUPLICATE', `Near-duplicate of existing post ${dup.id}: ${shorten(dup.text, 90)}`);
      const inPayloadDup = ctx.acceptedTexts.find((t) => isNearDuplicate(text, t.text));
      if (inPayloadDup) fail('DUPLICATE', `Near-duplicate of another draft in this same payload (${inPayloadDup.id})`);

      const createdToday = db.prepare("SELECT COUNT(*) AS n FROM posts WHERE kind = 'reply' AND created_at >= ? AND created_at < ?").get(start, end).n;
      if (createdToday >= Number(lim.max_reply_drafts_per_day || 10)) fail('REPLY_DRAFT_CAP', `Daily limit of ${lim.max_reply_drafts_per_day} reply drafts reached`);
      const authorToday = db
        .prepare("SELECT COUNT(*) AS n FROM posts WHERE kind = 'reply' AND target_author = ? AND created_at >= ? AND created_at < ?")
        .get(author, start, end).n;
      if (authorToday >= 1) fail('AUTHOR_DAILY_LIMIT', `A reply draft to @${author} already exists today (max one per author per day)`);

      const id = newPostId(db, 'R');
      const now = nowIso();
      db.prepare(
        `INSERT INTO posts (id, kind, status, pillar, format, title, tweets_json, text, target_tweet_id, target_author, target_url, source_refs, claim_notes, author, revision_count, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`
      ).run(id, 'reply', 'draft', pillar, null, null, JSON.stringify([text]), text, targetId, author, targetUrl, JSON.stringify(refs), it.claim_notes ? truncate(cleanText(it.claim_notes), 1500) : null, String(it.author || ctx.actor || 'x-engagement').slice(0, 60), now, now);
      db.prepare("UPDATE opportunities SET draft_id = ?, status = 'drafted' WHERE tweet_id = ?").run(id, targetId);
      ctx.acceptedTexts.push({ id, text });
      ctx.ids.push(id);
      ingested++;
      logAction({ actor: ctx.actor, action: 'reply_draft_created', target: id, status: 'success', detail: `→@${author} tweet=${targetId}`, tweetId: targetId, url: targetUrl });
    } catch (err) {
      ctx.errors.push({ type: 'replies', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
    }
  }
  return { ingested, updated: 0, skipped: 0 };
}

function ingestOpportunities(db, data, ctx) {
  const items = Array.isArray(data.items) ? data.items : fail('BAD_INPUT', 'opportunities payload needs an items array');
  let ingested = 0;
  let updated = 0;
  for (const it of items) {
    try {
      const tweetId = String(it.tweet_id ?? '').trim();
      if (!/^\d{6,25}$/.test(tweetId)) fail('INVALID_TWEET_ID', 'tweet_id must be numeric');
      const author = handleOf(it.author_handle);
      if (!author) fail('INVALID_AUTHOR', 'author_handle is required');
      const pillar = checkPillar(it.pillar);
      const url = it.tweet_url ? String(it.tweet_url) : `https://x.com/${author}/status/${tweetId}`;
      if (!isHttpUrl(url)) fail('INVALID_URL', 'tweet_url must be http(s)');
      const created = normalizeDateTimeField(it.tweet_created_at);
      const existing = db.prepare('SELECT id FROM opportunities WHERE tweet_id = ?').get(tweetId);
      db.prepare(
        `INSERT INTO opportunities (tweet_id, author_handle, author_name, tweet_url, tweet_text, tweet_created_at, conversation_context, why_relevant, pillar, discovered_at, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(tweet_id) DO UPDATE SET
           author_handle = excluded.author_handle, author_name = COALESCE(excluded.author_name, opportunities.author_name),
           tweet_url = excluded.tweet_url, tweet_text = COALESCE(NULLIF(excluded.tweet_text, ''), opportunities.tweet_text),
           tweet_created_at = COALESCE(excluded.tweet_created_at, opportunities.tweet_created_at),
           conversation_context = COALESCE(excluded.conversation_context, opportunities.conversation_context),
           why_relevant = COALESCE(excluded.why_relevant, opportunities.why_relevant),
           pillar = COALESCE(excluded.pillar, opportunities.pillar)`
      ).run(
        tweetId,
        author,
        it.author_name ? String(it.author_name).slice(0, 80) : null,
        url,
        it.tweet_text ? truncate(cleanText(it.tweet_text), 1200) : null,
        created,
        it.conversation_context ? truncate(cleanText(it.conversation_context), 800) : null,
        it.why_relevant ? truncate(cleanText(it.why_relevant), 500) : null,
        pillar,
        nowIso(),
        'new'
      );
      if (existing) updated++;
      else ingested++;
      ctx.ids.push(`opportunity:${tweetId}`);
    } catch (err) {
      ctx.errors.push({ type: 'opportunities', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
    }
  }
  return { ingested, updated, skipped: 0 };
}

function ingestPeople(db, data, ctx) {
  const items = Array.isArray(data.items) ? data.items : fail('BAD_INPUT', 'people payload needs an items array');
  let ingested = 0;
  let updated = 0;
  for (const it of items) {
    try {
      const handle = handleOf(it.handle);
      if (!handle) fail('INVALID_HANDLE', 'handle is required (letters, digits, underscore; max 15)');
      const followerCount = it.follower_count === undefined || it.follower_count === null || it.follower_count === '' ? null : Number(it.follower_count);
      if (followerCount !== null && !Number.isFinite(followerCount)) fail('INVALID_FOLLOWER_COUNT', 'follower_count must be a number');
      const existing = db.prepare('SELECT handle FROM people WHERE handle = ?').get(handle);
      db.prepare(
        `INSERT INTO people (handle, name, bio, focus, follower_count, relevance, relation, notes, url, first_seen, last_seen)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(handle) DO UPDATE SET
           name = COALESCE(excluded.name, people.name), bio = COALESCE(excluded.bio, people.bio), focus = COALESCE(excluded.focus, people.focus),
           follower_count = COALESCE(excluded.follower_count, people.follower_count), relevance = COALESCE(excluded.relevance, people.relevance),
           relation = COALESCE(excluded.relation, people.relation), notes = COALESCE(excluded.notes, people.notes), url = COALESCE(excluded.url, people.url),
           last_seen = excluded.last_seen`
      ).run(
        handle,
        it.name ? String(it.name).slice(0, 80) : null,
        it.bio ? truncate(cleanText(it.bio), 400) : null,
        it.focus ? truncate(cleanText(it.focus), 200) : null,
        followerCount === null ? null : Math.round(followerCount),
        it.relevance ? truncate(cleanText(it.relevance), 300) : null,
        it.relation ? String(it.relation).slice(0, 60) : null,
        it.notes ? truncate(cleanText(it.notes), 500) : null,
        it.url ? String(it.url).slice(0, 300) : `https://x.com/${handle}`,
        nowIso(),
        nowIso()
      );
      if (existing) updated++;
      else ingested++;
      ctx.ids.push(`person:@${handle}`);
    } catch (err) {
      ctx.errors.push({ type: 'people', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
    }
  }
  return { ingested, updated, skipped: 0 };
}

function ingestLearnings(db, data, ctx) {
  const items = Array.isArray(data.items) ? data.items : fail('BAD_INPUT', 'learnings payload needs an items array');
  let ingested = 0;
  let skipped = 0;
  for (const it of items) {
    try {
      const area = String(it.area || '').trim();
      if (!LEARNING_AREAS.includes(area)) fail('INVALID_AREA', `area must be one of ${LEARNING_AREAS.join(', ')}`);
      const text = cleanText(it.text);
      if (text.length < 8) fail('TOO_SHORT', 'learning text must be at least 8 characters');
      const existing = db.prepare('SELECT id FROM learnings WHERE lower(text) = lower(?)').get(text);
      if (existing) {
        skipped++;
        continue;
      }
      db.prepare('INSERT INTO learnings (area, text, evidence, created_at) VALUES (?,?,?,?)').run(area, truncate(text, 600), it.evidence ? truncate(cleanText(it.evidence), 500) : null, nowIso());
      ingested++;
      ctx.ids.push(`learning:${area}`);
    } catch (err) {
      ctx.errors.push({ type: 'learnings', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
    }
  }
  return { ingested, updated: 0, skipped };
}

function ingestPlan(db, data, ctx) {
  let ingested = 0;
  let updated = 0;
  let skipped = 0;
  const today = todayIst();
  const currentWeek = weekStartOf(today);

  if (data.strategy) {
    try {
      const s = data.strategy;
      const weekStart = s.week_start || currentWeek;
      if (!isDateOnly(weekStart)) fail('INVALID_WEEK', 'strategy.week_start must be YYYY-MM-DD');
      const existing = getMetaJson('strategy_json');
      const strategy = {
        week_start: weekStart,
        positioning: s.positioning ? cleanText(s.positioning) : existing?.positioning || null,
        posting_frequency: s.posting_frequency ? cleanText(s.posting_frequency) : existing?.posting_frequency || null,
        themes: Array.isArray(s.themes) ? s.themes.map((x) => cleanText(x)).filter(Boolean) : existing?.themes || [],
        notes: s.notes ? cleanText(s.notes) : existing?.notes || null,
        updated_at: nowIso(),
        author: ctx.actor,
      };
      setMeta('strategy_json', strategy);
      ingested++;
      ctx.ids.push(`strategy:${weekStart}`);
    } catch (err) {
      ctx.errors.push({ type: 'plan', item: 'strategy', error: err.message, code: err.code || 'ERROR' });
    }
  }

  if (data.calendar !== undefined) {
    if (!Array.isArray(data.calendar)) {
      ctx.errors.push({ type: 'plan', item: 'calendar', error: 'calendar must be an array', code: 'BAD_INPUT' });
    } else {
      for (const it of data.calendar) {
        try {
          const date = String(it.date || '');
          if (!isDateOnly(date)) fail('INVALID_DATE', 'date must be YYYY-MM-DD');
          const time = it.scheduled_time ? String(it.scheduled_time) : null;
          if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail('INVALID_TIME', 'scheduled_time must be HH:MM (24h IST)');
          const slot = String(it.slot || 'main').slice(0, 30);
          const pillar = checkPillar(it.pillar);
          const format = checkFormat(it.format, false);
          const topic = cleanText(it.topic);
          if (!topic) fail('MISSING_TOPIC', 'topic is required');
          const existing = db.prepare('SELECT id, status FROM calendar WHERE date = ? AND slot = ?').get(date, slot);
          if (existing && existing.status === 'published') {
            skipped++;
            continue;
          }
          db.prepare(
            `INSERT INTO calendar (date, scheduled_time, slot, pillar, format, topic, notes, status)
             VALUES (?,?,?,?,?,?,?,'planned')
             ON CONFLICT(date, slot) DO UPDATE SET scheduled_time = excluded.scheduled_time, pillar = excluded.pillar, format = excluded.format,
               topic = excluded.topic, notes = excluded.notes, status = CASE WHEN calendar.status = 'published' THEN calendar.status ELSE 'planned' END`
          ).run(date, time, slot, pillar, format, truncate(topic, 300), it.notes ? truncate(cleanText(it.notes), 500) : null);
          if (existing) updated++;
          else ingested++;
          ctx.ids.push(`calendar:${date}:${slot}`);
        } catch (err) {
          ctx.errors.push({ type: 'plan', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
        }
      }
    }
  }

  if (data.experiments !== undefined) {
    if (!Array.isArray(data.experiments)) {
      ctx.errors.push({ type: 'plan', item: 'experiments', error: 'experiments must be an array', code: 'BAD_INPUT' });
    } else {
      const strategy = getMetaJson('strategy_json');
      for (const it of data.experiments) {
        try {
          const name = cleanText(it.name);
          if (!name) fail('MISSING_NAME', 'experiment name is required');
          const weekStart = it.week_start || strategy?.week_start || currentWeek;
          if (!isDateOnly(weekStart)) fail('INVALID_WEEK', 'week_start must be YYYY-MM-DD');
          const status = it.status || 'planned';
          if (!EXPERIMENT_STATUSES.includes(status)) fail('INVALID_STATUS', `status must be one of ${EXPERIMENT_STATUSES.join(', ')}`);
          const variants = Array.isArray(it.variants) ? it.variants.map(String) : [];
          const id = it.id ? String(it.id).slice(0, 60) : `E-${weekStart}-${shortHash(name, 6)}`;
          const existing = db.prepare('SELECT id FROM experiments WHERE id = ?').get(id);
          db.prepare(
            `INSERT INTO experiments (id, week_start, name, hypothesis, variable, variants_json, metric, status, result, decision, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?)
             ON CONFLICT(id) DO UPDATE SET week_start = excluded.week_start, name = excluded.name, hypothesis = COALESCE(excluded.hypothesis, experiments.hypothesis),
               variable = COALESCE(excluded.variable, experiments.variable), variants_json = excluded.variants_json, metric = COALESCE(excluded.metric, experiments.metric),
               status = excluded.status, result = COALESCE(excluded.result, experiments.result), decision = COALESCE(excluded.decision, experiments.decision)`
          ).run(
            id,
            weekStart,
            truncate(name, 140),
            it.hypothesis ? cleanText(it.hypothesis) : null,
            it.variable ? truncate(cleanText(it.variable), 160) : null,
            JSON.stringify(variants),
            it.metric ? truncate(cleanText(it.metric), 160) : null,
            status,
            it.result ? truncate(cleanText(it.result), 600) : null,
            it.decision ? truncate(cleanText(it.decision), 400) : null,
            nowIso()
          );
          if (existing) updated++;
          else ingested++;
          ctx.ids.push(`experiment:${id}`);
        } catch (err) {
          ctx.errors.push({ type: 'plan', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
        }
      }
    }
  }
  return { ingested, updated, skipped };
}

function ingestEditorReview(db, data, ctx) {
  const reviews = Array.isArray(data.reviews) ? data.reviews : fail('BAD_INPUT', 'editor_review payload needs a reviews array');
  let updated = 0;
  for (const it of reviews) {
    try {
      const postId = String(it.post_id || '');
      const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
      if (!post) fail('POST_NOT_FOUND', `No post with id ${postId}`);
      if (!['draft', 'needs_revision', 'ready'].includes(post.status)) {
        fail('NOT_REVIEWABLE', `Post ${postId} is ${post.status}; the editor can only review draft/needs_revision/ready content`);
      }
      const verdict = it.verdict;
      if (!['pass', 'revise', 'reject'].includes(verdict)) fail('BAD_VERDICT', 'verdict must be pass, revise or reject');
      const notes = cleanText(it.notes || '');
      if ((verdict === 'revise' || verdict === 'reject') && !notes) fail('MISSING_NOTES', 'revise/reject needs notes for the writer');
      let tweets = null;
      if (it.tweets !== undefined) {
        tweets = validateParts(post.kind, { tweets: it.tweets });
        ctx.warnings.push(...styleWarnings(tweets, postId));
        const joined = tweets.join('\n\n');
        const dup = findDuplicate(db, joined, postId);
        if (dup) fail('DUPLICATE', `Edited text is a near-duplicate of existing post ${dup.id}`);
      }
      const now = nowIso();
      if (tweets) {
        const joined = tweets.join('\n\n');
        db.prepare('UPDATE posts SET tweets_json = ?, text = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(tweets), joined, now, postId);
      }
      const stored = db.prepare('SELECT tweets_json FROM posts WHERE id = ?').get(postId);
      const storedParts = JSON.parse(stored.tweets_json);
      const hash = contentHash(storedParts);
      const status = verdict === 'pass' ? 'ready' : verdict === 'revise' ? 'needs_revision' : 'rejected';
      db.prepare(
        `UPDATE posts SET status = ?, editor_verdict = ?, editor_notes = ?, reviewed_at = ?, editor_hash = ?, updated_at = ?,
           approved_hash = NULL, approved_at = NULL, approved_by = NULL, scheduled_for = NULL WHERE id = ?`
      ).run(status, verdict, notes || null, now, verdict === 'pass' ? hash : null, now, postId);
      ctx.ids.push(postId);
      updated++;
      logAction({
        actor: ctx.actor || 'x-editor',
        action: `editor_${verdict}`,
        target: postId,
        status: verdict === 'pass' ? 'success' : 'rejected',
        detail: `${notes ? shorten(notes, 160) : 'no notes'}${tweets ? ` · edited to ${tweets.length} part(s)` : ''}`,
      });
    } catch (err) {
      ctx.errors.push({ type: 'editor_review', item: titleOf(it), error: err.message, code: err.code || 'ERROR' });
    }
  }
  return { ingested: 0, updated, skipped: 0 };
}

const HANDLERS = {
  research: ingestResearch,
  drafts: ingestDrafts,
  replies: ingestReplies,
  opportunities: ingestOpportunities,
  people: ingestPeople,
  learnings: ingestLearnings,
  plan: ingestPlan,
  editor_review: ingestEditorReview,
};

/**
 * Process an already-parsed payload object. Validates every item independently and
 * returns a structured summary; never throws for per-item problems.
 */
export function ingestPayload(data, { actor = 'agent', source = null } = {}) {
  ensureDirs();
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new GrowthError('Ingest payload must be a JSON object with a "type" field.', 'BAD_INPUT');
  }
  const type = data.type;
  if (!HANDLERS[type]) {
    throw new GrowthError(`Unknown ingest type ${JSON.stringify(type)}. Use one of: ${TYPES.join(', ')}`, 'BAD_INPUT');
  }
  const db = getDb();
  const ctx = { actor, errors: [], warnings: [], ids: [], acceptedTexts: [] };
  let res;
  db.exec('BEGIN IMMEDIATE');
  try {
    res = HANDLERS[type](db, data, ctx);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    if (err instanceof ItemError || err instanceof GrowthError) throw new GrowthError(`Ingest rejected: ${err.message}`, err.code || 'INGEST_FAILED');
    throw err;
  }
  if (res.ingested || res.updated) {
    try {
      renderMemory(db);
    } catch {
      /* memory rendering is best-effort; DB remains canonical */
    }
  }
  logAction({
    actor,
    action: `ingest_${type}`,
    target: source || null,
    status: ctx.errors.length ? 'partial' : 'success',
    detail: `ingested=${res.ingested} updated=${res.updated} skipped=${res.skipped} errors=${ctx.errors.length} warnings=${ctx.warnings.length}`,
  });
  return { type, actor, source, ...res, errors: ctx.errors, warnings: ctx.warnings, ids: ctx.ids };
}

/** Read a payload file and ingest it. */
export function ingestFile(file, { actor = 'agent' } = {}) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new GrowthError(`Could not read ingest file ${file}: ${err.message}`, 'FILE_NOT_FOUND');
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new GrowthError(`Ingest file ${file} is not valid JSON: ${err.message}`, 'INVALID_JSON');
  }
  return ingestPayload(data, { actor, source: file });
}

export const INGEST_TYPES = TYPES;
export const _internals = { validateParts, findDuplicate, dayBounds };
