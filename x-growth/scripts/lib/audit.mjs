/**
 * Account audit — browser-only.
 *
 * Reads the logged-in account through browser-use/browser-harness:
 *  - profile header (identity, bio, links, follower / following counts)
 *  - profile timeline (original posts) + with_replies timeline
 *  - per-post analytics dialog for a bounded sample of recent original posts
 *  - (optional) mentions timeline
 *
 * No X API, OAuth, cookies or credentials are used. Metrics that X does not
 * show are stored as null and reported as unavailable.
 */

import fs from 'node:fs';
import path from 'node:path';
import { P } from './paths.mjs';
import { getDb, setMeta, logAction } from './db.mjs';
import { browserAdapter } from './xbrowser.mjs';
import { assertOperational } from './control.mjs';
import { combineMetrics, mean, median, pct, num, sumKnown } from './metrics.mjs';
import { renderMemory } from './memory.mjs';
import {
  nowIso,
  toIstIso,
  istDate,
  mdCell,
  GrowthError,
  weightedLength,
  inferTweetDate,
} from './util.mjs';

export { inferTweetDate };

export function styleMetrics(originals) {
  const n = originals.length;
  if (!n) return null;
  const lens = originals.map((t) => [...(t.text || '')].length);
  const share = (fn) => Math.round((originals.filter(fn).length / n) * 100);
  const stop = new Set([
    'the', 'a', 'an', 'to', 'of', 'and', 'in', 'is', 'it', 'for', 'on', 'that', 'this', 'with', 'i', 'we', 'you', 'my', 'our',
    'if', 'at', 'as', 'be', 'are', 'was', 'were', 'when', 'what', 'how', 'why', 'so', 'but', 'or', 'by', 'from', 'not',
    'have', 'has', 'had', 'do', 'does', 'did', 'just', 'can', 'will', 'would', 'should', 'could', 'one', 'more', 'than',
    'about', 'into', 'out', 'up', 'no', 'yes', 'all', 'every', 'most', 'some', 'there', 'their', 'they', 'them', 'also',
    'after', 'before', 'over', 'under', 'because', 'isn', 'aren', 'don', 'doesn', 'won', 'it\u2019s', 'it\'s',
  ]);
  const counts = new Map();
  for (const t of originals) {
    const words = String(t.text || '').toLowerCase().match(/[a-z][a-z'-]{2,}/g) || [];
    for (const w of words) if (!stop.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
  }
  const top_openers = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w]) => w);
  return {
    count: n,
    avg_chars: Math.round(mean(lens) ?? 0),
    median_chars: Math.round(median(lens) ?? 0),
    max_chars: Math.max(...lens),
    link_pct: share((t) => /https?:\/\//.test(t.text || '')),
    newline_pct: share((t) => /\n/.test(t.text || '')),
    question_pct: share((t) => /\?/.test(t.text || '')),
    number_pct: share((t) => /\d/.test(t.text || '')),
    emoji_pct: share((t) => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t.text || '')),
    hashtag_pct: share((t) => /#\w+/.test(t.text || '')),
    first_person_pct: share((t) => /\b(i|i'm|i've|my|we|we're|our)\b/i.test(t.text || '')),
    top_openers,
  };
}

export function aggregate(tweets) {
  const ms = tweets.map((t) => t._m).filter(Boolean);
  const sum = (k) => sumKnown(ms.map((m) => m[k]));
  const withImpr = ms.filter((m) => m.impressions !== null && m.impressions !== undefined);
  const withER = withImpr.filter((m) => m.impressions > 0 && m.engagementRate !== null && m.engagementRate !== undefined);
  return {
    count: tweets.length,
    impressions: sum('impressions'),
    engagements: sum('engagements'),
    likes: sum('likes'),
    replies: sum('replies'),
    reposts: sum('reposts'),
    detail_expands: sum('detailExpands'),
    profile_visits: sum('profileVisits'),
    avg_impressions: mean(withImpr.map((m) => m.impressions)),
    median_impressions: median(withImpr.map((m) => m.impressions)),
    avg_engagement_rate: mean(withER.map((m) => m.engagementRate)),
    with_impressions: withImpr.length,
    visible_engagements: sum('visibleEngagements'),
  };
}

function fmtPct(v) {
  return v === null || v === undefined ? 'unavailable' : `${(v * 100).toFixed(2)}%`;
}

function fmtRound(v) {
  return v === null || v === undefined ? 'unavailable' : String(Math.round(v));
}

function publicTweetUrl(handle, id) {
  return `https://x.com/${handle}/status/${id}`;
}

function normalizeProfile(raw, handle, takenAt) {
  const p = raw || {};
  return {
    handle,
    name: p.name || null,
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
    source: 'browser_audit',
    verified_at: takenAt,
  };
}

export async function runAudit({
  days = 365,
  maxScrolls = 12,
  analyticsPosts = 10,
  browser = browserAdapter,
  log = console.log,
  now = new Date(),
} = {}) {
  assertOperational();
  const db = getDb();
  const takenAt = now.toISOString();

  log('Opening the logged-in X profile in a background browser tab...');
  const who = await browser.whoami();
  const handle = String(who?.handle || who?.profile?.handle || '').replace(/^@/, '').toLowerCase();
  if (!handle) throw new GrowthError('Could not determine the logged-in X handle from the browser.', 'AUDIT_FAILED');
  const profile = normalizeProfile({ ...(who.profile || {}), name: who.profile?.name || who.name }, handle, takenAt);
  log(`Auditing @${handle}: ${profile.followers ?? '?'} followers, ${profile.following ?? '?'} following...`);

  let mainRes;
  try {
    mainRes = await browser.profile({ handle, tab: 'posts', maxScrolls, staleLimit: 3, maxTweets: 400 });
  } catch (err) {
    throw new GrowthError(`Profile timeline scrape failed: ${err.message}`, err.code || 'AUDIT_FAILED', err.result || null);
  }
  let repliesRes = null;
  let repliesError = null;
  try {
    repliesRes = await browser.profile({ handle, tab: 'replies', maxScrolls: 3, staleLimit: 2, maxTweets: 120 });
  } catch (err) {
    repliesError = err.message;
    log(`Note: with_replies scrape failed (${err.message}); replies excluded from this audit.`);
  }

  const seen = new Set();
  const mapTweet = (t, source) => {
    const created = inferTweetDate(t.timeLabel, t.datetime, now);
    return {
      id: String(t.id),
      handle: t.handle || handle,
      url: t.url || publicTweetUrl(t.handle || handle, t.id),
      text: String(t.text || ''),
      time_label: t.timeLabel || null,
      datetime_attr: t.datetime || null,
      created_at: created,
      source,
      dom_metrics: {
        likes: t.metrics?.likes ?? null,
        replies: t.metrics?.replies ?? null,
        reposts: t.metrics?.reposts ?? null,
      },
    };
  };

  const mainTweets = [];
  for (const t of mainRes.tweets || []) {
    const id = String(t.id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if ((t.handle || handle).toLowerCase() !== handle) continue;
    mainTweets.push({ ...mapTweet(t, 'profile'), kind: 'original' });
  }
  const replyTweets = [];
  for (const t of repliesRes?.tweets || []) {
    const id = String(t.id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if ((t.handle || handle).toLowerCase() !== handle) continue;
    replyTweets.push({ ...mapTweet(t, 'with_replies'), kind: 'reply' });
  }

  // Window filter: keep the recent window; if the account is sparse/new, keep everything dated.
  const cutoff = now.getTime() - days * 86400000;
  const inWindow = (t) => t.created_at && new Date(t.created_at).getTime() >= cutoff;
  let originalsIn = mainTweets.filter(inWindow);
  let repliesIn = replyTweets.filter(inWindow);
  let windowNote = `last ${days} days`;
  if (originalsIn.length < 5) {
    originalsIn = mainTweets;
    repliesIn = replyTweets;
    windowNote = 'all scraped posts (fewer than 5 posts fell inside the requested window)';
  }
  originalsIn.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  repliesIn.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  // Per-post analytics for a bounded sample of recent originals.
  let analyticsOk = 0;
  let analyticsUnavailable = 0;
  const analyticsErrors = [];
  for (const t of originalsIn.slice(0, Math.max(0, analyticsPosts))) {
    try {
      const res = await browser.analytics({ handle, tweetId: t.id });
      if (res?.available && res.metrics) {
        t.analytics = res.metrics;
        t.analytics_status = 'available';
        analyticsOk++;
      } else {
        t.analytics = null;
        t.analytics_status = 'unavailable';
        t.analytics_reason = res?.reason || 'analytics dialog did not expose metrics';
        analyticsUnavailable++;
      }
    } catch (err) {
      t.analytics = null;
      t.analytics_status = 'error';
      t.analytics_reason = err.message;
      analyticsUnavailable++;
      analyticsErrors.push(`${t.id}: ${err.code || 'ERROR'}`);
    }
    t._m = combineMetrics({ visible: t.dom_metrics, analytics: t.analytics });
  }
  for (const t of originalsIn) {
    if (!t._m) t._m = combineMetrics({ visible: t.dom_metrics, analytics: null });
  }
  for (const t of repliesIn) t._m = combineMetrics({ visible: t.dom_metrics, analytics: null });

  const allTweets = [...originalsIn, ...repliesIn];
  const originals = originalsIn;
  const replies = repliesIn;

  // Store baseline tweets (replace previous baseline).
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DELETE FROM baseline_tweets');
    const insTweet = db.prepare(
      'INSERT OR REPLACE INTO baseline_tweets (id, created_at, text, kind, impressions, likes, replies, reposts, quotes, bookmarks, url, raw) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
    );
    for (const t of allTweets) {
      insTweet.run(
        t.id,
        t.created_at || null,
        t.text || '',
        t.kind,
        t._m.impressions,
        t._m.likes,
        t._m.replies,
        t._m.reposts,
        t._m.quotes,
        t._m.bookmarks,
        t.url,
        JSON.stringify({
          ...t,
          metrics: t._m,
          dom_metrics: t.dom_metrics,
          analytics: t.analytics || null,
          analytics_status: t.analytics_status || 'not_fetched',
        })
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const origAgg = aggregate(originals);
  const allAgg = aggregate(allTweets);
  const replyAgg = aggregate(replies);
  const style = styleMetrics(originals);
  const countHash = (fn) => originals.filter(fn).length;
  const styleExtra = {
    hashtag_posts: countHash((t) => /#\w+/.test(t.text || '')),
    question_posts: countHash((t) => /\?/.test(t.text || '')),
    link_posts: countHash((t) => /https?:\/\//.test(t.text || '')),
    multiline_posts: countHash((t) => /\n/.test(t.text || '')),
    short_posts_under_140: countHash((t) => weightedLength(t.text || '') <= 140),
  };

  // Snapshot
  db.prepare(
    'INSERT INTO snapshots (taken_at, followers, following, tweet_count, listed_count, like_count, impressions, engagements, likes, replies, reposts, quotes, bookmarks, source, raw) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  ).run(
    takenAt,
    profile.followers,
    profile.following,
    profile.posts_count,
    null,
    null,
    origAgg.impressions,
    origAgg.engagements,
    origAgg.likes,
    origAgg.replies,
    origAgg.reposts,
    null,
    null,
    'browser_audit',
    JSON.stringify({ profile, aggregates: { originals: origAgg, replies: replyAgg, all: allAgg } })
  );

  // Posting frequency recommendation (rule-based and explicit about its evidence).
  const medianImpr = origAgg.median_impressions;
  const er = origAgg.avg_engagement_rate;
  const thin = originals.length < 10 || medianImpr === null || medianImpr < 300;
  const frequency = thin
    ? '1 original post per day (single post; at most 1 thread per week) + up to 6–10 personalized reply drafts per day. Hold this cadence for 2 weeks, then review against this baseline.'
    : '1–2 original posts per day (mix of single posts and 1–2 threads per week) + up to 10 personalized reply drafts per day; keep whichever slots perform above the baseline median.';
  const basis = `Sample has ${originals.length} original post(s) in the ${windowNote}; ${origAgg.with_impressions} of them had per-post analytics available; median impressions = ${fmtRound(medianImpr)}; average engagement rate = ${fmtPct(er)}; followers = ${profile.followers ?? 'unavailable'}. ${thin ? 'The sample is small or performance is still low, so consistency and learning matter more than volume.' : 'Keep changes to one variable at a time.'}`;
  const recommendation = { frequency, basis, created_at: takenAt };

  const topByImpr = [...originals]
    .filter((t) => t._m.impressions !== null)
    .sort((a, b) => (b._m.impressions || 0) - (a._m.impressions || 0))
    .slice(0, 5);
  const topByER = [...originals]
    .filter((t) => t._m.impressions !== null && t._m.impressions >= 20 && t._m.engagementRate !== null)
    .sort((a, b) => b._m.engagementRate - a._m.engagementRate)
    .slice(0, 5);

  const dataGaps = [];
  dataGaps.push('Account-level analytics (daily impressions, profile visits, link clicks) redirects to X Premium signup for this account; aggregate account metrics are unavailable.');
  dataGaps.push('Per-post analytics exposes Impressions, Engagements, Detail expands, Profile visits, likes, reposts and replies only; link clicks, bookmarks and quotes were not shown.');
  dataGaps.push(`Per-post analytics was requested for ${Math.min(analyticsPosts, originals.length)} recent original(s): ${analyticsOk} available, ${analyticsUnavailable} unavailable. Other posts have visible likes/replies/reposts only.`);
  if (repliesError) dataGaps.push(`with_replies timeline scrape failed: ${repliesError}`);
  dataGaps.push('Retweets/reposts by the account are not scraped; the main timeline may include quote posts, which are counted as originals.');

  const baselineJson = {
    taken_at: takenAt,
    handle,
    followers: profile.followers,
    following: profile.following,
    tweet_count: profile.posts_count,
    sample_tweets: allTweets.length,
    originals: originals.length,
    replies: replies.length,
    window_days: days,
    window_note: windowNote,
    analytics_sample_size: analyticsOk,
    avg_impressions_original: origAgg.avg_impressions,
    median_impressions_original: origAgg.median_impressions,
    avg_engagement_rate_original: origAgg.avg_engagement_rate,
    visible_engagements_original: origAgg.visible_engagements,
    style: style ? { ...style, ...styleExtra } : null,
  };

  const auditJson = {
    baseline: baselineJson,
    sample: {
      all: allAgg,
      originals: origAgg,
      replies: replyAgg,
      by_kind: { original: originals.length, reply: replies.length },
    },
    analytics: { requested: Math.min(analyticsPosts, originals.length), available: analyticsOk, unavailable: analyticsUnavailable, errors: analyticsErrors },
    degraded_metrics: { link_clicks: true, bookmarks: true, quotes: true, account_level_analytics: true },
    window_days: days,
    window_note: windowNote,
    data_gaps: dataGaps,
  };

  setMeta('account_json', profile);
  setMeta('audit_completed_at', takenAt);
  setMeta('audit_json', auditJson);
  setMeta('style_metrics_json', style ? { ...style, ...styleExtra } : {});
  setMeta('posting_recommendation', recommendation);
  setMeta('baseline_json', baselineJson);
  logAction({
    actor: 'x-analytics',
    action: 'account_audit',
    target: `@${handle}`,
    status: 'success',
    detail: `tweets=${allTweets.length} originals=${originals.length} replies=${replies.length} analytics=${analyticsOk}/${Math.min(analyticsPosts, originals.length)} window=${days}d`,
  });

  // Raw audit file for agents.
  const auditPayload = {
    taken_at: takenAt,
    window_days: days,
    window_note: windowNote,
    data_gaps: dataGaps,
    profile,
    aggregates: {
      all: allAgg,
      originals: origAgg,
      replies: replyAgg,
      counts: { original: originals.length, reply: replies.length },
    },
    style_metrics: style ? { ...style, ...styleExtra } : null,
    posting_recommendation: recommendation,
    tweets: allTweets.map((t) => ({
      id: t.id,
      created_at: t.created_at,
      text: t.text,
      kind: t.kind,
      source: t.source,
      url: t.url,
      metrics: t._m,
      dom_metrics: t.dom_metrics,
      analytics: t.analytics || null,
      analytics_status: t.analytics_status || 'not_fetched',
    })),
  };
  fs.writeFileSync(P.audited, JSON.stringify(auditPayload, null, 2));

  // Markdown report.
  const date = istDate(now);
  const L = [];
  L.push(`# Account Audit — @${handle}`);
  L.push('');
  L.push(`- Generated: ${toIstIso(now)} (Asia/Kolkata)`);
  L.push(`- Window: ${windowNote}; sample: ${allTweets.length} posts (${originals.length} originals, ${replies.length} replies), newest first`);
  L.push('- Data source: browser-only scrape of the logged-in X session via browser-use/browser-harness (no X API, no OAuth)');
  L.push(`- Profile snapshot taken: ${takenAt}`);
  L.push('');
  L.push('## Profile');
  L.push(`- Name: ${profile.name || '—'}`);
  L.push(`- Handle: @${profile.handle}`);
  L.push(`- Bio: ${(profile.bio || '—').replace(/\n/g, ' / ')}`);
  if (profile.category) L.push(`- Category: ${profile.category}`);
  if (profile.location) L.push(`- Location: ${profile.location}`);
  if (profile.website) L.push(`- Website listed: ${profile.website}${profile.website_url ? ` (${profile.website_url})` : ''}`);
  if (profile.born) L.push(`- Born: ${profile.born}`);
  if (profile.joined) L.push(`- Joined: ${profile.joined}`);
  L.push(`- Followers: ${num(profile.followers)} · Following: ${num(profile.following)} · Posts shown in header: ${num(profile.posts_count)}`);
  L.push('');
  L.push('## Baseline (sample)');
  L.push('| Metric | Originals | Replies |');
  L.push('|---|---|---|');
  L.push(`| Posts in sample | ${origAgg.count} | ${replyAgg.count} |`);
  L.push(`| Impressions (sum, posts with analytics) | ${num(origAgg.impressions)} | ${num(replyAgg.impressions)} |`);
  L.push(`| Posts with per-post analytics | ${origAgg.with_impressions} | ${replyAgg.with_impressions} |`);
  L.push(`| Avg impressions / post (with analytics) | ${fmtRound(origAgg.avg_impressions)} | ${fmtRound(replyAgg.avg_impressions)} |`);
  L.push(`| Median impressions / post (with analytics) | ${fmtRound(origAgg.median_impressions)} | ${fmtRound(replyAgg.median_impressions)} |`);
  L.push(`| Engagements (sum, per-post analytics) | ${num(origAgg.engagements)} | ${num(replyAgg.engagements)} |`);
  L.push(`| Avg engagement rate (posts with analytics + impressions) | ${fmtPct(origAgg.avg_engagement_rate)} | ${fmtPct(replyAgg.avg_engagement_rate)} |`);
  L.push(`| Likes / replies / reposts (sum, visible) | ${num(origAgg.likes)} / ${num(origAgg.replies)} / ${num(origAgg.reposts)} | ${num(replyAgg.likes)} / ${num(replyAgg.replies)} / ${num(replyAgg.reposts)} |`);
  L.push('');
  L.push('## Top original posts by impressions (posts with per-post analytics)');
  if (!topByImpr.length) L.push('- No post-level impression data was available for the sampled posts.');
  for (const t of topByImpr) {
    L.push(`- ${t.created_at ? String(t.created_at).slice(0, 10) : '—'} — ${t._m.impressions} impressions, ${t._m.engagements ?? 'unavailable'} engagements (${fmtPct(t._m.engagementRate)}) — ${mdCell(t.text, 160)} — ${t.url}`);
  }
  L.push('');
  L.push('## Top posts by engagement rate (impressions ≥ 20)');
  if (!topByER.length) L.push('- Not enough data (needs per-post analytics with impressions ≥ 20).');
  for (const t of topByER) {
    L.push(`- ${t.created_at ? String(t.created_at).slice(0, 10) : '—'} — ${fmtPct(t._m.engagementRate)} (${t._m.engagements}/${t._m.impressions}) — ${mdCell(t.text, 160)} — ${t.url}`);
  }
  L.push('');
  L.push('## Writing style observations (auto-computed on originals)');
  if (style) {
    L.push(`- Average length ${style.avg_chars} chars (median ${style.median_chars}, max ${style.max_chars}); ${styleExtra.short_posts_under_140}/${style.count} originals are ≤ 140 weighted chars.`);
    L.push(`- Links ${style.link_pct}% · line breaks ${style.newline_pct}% · questions ${style.question_pct}% · numbers ${style.number_pct}% · first-person ${style.first_person_pct}% · hashtags ${style.hashtag_pct}% · emoji ${style.emoji_pct}%`);
    if (style.top_openers.length) L.push(`- Frequent meaningful words: ${style.top_openers.join(', ')}`);
    L.push('- These are counts from the scraped sample; treat them as observations, not rules. The editor and writer should record explicit voice rules from real posts.');
  } else {
    L.push('- No original posts in the sample; style study relies on the bio and future posts.');
  }
  L.push('');
  L.push('## Data gaps and caveats');
  for (const g of dataGaps) L.push(`- ${g}`);
  L.push(`- Every metric above is from the logged-in browser UI at ${takenAt}; numbers change as X recounts impressions. Small samples are directional only.`);
  L.push('');
  L.push('## Recommended posting frequency');
  L.push(`**${frequency}**`);
  L.push('');
  L.push(`Basis: ${basis}`);
  L.push('');
  L.push('## Recommended first experiments (2 weeks each)');
  L.push('1. **Format**: single technical post vs. 4-post engineering breakdown thread — compare average impressions and engagement rate vs. baseline (once enough posts have per-post analytics).');
  L.push('2. **Topic**: project-build update vs. research explainer within the same pillar — compare detail expands and profile visits (the only non-like engagement signals X exposes per post).');
  L.push('3. **Posting time**: morning vs. afternoon IST slot for the daily original — compare impressions per post after 7 days (publish phase is 13:00 IST; schedule posts for the slot being tested).');
  L.push('');
  L.push('## Next step');
  L.push('Run the content phase (x-strategist → x-writer → x-editor) or let the daily schedule do it. Drafts are produced for human approval; autopublish is OFF by default.');
  L.push('');
  const reportPath = path.join(P.reports, `audit-${date}.md`);
  fs.writeFileSync(reportPath, L.join('\n'));

  renderMemory(db);
  log(`Audit saved: ${reportPath}`);
  return {
    reportPath,
    handle,
    followers: profile.followers,
    following: profile.following,
    baseline: baselineJson,
    aggregates: auditPayload.aggregates,
    analytics: auditJson.analytics,
    style,
    recommendation,
    data_gaps: dataGaps,
    report: L.join('\n'),
  };
}

export const _internals = { styleMetrics, aggregate, inferTweetDate, normalizeProfile };
