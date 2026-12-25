/**
 * Supervised publisher — browser-only.
 *
 * Safety gates (all enforced in code, every time):
 *  1. Emergency stop + recorded consent (assertOperational).
 *  2. Editor pass bound to the exact tweet texts (editor_hash === contentHash(tweets)).
 *  3. Human approval bound to the exact tweets (approved_hash === contentHash(tweets)),
 *     required for EVERY reply/thread/post whenever autopublish is OFF, and ALWAYS
 *     required for replies. Autopublish (explicitly enabled) only covers
 *     original posts/threads that passed the editor and were scheduled.
 *  4. Due time: scheduled_for must be set and <= now.
 *  5. Daily caps from config/control.json.
 *  6. Duplicate guards (already-published text, already-replied target).
 *  7. Pre-flight dry run in the composer (fill + verify text + enabled button, then clear).
 *  8. Exactly ONE real click. If the click happened but the result could not be verified,
 *     the post becomes `uncertain` and is NEVER retried automatically.
 *
 * Every attempt is written to the `actions` audit table.
 */

import { getDb, logAction } from './db.mjs';
import { browserAdapter } from './xbrowser.mjs';
import { assertOperational, loadControl } from './control.mjs';
import {
  GrowthError,
  contentHash,
  nowIso,
  toIstIso,
  todayIst,
  safeJsonParse,
  truncate,
  isNearDuplicate,
  normalizeText,
  isHttpUrl,
  parseDateFlexible,
  sleep,
} from './util.mjs';
import { renderMemory } from './memory.mjs';

const VERIFY_KINDS = new Set(['original', 'thread', 'reply']);
const STALE_PUBLISHING_MS = 10 * 60 * 1000;

/** Parse the `--at` scheduling value into a UTC ISO string (IST unless an offset is given). */
export function parseScheduleAt(input, now = new Date()) {
  const raw = String(input ?? '').trim();
  if (!raw) throw new GrowthError('A schedule time is required (--at "YYYY-MM-DD HH:MM" IST, HH:MM, or now).', 'BAD_TIME');
  if (raw.toLowerCase() === 'now') return now.toISOString();
  if (/^\d{1,2}:\d{2}$/.test(raw)) {
    const [h, m] = raw.split(':').map(Number);
    if (h > 23 || m > 59) throw new GrowthError(`Invalid time: ${raw}`, 'BAD_TIME');
    return new Date(`${todayIst(now)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+05:30`).toISOString();
  }
  const d = parseDateFlexible(raw);
  if (!d) throw new GrowthError(`Could not parse schedule time: ${raw}. Use "YYYY-MM-DD HH:MM" (IST), HH:MM, or now.`, 'BAD_TIME');
  return d.toISOString();
}

export function postParts(post) {
  const parts = safeJsonParse(post.tweets_json, null);
  if (!Array.isArray(parts) || !parts.length || parts.some((p) => typeof p !== 'string' || !p.trim())) {
    throw new GrowthError(`Post ${post.id} has invalid stored tweets_json.`, 'BAD_POST_STATE');
  }
  return parts;
}

export function editorGate(post, tweets = postParts(post)) {
  if (post.editor_verdict !== 'pass') {
    return { ok: false, code: 'EDITOR_NOT_PASSED', reason: `Editor has not passed this post (verdict: ${post.editor_verdict || 'none'}).` };
  }
  if (!post.editor_hash || post.editor_hash !== contentHash(tweets)) {
    return { ok: false, code: 'EDITOR_HASH_MISMATCH', reason: 'Text changed since the editor pass; the editor must review the exact current text again.' };
  }
  return { ok: true, code: null, reason: null };
}

export function approvalGate(post, tweets = postParts(post)) {
  if (!post.approved_by || !post.approved_at) {
    return { ok: false, code: 'APPROVAL_MISSING', reason: 'No human approval recorded for this post.' };
  }
  if (!post.approved_hash || post.approved_hash !== contentHash(tweets)) {
    return { ok: false, code: 'APPROVAL_HASH_MISMATCH', reason: 'Text changed since human approval; ask the human to approve the exact current text again.' };
  }
  return { ok: true, code: null, reason: null };
}

function requiresHumanApproval(kind, ctrl) {
  if (kind === 'reply') return true; // replies ALWAYS need human approval
  return !ctrl.autopublish; // originals/threads need approval unless autopublish is explicitly ON
}

function publicTweetUrl(handle, id) {
  return `https://x.com/${handle}/status/${id}`;
}

