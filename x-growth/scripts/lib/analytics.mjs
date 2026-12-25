/**
 * Metrics refresh — browser-only.
 *
 *  - account snapshot from the profile header (followers / following / posts)
 *  - per-post analytics for recently published items, via the logged-in
 *    "Post Analytics" dialog (impressions, engagements, detail expands, profile
 *    visits, likes, reposts, replies)
 *  - mentions timeline
 *
 * If a metric is not shown by X it stays null and is reported as unavailable.
 */

import { getDb, getMetaJson, setMeta, logAction } from './db.mjs';
import { browserAdapter } from './xbrowser.mjs';
import { assertOperational } from './control.mjs';
import { mean, median, sumKnown } from './metrics.mjs';
import { renderMemory } from './memory.mjs';
import { nowIso, safeJsonParse, GrowthError, inferTweetDate } from './util.mjs';

function buildPostMetrics(parts) {
  const available = parts.filter((p) => p.available && p.metrics);
  const sum = (k) => sumKnown(available.map((p) => p.metrics[k]));
  const impressions = available.length ? sum('impressions') : null;
  const engagements = available.length ? sum('engagements') : null;
  const allPartsAvailable = available.length === parts.length && parts.length > 0;
  return {
    source: 'browser_post_analytics',
    collected_at: nowIso(),
    analytics_available: available.length > 0,
    partial: available.length > 0 && !allPartsAvailable,
    parts_total: parts.length,
    parts_with_analytics: available.length,
    impressions,
    engagements,
    likes: available.length ? sum('likes') : null,
    replies: available.length ? sum('replies') : null,
    reposts: available.length ? sum('reposts') : null,
    detailExpands: available.length ? sum('detailExpands') : null,
    profileVisits: available.length ? sum('profileVisits') : null,
    linkClicks: available.length && available.every((p) => p.metrics.linkClicks !== null && p.metrics.linkClicks !== undefined) ? sum('linkClicks') : null,
    engagementRate: impressions && impressions > 0 && engagements !== null ? engagements / impressions : null,
    parts,
  };
}

/**
 * Refresh metrics for recently published posts, mentions and the profile snapshot.
 * Accepts an injected browser adapter (tests use a mock).
 */
