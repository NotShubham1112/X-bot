import test, { beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { freshRoot, removeRoot, mockBrowser } from './helpers.mjs';

const root = freshRoot('xgrowth-report-');
const control = await import('../scripts/lib/control.mjs');
const dbMod = await import('../scripts/lib/db.mjs');
const report = await import('../scripts/lib/report.mjs');
const audit = await import('../scripts/lib/audit.mjs');
const metrics = await import('../scripts/lib/metrics.mjs');
const { P } = await import('../scripts/lib/paths.mjs');

const db = dbMod.getDb();
const TABLES = ['posts', 'opportunities', 'people', 'calendar', 'experiments', 'learnings', 'research', 'snapshots', 'actions', 'runs', 'checkpoints', 'usage', 'meta', 'baseline_tweets'];
const quiet = () => {};

beforeEach(() => {
  for (const t of TABLES) db.exec(`DELETE FROM ${t}`);
  const c = control.defaultControl();
  c.handle = 'testhandle';
  control.saveControl(c);
  control.grantConsent({ by: 'Test Operator' });
});

after(() => {
  dbMod.closeDb();
  removeRoot(root);
});

test('weekly report renders honestly with no data and unavailable metrics', () => {
  const data = report.weeklyReportData('2026-12-21');
  assert.equal(data.week.start, '2026-12-21');
  assert.equal(data.week.end, '2026-12-27');
  assert.equal(data.week.timezone, 'Asia/Kolkata');
  assert.equal(data.published.originals_count, 0);
  assert.equal(data.published.replies_count, 0);
  assert.equal(data.followers.start, null);
  assert.equal(data.followers.end, null);
  assert.equal(data.followers.delta, null);
  const md = report.weeklyReportMarkdown(data);
  assert.match(md, /^# Weekly X Performance Report — 2026-12-21 to 2026-12-27/);
  assert.match(md, /No original posts were published this week/);
  assert.match(md, /No snapshots were taken during this week/);
  assert.match(md, /X Premium-gated/);
  assert.match(md, /link clicks are not exposed/);
  assert.match(md, /bookmarks are not exposed/);
  assert.match(md, /Baseline unavailable/);
  const w = report.writeWeeklyReport('2026-12-21', { log: quiet });
  assert.ok(fs.existsSync(w.path));
  assert.ok(fs.existsSync(w.jsonPath));
  assert.match(path.basename(w.path), /^weekly-2026-12-21\.md$/);
  assert.equal(JSON.parse(fs.readFileSync(w.jsonPath, 'utf8')).week.start, '2026-12-21');
  assert.throws(() => report.resolveWeek('not-a-week'), (e) => e.code === 'BAD_WEEK');
});

test('week resolver accepts date and ISO week forms', () => {
  assert.equal(report.resolveWeek('2026-12-25').week_start, '2026-12-21');
  const iso = report.resolveWeek('2026-W52');
  assert.equal(iso.week_start, '2026-12-21');
  assert.equal(iso.week_end, '2026-12-27');
});

test('weekly report computes follower deltas and published-post metrics for the week', () => {
  db.prepare("INSERT INTO snapshots (taken_at, followers, following, source) VALUES ('2026-12-19T08:00:00.000Z', 5, 67, 'browser_refresh')").run();
  db.prepare("INSERT INTO snapshots (taken_at, followers, following, source) VALUES ('2026-12-23T08:00:00.000Z', 7, 70, 'browser_refresh')").run();
  const m = { impressions: 120, engagements: 5, engagementRate: 5 / 120, likes: 3, replies: 1, reposts: 1, profileVisits: 1, linkClicks: null, bookmarks: null, quotes: null };
  const at = '2026-12-23T08:05:00.000Z';
  const text = 'Week metrics test post about deterministic browser automation and audit trails.';
  db.prepare(
    `INSERT INTO posts (id, kind, status, pillar, format, tweets_json, text, created_at, updated_at, published_at, published_tweet_ids, published_url, metrics_json, metrics_updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run('P-week1', 'original', 'published', 'ai-agents', 'technical-post', JSON.stringify([text]), text, at, at, at, JSON.stringify(['501']), 'https://x.com/testhandle/status/501', JSON.stringify(m), at);

  const data = report.weeklyReportData('2026-12-21');
  assert.equal(data.followers.start, 5);
  assert.equal(data.followers.end, 7);
  assert.equal(data.followers.delta, 2);
  assert.equal(data.followers.snapshots_in_week, 1);
  assert.equal(data.published.originals_count, 1);
  assert.equal(data.published.original_summary.with_metrics, 1);
  assert.equal(data.published.original_summary.avg_impressions, 120);
  assert.equal(data.published.original_summary.total_likes, 3);
  assert.equal(data.published.by_format[0].name, 'technical-post');
  assert.equal(data.published.by_pillar[0].name, 'ai-agents');
  const md = report.weeklyReportMarkdown(data);
  assert.match(md, /Originals\/threads published: \*\*1\*\*/);
  assert.match(md, /P-week1/);
  assert.match(md, /https:\/\/x\.com\/testhandle\/status\/501/);
  // no baseline yet
  assert.match(md, /Baseline unavailable/);
});

test('metrics normalization keeps unknown metrics null and never estimates them', () => {
  const n = metrics.normalizeAnalyticsMetrics({ impressions: 25, engagements: 3, likes: 0, reposts: 0, replies: 0, detailExpands: 3, profileVisits: 0, linkClicks: null, bookmarks: null, quotes: null });
  assert.equal(n.impressions, 25);
  assert.equal(n.engagementRate, 3 / 25);
  assert.equal(n.linkClicks, null);
  assert.equal(n.bookmarks, null);
  assert.equal(n.quotes, null);
  const combined = metrics.combineMetrics({ visible: { likes: 2, replies: 1, reposts: 0 }, analytics: null });
  assert.equal(combined.impressions, null);
  assert.equal(combined.visibleEngagements, 3);
  assert.equal(combined.analyticsAvailable, false);
  assert.equal(metrics.deltaText(null, 5), 'unavailable');
  assert.equal(metrics.deltaText(5, 7), '+2');
  assert.equal(metrics.deltaText(5, 3), '-2');
  assert.equal(metrics.sumKnown([null, undefined, 2, 3]), 5);
  assert.equal(metrics.sumKnown([null, undefined]), null);
  assert.equal(metrics.mean([2, 4, 6]), 4);
  assert.equal(metrics.median([1, 3, 5, 7]), 4);
});

test('audit with a mock browser stores baseline, per-post analytics and memory; weekly report uses baseline', async () => {
  const browser = mockBrowser({
    following: 67,
    analytics: () => ({
      ok: true,
      available: true,
      metrics: { impressions: 120, engagements: 5, likes: 3, replies: 1, reposts: 1, detailExpands: 2, profileVisits: 1, linkClicks: null, bookmarks: null, quotes: null },
    }),
  });
  browser.addTimelineTweet({ id: '101', text: 'Built a local MCP server with strict tool schemas and request logging.', timeLabel: 'Dec 24', url: 'https://x.com/testhandle/status/101', metrics: { likes: 3, replies: 1, reposts: 1 } });
  browser.addTimelineTweet({ id: '102', isReply: true, targetId: '9001', text: 'Chunking technical docs at heading boundaries helped recall on long specs.', timeLabel: 'Dec 23', url: 'https://x.com/testhandle/status/102', metrics: { likes: 1, replies: 0, reposts: 0 } });

  const now = new Date('2026-12-25T08:00:00.000Z');
  const res = await audit.runAudit({ browser, days: 365, maxScrolls: 1, analyticsPosts: 1, log: quiet, now });
  assert.equal(res.handle, 'testhandle');
  assert.equal(res.followers, 5);
  assert.equal(res.baseline.sample_tweets, 2);
  assert.equal(res.baseline.originals, 1);
  assert.equal(res.baseline.replies, 1);
  assert.equal(res.baseline.avg_impressions_original, 120);
  assert.equal(res.baseline.median_impressions_original, 120);
  assert.ok(Math.abs(res.baseline.avg_engagement_rate_original - 5 / 120) < 1e-9);
  assert.equal(res.analytics.requested, 1);
  assert.equal(res.analytics.available, 1);
  assert.equal(res.analytics.unavailable, 0);
  assert.equal(res.recommendation.frequency.includes('2 weeks'), true);
  assert.ok(res.data_gaps.some((g) => /Premium/.test(g)));
  assert.ok(res.data_gaps.some((g) => /link clicks, bookmarks and quotes/.test(g)));
  assert.ok(fs.existsSync(res.reportPath));
  assert.match(path.basename(res.reportPath), /^audit-2026-12-25\.md$/);
  assert.ok(fs.existsSync(P.audited));

  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM baseline_tweets').get().n, 2);
  const base = dbMod.getMetaJson('baseline_json');
  assert.equal(base.followers, 5);
  assert.equal(base.sample_tweets, 2);
  // link clicks & bookmarks remain null in stored baseline tweets
  const stored = JSON.parse(db.prepare("SELECT raw FROM baseline_tweets WHERE id = '101'").get().raw);
  assert.equal(stored.metrics.linkClicks, null);
  assert.equal(stored.metrics.bookmarks, null);
  assert.equal(stored.metrics.quotes, null);
  assert.equal(stored.analytics_status, 'available');
  assert.equal(dbMod.getMeta('audit_completed_at'), now.toISOString());

  // memory files rendered from the DB
  for (const f of ['ACCOUNT_CONTEXT.md', 'WRITING_STYLE.md', 'CONTENT_STRATEGY.md', 'CONTENT_HISTORY.md', 'RESEARCH_MEMORY.md', 'NETWORKING_MEMORY.md', 'PERFORMANCE_LEARNINGS.md']) {
    assert.ok(fs.existsSync(path.join(P.memory, f)), `missing memory/${f}`);
  }
  assert.match(fs.readFileSync(path.join(P.memory, 'ACCOUNT_CONTEXT.md'), 'utf8'), /testhandle/);

  // weekly report now compares against the baseline
  const data = report.weeklyReportData('2026-12-21');
  assert.ok(data.baseline);
  assert.equal(data.baseline.followers, 5);
  const md = report.weeklyReportMarkdown(data);
  assert.match(md, /Baseline \(audit\)/);
  assert.doesNotMatch(md, /Baseline unavailable/);
});