function dayBounds(now = new Date()) {
  const start = new Date(`${todayIst(now)}T00:00:00+05:30`).toISOString();
  const end = new Date(new Date(start).getTime() + 86400000).toISOString();
  return { start, end };
}

/** Count today's published attempts, including `uncertain` ones (a click may have landed). */
export function countPublishedToday(db, kinds, now = new Date()) {
  const { start, end } = dayBounds(now);
  const marks = kinds.map(() => '?').join(',');
  const pub = db
    .prepare(`SELECT COUNT(*) AS n FROM posts WHERE kind IN (${marks}) AND status = 'published' AND published_at >= ? AND published_at < ?`)
    .get(...kinds, start, end).n;
  const unc = db
    .prepare(`SELECT COUNT(*) AS n FROM posts WHERE kind IN (${marks}) AND status = 'uncertain' AND updated_at >= ? AND updated_at < ?`)
    .get(...kinds, start, end).n;
  return pub + unc;
}

function capacityGate(db, post, ctrl, now) {
  const lim = ctrl.limits || {};
  if (post.kind === 'reply') {
    const n = countPublishedToday(db, ['reply'], now);
    if (n >= Number(lim.max_replies_published_per_day ?? 10)) {
      return { ok: false, code: 'DAILY_REPLY_CAP', reason: `Daily reply publishing cap reached (${n}/${lim.max_replies_published_per_day}).` };
    }
    return { ok: true };
  }
  const originals = countPublishedToday(db, ['original', 'thread'], now);
  if (originals >= Number(lim.max_original_per_day ?? 1)) {
    return { ok: false, code: 'DAILY_ORIGINAL_CAP', reason: `Daily original/thread cap reached (${originals}/${lim.max_original_per_day}).` };
  }
  if (post.kind === 'thread') {
    const threads = countPublishedToday(db, ['thread'], now);
    if (threads >= Number(lim.max_threads_per_day ?? 1)) {
      return { ok: false, code: 'DAILY_THREAD_CAP', reason: `Daily thread cap reached (${threads}/${lim.max_threads_per_day}).` };
    }
  }
  return { ok: true };
}

/** All publish gates for a post at a given moment. Returns {ok, blockers:[{code,reason}]}. */
export function publishGate(post, ctrl, { now = new Date(), db = getDb() } = {}) {
  const blockers = [];
  if (!VERIFY_KINDS.has(post.kind)) blockers.push({ code: 'BAD_KIND', reason: `Unsupported kind: ${post.kind}` });
  if (!['approved', 'scheduled'].includes(post.status)) {
    blockers.push({ code: 'BAD_STATUS', reason: `Post status is "${post.status}"; it must be "approved" or "scheduled" (approve + schedule first).` });
  }
  let tweets;
  try {
    tweets = postParts(post);
  } catch (err) {
    blockers.push({ code: err.code || 'BAD_POST_STATE', reason: err.message });
    tweets = null;
  }
  if (tweets) {
    const ed = editorGate(post, tweets);
    if (!ed.ok) blockers.push({ code: ed.code, reason: ed.reason });
    if (requiresHumanApproval(post.kind, ctrl)) {
      const ap = approvalGate(post, tweets);
      if (!ap.ok) {
        blockers.push({
          code: ap.code,
          reason:
            post.kind === 'reply'
              ? `${ap.reason} Replies always require human approval (autopublish never covers replies).`
              : `${ap.reason} Autopublish is OFF, so every original post/thread needs human approval.`,
        });
      }
    }
    if (!post.scheduled_for) blockers.push({ code: 'NOT_SCHEDULED', reason: 'No scheduled_for time is set; schedule the post first.' });
    else if (new Date(post.scheduled_for).getTime() > now.getTime()) {
      blockers.push({ code: 'NOT_DUE', reason: `Scheduled for ${toIstIso(new Date(post.scheduled_for))} IST; not due yet.` });
    }
  }
  if (post.kind === 'reply') {
    if (!post.target_tweet_id || !post.target_author) {
      blockers.push({ code: 'BAD_REPLY_TARGET', reason: 'Reply is missing target_tweet_id / target_author.' });
    } else if (db && post.id) {
      const already = db
        .prepare("SELECT id FROM posts WHERE kind = 'reply' AND target_tweet_id = ? AND status = 'published' AND id != ?")
        .get(post.target_tweet_id, post.id);
      if (already) blockers.push({ code: 'ALREADY_REPLIED', reason: `Target tweet ${post.target_tweet_id} was already replied to by ${already.id}.` });
    }
  }
  if (db && ['original', 'thread'].includes(post.kind) && post.id && tweets) {
    const others = db.prepare("SELECT id, text FROM posts WHERE status = 'published' AND kind != 'reply' AND id != ?").all(post.id);
    const joined = tweets.join('\n\n');
    const dup = others.find((o) => isNearDuplicate(joined, o.text || ''));
    if (dup) blockers.push({ code: 'DUPLICATE_PUBLISHED', reason: `Near-duplicate of already published post ${dup.id}.` });
  }
  if (db) {
    const cap = capacityGate(db, post, ctrl, now);
    if (!cap.ok) blockers.push({ code: cap.code, reason: cap.reason });
  }
  return { ok: blockers.length === 0, blockers, tweets };
}