export async function refreshMetrics({
  browser = browserAdapter,
  maxPosts = 10,
  includeMentions = true,
  log = console.log,
  now = new Date(),
} = {}) {
  assertOperational();
  const db = getDb();
  const takenAt = now.toISOString();

  let who;
  try {
    who = await browser.whoami();
  } catch (err) {
    throw new GrowthError(`Could not read the profile header for the snapshot: ${err.message}`, err.code || 'METRICS_FAILED', err.result || null);
  }
  const handle = String(who?.handle || who?.profile?.handle || '').replace(/^@/, '').toLowerCase();
  if (!handle) throw new GrowthError('Could not determine the account handle.', 'METRICS_FAILED');
  const p = who.profile || {};
  const profile = {
    handle,
    name: p.name || who.name || null,
    bio: p.bio || null,
    category: p.category || null,
    location: p.location || null,
    website: p.website || null,
    website_url: p.website_url || null,
    born: p.born || null,
    joined: p.joined || null,
    followers: p.followers ?? null,
    following: p.following ?? null,
    posts_count: p.posts_count ?? null,
    source: 'browser_metrics_refresh',
    verified_at: takenAt,
  };
  setMeta('account_json', profile);

  // Choose published posts: stale / never-refreshed first, newest first within that.
  const published = db.prepare("SELECT * FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 80").all();
  const candidates = published
    .map((row) => ({ row, stale: row.metrics_updated_at || '' }))
    .sort((a, b) => {
      if (a.stale !== b.stale) return a.stale < b.stale ? -1 : 1;
      return String(b.row.published_at || '').localeCompare(String(a.row.published_at || ''));
    })
    .slice(0, Math.max(0, maxPosts));

  let updated = 0;
  let analyticsAvailable = 0;
  let analyticsUnavailable = 0;
  const refreshed = [];
  for (const { row: post } of candidates) {
    let ids = safeJsonParse(post.published_tweet_ids, []);
    if (!Array.isArray(ids) || !ids.length) ids = [];
    if (!ids.length) {
      // Nothing to look up (e.g. imported record): record unavailable instead of guessing an id.
      const empty = buildPostMetrics([]);
      db.prepare('UPDATE posts SET metrics_json = ?, metrics_updated_at = ? WHERE id = ?').run(JSON.stringify(empty), takenAt, post.id);
      analyticsUnavailable++;
      continue;
    }
    const parts = [];
    for (const tweetId of ids) {
      try {
        const res = await browser.analytics({ handle, tweetId: String(tweetId) });
        if (res?.available && res.metrics) {
          parts.push({ tweet_id: String(tweetId), available: true, metrics: res.metrics, labels_present: res.labels_present || [] });
        } else {
          parts.push({ tweet_id: String(tweetId), available: false, reason: res?.reason || 'analytics dialog did not expose metrics' });
        }
      } catch (err) {
        parts.push({ tweet_id: String(tweetId), available: false, reason: err.message, error_code: err.code || null });
      }
    }
    const metrics = buildPostMetrics(parts);
    db.prepare('UPDATE posts SET metrics_json = ?, metrics_updated_at = ? WHERE id = ?').run(JSON.stringify(metrics), takenAt, post.id);
    updated++;
    if (metrics.analytics_available) analyticsAvailable++;
    else analyticsUnavailable++;
    refreshed.push({ post_id: post.id, kind: post.kind, impressions: metrics.impressions, engagements: metrics.engagements, analytics_available: metrics.analytics_available });
  }

  // Mentions timeline (best effort; failure must not lose the snapshot).
  let mentions = [];
  let mentionsNew = 0;
  let mentionsError = null;
  if (includeMentions) {
    const previous = getMetaJson('mentions_json', { items: [] });
    const prevIds = new Set((previous?.items || []).map((m) => String(m.id)));
    try {
      const m = await browser.mentions({ maxScrolls: 1, staleLimit: 2, maxTweets: 25 });
      mentions = (m.tweets || []).map((t) => ({
        id: String(t.id),
        handle: t.handle || null,
        author: t.handle || null,
        text: t.text || '',
        time_label: t.timeLabel || null,
        datetime: t.datetime || null,
        created_at: inferTweetDate(t.timeLabel, t.datetime, now),
        url: t.url || null,
        metrics: { likes: t.metrics?.likes ?? null, replies: t.metrics?.replies ?? null, reposts: t.metrics?.reposts ?? null },
      }));
      mentionsNew = mentions.filter((m) => !prevIds.has(m.id)).length;
      setMeta('mentions_json', { collected_at: takenAt, items: mentions });
    } catch (err) {
      mentionsError = `${err.code || 'ERROR'}: ${err.message}`;
      log(`Note: mentions timeline unavailable (${mentionsError}).`);
    }
  }

  // Snapshot of the profile at this moment + totals of the posts refreshed now.
  const snapImpr = sumKnown(refreshed.map((r) => r.impressions));
  const snapEng = sumKnown(refreshed.map((r) => r.engagements));
  const refreshedFull = refreshed.map((r) => {
    const row = db.prepare('SELECT metrics_json FROM posts WHERE id = ?').get(r.post_id);
    const m = row ? safeJsonParse(row.metrics_json, {}) : {};
    return { id: r.post_id, kind: r.kind, metrics_json: m };
  });
  db.prepare(
    'INSERT INTO snapshots (taken_at, followers, following, tweet_count, listed_count, like_count, impressions, engagements, likes, replies, reposts, quotes, bookmarks, profile_visits, link_clicks, source, raw) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).run(
    takenAt,
    profile.followers,
    profile.following,
    profile.posts_count,
    null,
    null,
    snapImpr,
    snapEng,
    sumKnown(refreshedFull.map((r) => r.metrics_json.likes)),
    sumKnown(refreshedFull.map((r) => r.metrics_json.replies)),
    sumKnown(refreshedFull.map((r) => r.metrics_json.reposts)),
    null,
    null,
    sumKnown(refreshedFull.map((r) => r.metrics_json.profileVisits)),
    null,
    'browser_refresh',
    JSON.stringify({ profile, refreshed })
  );

  setMeta('last_metrics_refresh_at', takenAt);
  logAction({
    actor: 'x-analytics',
    action: 'metrics_refresh',
    target: `@${handle}`,
    status: 'success',
    detail: `followers=${profile.followers ?? 'unavailable'} posts_refreshed=${updated} analytics_available=${analyticsAvailable} analytics_unavailable=${analyticsUnavailable} mentions=${mentions.length}`,
  });
  renderMemory(db);
  return {
    taken_at: takenAt,
    handle,
    followers: profile.followers,
    following: profile.following,
    posts_count: profile.posts_count,
    posts_refreshed: updated,
    analytics_available: analyticsAvailable,
    analytics_unavailable: analyticsUnavailable,
    refreshed,
    mentions_count: mentions.length,
    mentions_error: mentionsError,
    mentions_new: mentionsNew,
  };
}

/** Aggregate helpers shared with the weekly report. */
export function summarizePostMetrics(posts) {
  const rows = posts.map((p) => {
    const m = p.metrics_json ? safeJsonParse(p.metrics_json) : null;
    return { ...p, m };
  });
  const withM = rows.filter((r) => r.m && r.m.impressions !== null && r.m.impressions !== undefined);
  const withER = withM.filter((r) => r.m.impressions > 0 && r.m.engagementRate !== null && r.m.engagementRate !== undefined);
  return {
    count: posts.length,
    with_metrics: withM.length,
    avg_impressions: mean(withM.map((r) => r.m.impressions)),
    median_impressions: median(withM.map((r) => r.m.impressions)),
    avg_engagements: mean(withM.map((r) => r.m.engagements)),
    avg_engagement_rate: mean(withER.map((r) => r.m.engagementRate)),
    total_likes: sumKnown(rows.map((r) => r.m?.likes)),
    total_replies: sumKnown(rows.map((r) => r.m?.replies)),
    total_reposts: sumKnown(rows.map((r) => r.m?.reposts)),
    total_profile_visits: sumKnown(rows.map((r) => r.m?.profileVisits)),
    missing_metrics: posts.length - withM.length,
  };
}

export { getMetaJson };
