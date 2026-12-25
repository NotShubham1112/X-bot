/**
 * Normalize X engagement metrics collected from the browser DOM.
 *
 * Two real sources exist, both browser-scraped from the logged-in session:
 *  1. Timeline / profile articles expose likes, replies and reposts in button
 *     aria-labels.
 *  2. The per-post analytics dialog (x.com/<handle>/status/<id>/analytics)
 *     exposes Impressions, Engagements, Detail expands and Profile visits, plus
 *     likes / reposts / replies.
 *
 * Anything X does not render is kept as null and reported as unavailable:
 * link clicks and bookmarks were not present in the observed dialog. Values
 * are never estimated or fabricated.
 */

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function firstNum(...vals) {
  for (const v of vals) {
    const n = numOrNull(v);
    if (n !== null) return n;
  }
  return null;
}

/** Normalize a per-post analytics payload (the `metrics` object returned by the browser op). */
export function normalizeAnalyticsMetrics(a) {
  if (!a || typeof a !== 'object') return null;
  const impressions = firstNum(a.impressions);
  const likes = firstNum(a.likes);
  const replies = firstNum(a.replies);
  const reposts = firstNum(a.reposts);
  const detailExpands = firstNum(a.detailExpands, a.detail_expands);
  const profileVisits = firstNum(a.profileVisits, a.profile_visits);
  const linkClicks = firstNum(a.linkClicks, a.link_clicks);
  let engagements = firstNum(a.engagements);
  const known = [impressions, likes, replies, reposts, detailExpands, profileVisits, linkClicks];
  if (engagements === null && known.every((v) => v !== null)) {
    // Only compute when every component of X's engagement definition is present.
    engagements = likes + replies + reposts + detailExpands + profileVisits + linkClicks;
  }
  const engagementRate = impressions !== null && impressions > 0 && engagements !== null ? engagements / impressions : null;
  return {
    impressions,
    engagements,
    likes,
    replies,
    reposts,
    quotes: firstNum(a.quotes),
    bookmarks: firstNum(a.bookmarks),
    detailExpands,
    profileVisits,
    linkClicks,
    engagementRate,
  };
}

/** Normalize whatever metrics object a tweet/article carried (DOM-style keys). */
export function extractTweetMetrics(tweet) {
  if (!tweet) return null;
  const src = tweet.metrics && typeof tweet.metrics === 'object' ? tweet.metrics : tweet;
  return normalizeAnalyticsMetrics(src);
}

/**
 * Combine DOM-visible counts with optional per-post analytics.
 * Visible likes/replies/reposts are used when analytics is unavailable.
 */
export function combineMetrics({ visible = null, analytics = null } = {}) {
  const a = analytics ? normalizeAnalyticsMetrics(analytics) : null;
  const v = visible ? normalizeAnalyticsMetrics(visible) : null;
  const likes = a?.likes ?? v?.likes ?? null;
  const replies = a?.replies ?? v?.replies ?? null;
  const reposts = a?.reposts ?? v?.reposts ?? null;
  const visibleParts = [likes, replies, reposts];
  const visibleEngagements = visibleParts.every((x) => x !== null) ? likes + replies + reposts : null;
  const impressions = a?.impressions ?? null;
  const engagements = a?.engagements ?? null;
  const engagementRate = a?.engagementRate ?? (impressions !== null && impressions > 0 && engagements !== null ? engagements / impressions : null);
  return {
    impressions,
    engagements,
    likes,
    replies,
    reposts,
    quotes: a?.quotes ?? null,
    bookmarks: a?.bookmarks ?? null,
    detailExpands: a?.detailExpands ?? null,
    profileVisits: a?.profileVisits ?? null,
    linkClicks: a?.linkClicks ?? null,
    visibleEngagements,
    engagementRate,
    analyticsAvailable: Boolean(a && a.impressions !== null),
  };
}

export function metricsSummaryText(m) {
  if (!m) return 'unavailable';
  const parts = [];
  parts.push(m.impressions !== null && m.impressions !== undefined ? `${m.impressions} impressions` : 'impressions unavailable');
  if (m.engagements !== null && m.engagements !== undefined) parts.push(`${m.engagements} engagements`);
  if (m.engagementRate !== null && m.engagementRate !== undefined) parts.push(`${(m.engagementRate * 100).toFixed(1)}% ER`);
  const detail = [];
  if (m.likes !== null && m.likes !== undefined) detail.push(`${m.likes} likes`);
  if (m.replies !== null && m.replies !== undefined) detail.push(`${m.replies} replies`);
  if (m.reposts !== null && m.reposts !== undefined) detail.push(`${m.reposts} reposts`);
  if (m.bookmarks !== null && m.bookmarks !== undefined) detail.push(`${m.bookmarks} bookmarks`);
  return parts.join(', ') + (detail.length ? ` (${detail.join(', ')})` : '');
}

export function num(v) {
  return v === null || v === undefined ? 'unavailable' : Number(v).toLocaleString('en-IN');
}

export function pct(v, digits = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return 'unavailable';
  return `${(v * 100).toFixed(digits)}%`;
}

export function mean(values) {
  const nums = (values || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function median(values) {
  const nums = (values || []).filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

export function sumKnown(values) {
  const nums = (values || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  return nums.length ? nums.reduce((a, b) => a + b, 0) : null;
}

export function deltaText(before, after) {
  if (before === null || before === undefined || after === null || after === undefined) return 'unavailable';
  const d = after - before;
  return `${d >= 0 ? '+' : ''}${d}`;
}