function requirePost(db, postId) {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(String(postId || ''));
  if (!post) throw new GrowthError(`No post with id ${JSON.stringify(postId)}. List posts with "node scripts/x.mjs drafts".`, 'POST_NOT_FOUND');
  return post;
}

/** Record explicit human approval bound to the current exact text. Requires status `ready`. */
export function approvePost(postId, { by, now = new Date() } = {}) {
  assertOperational();
  const db = getDb();
  const name = String(by ?? '').trim();
  if (!name) throw new GrowthError('Approval needs the human approver name: --by "Your Name".', 'APPROVAL_BY_REQUIRED');
  const post = requirePost(db, postId);
  if (post.status !== 'ready') {
    throw new GrowthError(`Post ${post.id} is "${post.status}"; only a post that passed the editor ("ready") can be approved. Run the editor pass first.`, 'NOT_READY');
  }
  const tweets = postParts(post);
  const ed = editorGate(post, tweets);
  if (!ed.ok) throw new GrowthError(ed.reason, ed.code);
  const hash = contentHash(tweets);
  const nowIsoStr = now.toISOString();
  db.prepare("UPDATE posts SET status = 'approved', approved_hash = ?, approved_at = ?, approved_by = ?, updated_at = ? WHERE id = ?").run(
    hash,
    nowIsoStr,
    name.slice(0, 80),
    nowIsoStr,
    post.id
  );
  logAction({ actor: 'operator', action: 'post_approved', target: post.id, status: 'success', detail: `approved by ${name} · hash ${hash.slice(0, 12)} · ${post.kind}/${tweets.length} part(s)` });
  try {
    renderMemory(db);
  } catch {
    /* memory render is best-effort */
  }
  return { postId: post.id, status: 'approved', approved_by: name.slice(0, 80), approved_at: nowIsoStr, approved_hash: hash };
}

/** Schedule an approved post (or an editor-passed ready post when autopublish is ON). */
export function schedulePost(postId, { at, now = new Date() } = {}) {
  assertOperational();
  const db = getDb();
  const ctrl = loadControl();
  const post = requirePost(db, postId);
  const tweets = postParts(post);
  const ed = editorGate(post, tweets);
  if (!ed.ok) throw new GrowthError(ed.reason, ed.code);
  if (requiresHumanApproval(post.kind, ctrl)) {
    const ap = approvalGate(post, tweets);
    if (!ap.ok) {
      throw new GrowthError(
        `${ap.reason} ${post.kind === 'reply' ? 'Replies always need human approval.' : 'Autopublish is OFF.'}`,
        ap.code
      );
    }
  }
  const allowed = ['approved', 'scheduled'];
  if (ctrl.autopublish && post.kind !== 'reply' && post.status === 'ready') allowed.push('ready');
  if (!allowed.includes(post.status)) {
    throw new GrowthError(
      `Post ${post.id} is "${post.status}". Approval and an editor pass are required before scheduling` +
        (ctrl.autopublish && post.kind !== 'reply' ? ' (or status "ready" with autopublish ON).' : ' (autopublish is OFF).'),
      'NOT_APPROVED'
    );
  }
  const iso = parseScheduleAt(at, now);
  db.prepare("UPDATE posts SET status = 'scheduled', scheduled_for = ?, updated_at = ? WHERE id = ?").run(iso, now.toISOString(), post.id);
  logAction({ actor: 'operator', action: 'post_scheduled', target: post.id, status: 'success', detail: `scheduled for ${toIstIso(new Date(iso))} IST` });
  try {
    renderMemory(db);
  } catch {
    /* best effort */
  }
  return { postId: post.id, status: 'scheduled', scheduled_for: iso, scheduled_ist: toIstIso(new Date(iso)) };
}

function publishPayload(post, tweets, dryRun) {
  const base = { dryRun: Boolean(dryRun), texts: tweets };
  if (post.kind === 'reply') {
    return {
      ...base,
      mode: 'reply',
      reply: {
        handle: post.target_author,
        tweetId: String(post.target_tweet_id),
        url: post.target_url || publicTweetUrl(post.target_author, post.target_tweet_id),
      },
    };
  }
  if (post.kind === 'thread') return { ...base, mode: 'thread', texts: tweets };
  return { ...base, mode: 'post', texts: tweets };
}

function matchesPart(tweetText, partText) {
  const a = normalizeText(tweetText);
  const b = normalizeText(partText);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 24 && b.length >= 24 && (a.includes(b) || b.includes(a))) return true;
  return isNearDuplicate(tweetText, partText, 0.86);
}

/**
 * Dry-run composition check: fills the real composer, verifies the exact text and an
 * enabled submit button, then clears without clicking. Safe on `ready` drafts too.
 */
export async function dryRunPost({ postId, browser = browserAdapter } = {}) {
  assertOperational();
  const db = getDb();
  const post = requirePost(db, postId);
  if (!['ready', 'approved', 'scheduled'].includes(post.status)) {
    throw new GrowthError(`Post ${post.id} is "${post.status}"; dry-run needs a post that passed the editor (ready/approved/scheduled).`, 'BAD_STATUS');
  }
  const tweets = postParts(post);
  const ed = editorGate(post, tweets);
  if (!ed.ok) throw new GrowthError(ed.reason, ed.code);
  const payload = publishPayload(post, tweets, true);
  let res;
  try {
    res = await browser.publish(payload);
  } catch (err) {
    logAction({ actor: 'publisher', action: 'publish_dry_run', target: post.id, status: 'failed', detail: `${err.code || 'ERROR'}: ${truncate(err.message, 160)}` });
    throw err;
  }
  if (res?.ok === false || res?.dryRun === false || res?.clicked === true) {
    logAction({ actor: 'publisher', action: 'publish_dry_run', target: post.id, status: 'failed', detail: 'unexpected dry-run response' });
    throw new GrowthError(`Dry-run returned an unexpected response for ${post.id}: ${truncate(JSON.stringify(res), 200)}`, 'DRYRUN_UNEXPECTED');
  }
  if (!res?.filled || !res?.textVerified) {
    logAction({ actor: 'publisher', action: 'publish_dry_run', target: post.id, status: 'failed', detail: 'composer did not confirm text' });
    throw new GrowthError(`Dry-run could not verify the composer text for ${post.id}.`, 'DRYRUN_NOT_VERIFIED');
  }
  logAction({ actor: 'publisher', action: 'publish_dry_run', target: post.id, status: 'success', detail: `mode=${res.mode || payload.mode} parts=${tweets.length} clicked=false` });
  return { ok: true, dryRun: true, postId: post.id, mode: res.mode || payload.mode, parts: tweets.length, textVerified: true, clicked: false, button: res.button || null };
}

async function fetchBaselineIds(browser, post, handle) {
  const db = getDb();
  const ids = new Set();
  try {
    const tab = post.kind === 'reply' ? 'replies' : 'posts';
    const res = await browser.profile({ handle, tab, maxScrolls: 1, staleLimit: 1, maxTweets: 25 });
    for (const t of res?.tweets || []) if (t?.id) ids.add(String(t.id));
  } catch {
    /* fall back to ids already known from the database */
  }
  const published = db.prepare("SELECT published_tweet_ids FROM posts WHERE status IN ('published','uncertain') AND published_tweet_ids IS NOT NULL").all();
  for (const row of published) {
    const arr = safeJsonParse(row.published_tweet_ids, []);
    if (Array.isArray(arr)) for (const id of arr) ids.add(String(id));
  }
  return ids;
}

function extractNewTweets(res, preIds, handle) {
  const out = [];
  for (const t of res?.tweets || []) {
    const id = String(t?.id || '');
    if (!id || preIds.has(id)) continue;
    if (t.handle && handle && String(t.handle).toLowerCase() !== handle.toLowerCase()) continue;
    out.push({ id, text: String(t.text || ''), url: t.url || publicTweetUrl(handle, id) });
  }
  return out;
}

/** After a click, look for the new tweet(s) on the account's own timeline. Never retries the click. */
export async function verifyPublished({ browser = browserAdapter, post, tweets, preIds, handle, attempts = 3, delayMs = 3000, log = () => {} }) {
  const tab = post.kind === 'reply' ? 'replies' : 'posts';
  let lastError = null;
  for (let attempt = 1; attempt <= Math.max(1, attempts); attempt++) {
    if (attempt > 1 || delayMs > 0) await sleep(attempt === 1 ? delayMs : delayMs);
    try {
      const res = await browser.profile({ handle, tab, maxScrolls: 1, staleLimit: 1, maxTweets: 30 });
      const fresh = extractNewTweets(res, preIds, handle);
      if (!fresh.length) continue;
      // Timeline order is newest-first; match parts chronologically (oldest fresh tweet first).
      const chronological = [...fresh].reverse();
      const used = new Set();
      const matched = [];
      for (const part of tweets) {
        const idx = chronological.findIndex((t, i) => !used.has(i) && matchesPart(t.text, part));
        if (idx >= 0) {
          used.add(idx);
          matched.push(chronological[idx]);
        }
      }
      if (post.kind === 'thread') {
        const rootMatched = matched.length > 0 && matchesPart(matched[0].text, tweets[0]);
        if (rootMatched && matched.length === tweets.length) return { verified: true, partial: false, tweets: matched, reason: null };
        if (rootMatched && attempt >= attempts) {
          return { verified: true, partial: true, tweets: matched, reason: `only ${matched.length}/${tweets.length} thread parts seen on the profile timeline` };
        }
        if (!rootMatched) {
          // A fresh tweet that does not match any part may be an unrelated repost; keep polling.
          lastError = 'new posts appeared but none matched the thread root';
        }
      } else if (matched.length >= 1) {
        return { verified: true, partial: false, tweets: [matched[0]], reason: null };
      } else {
        lastError = 'new posts appeared but none matched the approved text';
        log(`Verification attempt ${attempt}/${attempts}: ${lastError}`);
      }
    } catch (err) {
      lastError = err.message;
      log(`Verification attempt ${attempt}/${attempts} failed: ${err.message}`);
    }
  }
  return { verified: false, partial: false, tweets: [], reason: lastError || 'no new matching tweet appeared on the account timeline' };
}

function markUncertain(db, post, reason, now, tweets = null, res = null) {
  const at = now.toISOString();
  db.prepare("UPDATE posts SET status = 'uncertain', publish_error = ?, updated_at = ? WHERE id = ?").run(truncate(reason, 500), at, post.id);
  logAction({
    actor: 'publisher',
    action: 'publish_uncertain',
    target: post.id,
    status: 'failed',
    detail: `${truncate(reason, 200)} · NOT retried automatically; verify on X and use "resolve"`,
  });
  logAction({ actor: 'publisher', action: 'publish_click_attempted', target: post.id, status: 'uncertain', detail: `kind=${post.kind}${res?.button ? ` button=${res.button.text || res.button.label || '?'}` : ''}` });
  try {
    renderMemory(db);
  } catch {
    /* best effort */
  }
  return {
    ok: false,
    postId: post.id,
    uncertain: true,
    published: false,
    retried: false,
    tweetIds: [],
    url: null,
    error: reason,
    hint: 'The click may have posted. Check the account on X, then run: node scripts/x.mjs resolve <id> --published --url <tweet url>  OR  resolve <id> --not-published',
  };
}

/**
 * Publish one post through the browser. Requires status approved/scheduled, due time,
 * gates and caps. Returns a structured result; `uncertain: true` means a click was
 * attempted but could not be verified (never retried automatically).
 */
export async function publishPost({
  postId,
  browser = browserAdapter,
  now = new Date(),
  log = console.log,
  settleMs = 3000,
  verifyAttempts = 3,
  preflight = true,
} = {}) {
  assertOperational();
  const db = getDb();
  const ctrl = loadControl();
  const post = requirePost(db, postId);
  if (post.status === 'published') throw new GrowthError(`Post ${post.id} is already published.`, 'ALREADY_PUBLISHED');
  if (post.status === 'uncertain') {
    throw new GrowthError(
      `Post ${post.id} is "uncertain": a click may already have posted it. Check X, then use "node scripts/x.mjs resolve ${post.id} --published|--not-published". It will not retry automatically.`,
      'UNCERTAIN_NEEDS_MANUAL_CHECK'
    );
  }
  if (post.status === 'publishing') {
    throw new GrowthError(`Post ${post.id} is already being published (or crashed mid-publish). Wait for the stale recovery or resolve it manually.`, 'ALREADY_PUBLISHING');
  }
  const gate = publishGate(post, ctrl, { now, db });
  if (!gate.ok) {
    const reason = gate.blockers.map((b) => `[${b.code}] ${b.reason}`).join(' ');
    logAction({ actor: 'publisher', action: 'publish_blocked', target: post.id, status: 'blocked', detail: truncate(reason, 400) });
    throw new GrowthError(`Publishing ${post.id} blocked: ${reason}`, gate.blockers[0].code, { blockers: gate.blockers });
  }
  const tweets = gate.tweets;
  const handle = String(ctrl.handle || '').toLowerCase();
  const previousStatus = post.status;
  const payload = publishPayload(post, tweets, false);

  // Capture existing timeline ids before doing anything visible.
  const preIds = await fetchBaselineIds(browser, post, handle);
  log(`Pre-flight dry run for ${post.id} (${post.kind}, ${tweets.length} part(s)) — composer fills and clears without clicking...`);
  if (preflight) {
    let dry;
    try {
      dry = await browser.publish({ ...payload, dryRun: true });
    } catch (err) {
      logAction({ actor: 'publisher', action: 'publish_preflight_failed', target: post.id, status: 'failed', detail: `${err.code || 'ERROR'}: ${truncate(err.message, 160)}` });
      throw new GrowthError(`Pre-flight composer check failed for ${post.id}; nothing was clicked. ${err.message}`, err.code || 'PUBLISH_PREFLIGHT_FAILED');
    }
    if (dry?.ok === false || dry?.clicked === true || !dry?.filled || !dry?.textVerified) {
      logAction({ actor: 'publisher', action: 'publish_preflight_failed', target: post.id, status: 'failed', detail: truncate(JSON.stringify(dry), 200) });
      throw new GrowthError(`Pre-flight composer check did not confirm the exact text/button for ${post.id}; nothing was clicked.`, 'PUBLISH_PREFLIGHT_FAILED');
    }
  }

  // Mark as publishing BEFORE the click. From here on a crash leaves "publishing" which
  // stale recovery turns into "uncertain" — never silently retried.
  db.prepare("UPDATE posts SET status = 'publishing', publish_error = NULL, updated_at = ? WHERE id = ?").run(now.toISOString(), post.id);
  logAction({ actor: 'publisher', action: 'publish_attempt', target: post.id, status: 'started', detail: `kind=${post.kind} parts=${tweets.length} scheduled_for=${post.scheduled_for || 'none'}` });

  let res;
  try {
    res = await browser.publish({ ...payload, dryRun: false });
  } catch (err) {
    const raw = err.result || {};
    const clickedOrAttempted = Boolean(raw.clickAttempted || raw.clicked);
    if (clickedOrAttempted) {
      return markUncertain(db, post, `Browser error after click attempt: ${err.message}`, now, tweets, raw);
    }
    db.prepare('UPDATE posts SET status = ?, publish_error = ?, updated_at = ? WHERE id = ?').run(
      previousStatus,
      truncate(`not clicked: ${err.message}`, 500),
      nowIso(),
      post.id
    );
    logAction({ actor: 'publisher', action: 'publish_failed', target: post.id, status: 'failed', detail: `no click: ${err.code || 'ERROR'} ${truncate(err.message, 160)}` });
    throw new GrowthError(`Publishing ${post.id} failed before any click; status restored to "${previousStatus}". ${err.message}`, err.code || 'PUBLISH_FAILED');
  }

  if (res?.ok === false) {
    if (res.clickAttempted || res.clicked) return markUncertain(db, post, `Browser reported failure after click attempt: ${res.error || 'unknown'}`, now, tweets, res);
    db.prepare('UPDATE posts SET status = ?, publish_error = ?, updated_at = ? WHERE id = ?').run(previousStatus, truncate(`not clicked: ${res.error || 'unknown'}`, 500), nowIso(), post.id);
    throw new GrowthError(`Publishing ${post.id} failed before any click; status restored to "${previousStatus}". ${res.error || ''}`, res.errorKind || 'PUBLISH_FAILED');
  }
  if (res?.clicked !== true) {
    if (res?.clickAttempted) return markUncertain(db, post, 'Click was attempted but the harness did not confirm it.', now, tweets, res);
    db.prepare('UPDATE posts SET status = ?, publish_error = ?, updated_at = ? WHERE id = ?').run(previousStatus, 'not clicked: no click confirmation', nowIso(), post.id);
    logAction({ actor: 'publisher', action: 'publish_failed', target: post.id, status: 'failed', detail: 'no click confirmation' });
    throw new GrowthError(`Publishing ${post.id} did not click (unexpected response); status restored to "${previousStatus}".`, 'PUBLISH_NOT_CLICKED');
  }

  logAction({ actor: 'publisher', action: 'publish_clicked', target: post.id, status: 'success', detail: `kind=${post.kind} parts=${tweets.length} clicked=true probablySent=${Boolean(res.probablySent)}` });
  log(`Clicked once for ${post.id}. Verifying the new tweet on the profile timeline...`);
  const verify = await verifyPublished({ browser, post, tweets, preIds, handle, attempts: verifyAttempts, delayMs: settleMs, log });
  if (!verify.verified) {
    return markUncertain(db, post, `Clicked once but could not verify the new tweet: ${verify.reason}`, now, tweets, res);
  }
  const ids = verify.tweets.map((t) => t.id);
  const url = verify.tweets[0].url || publicTweetUrl(handle, ids[0]);
  const at = now.toISOString();
  db.prepare(
    "UPDATE posts SET status = 'published', published_at = ?, published_tweet_ids = ?, published_url = ?, publish_error = NULL, updated_at = ? WHERE id = ?"
  ).run(at, JSON.stringify(ids), url, at, post.id);
  if (post.kind === 'reply') {
    db.prepare("UPDATE opportunities SET status = 'replied', replied_tweet_id = ? WHERE tweet_id = ?").run(ids[0], post.target_tweet_id);
    db.prepare("UPDATE opportunities SET draft_id = ? WHERE tweet_id = ? AND draft_id IS NULL").run(post.id, post.target_tweet_id);
  }
  db.prepare("UPDATE calendar SET status = 'published' WHERE post_id = ?").run(post.id);
  logAction({
    actor: 'publisher',
    action: 'post_published',
    target: post.id,
    status: 'success',
    detail: `kind=${post.kind} parts=${ids.length}/${tweets.length}${verify.partial ? ' (partial verification)' : ''} url=${url}`,
    tweetId: ids[0],
    url,
  });
  try {
    renderMemory(db);
  } catch {
    /* best effort */
  }
  return {
    ok: true,
    published: true,
    uncertain: false,
    postId: post.id,
    kind: post.kind,
    tweetIds: ids,
    url,
    partial: Boolean(verify.partial),
    verified: true,
    published_at: at,
  };
}

/** Stale `publishing` rows (crash/timeout) become `uncertain`; never automatically retried. */
export function recoverStalePublishing(now = new Date(), log = console.log) {
  const db = getDb();
  const cutoff = new Date(now.getTime() - STALE_PUBLISHING_MS).toISOString();
  const stale = db.prepare("SELECT * FROM posts WHERE status = 'publishing' AND updated_at < ?").all(cutoff);
  for (const p of stale) {
    db.prepare("UPDATE posts SET status = 'uncertain', publish_error = ?, updated_at = ? WHERE id = ? AND status = 'publishing'").run(
      'Recovered stale "publishing" state (crash or timeout); a click may have been attempted. Verify on X and resolve manually.',
      now.toISOString(),
      p.id
    );
    logAction({ actor: 'publisher', action: 'publish_uncertain_recovered', target: p.id, status: 'failed', detail: 'stale publishing row marked uncertain' });
    log(`Warning: ${p.id} was left in "publishing" and is now "uncertain". Verify on X and resolve it.`);
  }
  return stale.map((p) => p.id);
}

/** Find due, publishable posts (status approved/scheduled and scheduled_for <= now). */
export function duePosts(now = new Date(), db = getDb()) {
  return db
    .prepare("SELECT * FROM posts WHERE status IN ('approved','scheduled') AND scheduled_for IS NOT NULL AND scheduled_for <= ? ORDER BY scheduled_for ASC, id ASC")
    .all(now.toISOString());
}

/** Publish every due item. Items failing gates are blocked and logged, never forced. */
export async function publishDue({ browser = browserAdapter, now = new Date(), log = console.log, settleMs = 3000, verifyAttempts = 3, preflight = true } = {}) {
  assertOperational();
  const db = getDb();
  const ctrl = loadControl();
  const recovered = recoverStalePublishing(now, log);
  const due = duePosts(now, db);
  const results = [];
  let published = 0;
  let uncertain = 0;
  let blocked = 0;
  let failed = 0;
  for (const post of due) {
    const gate = publishGate(post, ctrl, { now, db });
    if (!gate.ok) {
      blocked++;
      const reason = gate.blockers.map((b) => `${b.code}: ${b.reason}`).join(' ');
      logAction({ actor: 'publisher', action: 'publish_blocked', target: post.id, status: 'blocked', detail: truncate(reason, 400) });
      results.push({ postId: post.id, ok: false, blocked: true, blockers: gate.blockers });
      continue;
    }
    try {
      const r = await publishPost({ postId: post.id, browser, now, log, settleMs, verifyAttempts, preflight });
      results.push(r);
      if (r.published) published++;
      else if (r.uncertain) uncertain++;
    } catch (err) {
      failed++;
      results.push({ postId: post.id, ok: false, error: err.message, code: err.code || 'ERROR' });
      if (err.code === 'DAILY_ORIGINAL_CAP' || err.code === 'DAILY_THREAD_CAP' || err.code === 'DAILY_REPLY_CAP') break;
    }
  }
  logAction({
    actor: 'publisher',
    action: 'publish_due_run',
    target: null,
    status: failed || uncertain ? 'partial' : 'success',
    detail: `due=${due.length} published=${published} uncertain=${uncertain} blocked=${blocked} failed=${failed} recovered=${recovered.length}`,
  });
  return { ok: failed === 0 && uncertain === 0, due: due.length, published, uncertain, blocked, failed, recovered, results };
}

/** Manually resolve an `uncertain` (or stale `publishing`) post after checking the account on X. */
export function resolveUncertainPost(postId, { outcome, url = null, tweetIds = null, now = new Date() } = {}) {
  assertOperational();
  const db = getDb();
  const ctrl = loadControl();
  const post = requirePost(db, postId);
  if (!['uncertain', 'publishing'].includes(post.status)) {
    throw new GrowthError(`Post ${post.id} is "${post.status}"; only uncertain/publishing posts can be resolved manually.`, 'BAD_STATUS');
  }
  const at = now.toISOString();
  if (outcome === 'published') {
    let ids = Array.isArray(tweetIds) && tweetIds.length ? tweetIds.map(String) : null;
    let finalUrl = url ? String(url).trim() : null;
    if (!finalUrl && ids) finalUrl = publicTweetUrl(ctrl.handle, ids[0]);
    if (!finalUrl || !/^https?:\/\/(www\.)?(x|twitter)\.com\/[A-Za-z0-9_]+\/status\/\d+/.test(finalUrl)) {
      throw new GrowthError('Provide the published tweet URL (--url https://x.com/<handle>/status/<id>) or --ids <id[,id]>.', 'BAD_URL');
    }
    if (!ids) {
      const m = finalUrl.match(/\/status\/(\d+)/);
      if (m) ids = [m[1]];
    }
    db.prepare("UPDATE posts SET status = 'published', published_at = COALESCE(published_at, ?), published_tweet_ids = ?, published_url = ?, publish_error = NULL, updated_at = ? WHERE id = ?").run(
      at,
      JSON.stringify(ids || []),
      finalUrl,
      at,
      post.id
    );
    logAction({ actor: 'operator', action: 'uncertain_resolved_published', target: post.id, status: 'success', detail: `url=${finalUrl}`, tweetId: ids?.[0] || null, url: finalUrl });
    try {
      renderMemory(db);
    } catch {
      /* best effort */
    }
    return { postId: post.id, status: 'published', url: finalUrl, tweetIds: ids || [] };
  }
  if (outcome === 'not-published') {
    const tweets = postParts(post);
    const ok = editorGate(post, tweets).ok && approvalGate(post, tweets).ok;
    const next = ok ? 'approved' : 'draft';
    db.prepare("UPDATE posts SET status = ?, publish_error = ?, updated_at = ? WHERE id = ?").run(next, 'Marked as not published by operator after manual check.', at, post.id);
    logAction({ actor: 'operator', action: 'uncertain_resolved_not_published', target: post.id, status: 'success', detail: `status=${next}` });
    try {
      renderMemory(db);
    } catch {
      /* best effort */
    }
    return { postId: post.id, status: next };
  }
  throw new GrowthError('Specify --published or --not-published.', 'BAD_INPUT');
}

export const _internals = { requiresHumanApproval, matchesPart, publishPayload, publicTweetUrl, dayBounds };
