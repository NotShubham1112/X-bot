/**
 * Weekly performance report built from SQLite state.
 *
 * Data comes from browser-collected snapshots and per-post analytics (see
 * analytics.mjs / audit.mjs). Missing metrics are reported as unavailable, never
 * as zero.
 */

import fs from 'node:fs';
import path from 'node:path';
import { P } from './paths.mjs';
import { getDb, getMetaJson, logAction } from './db.mjs';
import { summarizePostMetrics } from './analytics.mjs';
import { deltaText } from './metrics.mjs';
import {
  toIstIso,
  weekStartOf,
  addDays,
  todayIst,
  safeJsonParse,
  mdCell,
  truncate,
  GrowthError,
} from './util.mjs';

export function resolveWeek(weekArg) {
  let start;
  if (!weekArg) start = weekStartOf(todayIst());
  else if (/^\d{4}-\d{2}-\d{2}$/.test(weekArg)) start = weekStartOf(weekArg);
  else if (/^\d{4}-W\d{2}$/.test(weekArg)) {
    const [y, w] = weekArg.split('-W').map(Number);
    const jan4 = new Date(Date.UTC(y, 0, 4));
    const jan4Day = jan4.getUTCDay() || 7;
    const week1Monday = new Date(jan4.getTime() - (jan4Day - 1) * 86400000);
    const monday = new Date(week1Monday.getTime() + (w - 1) * 7 * 86400000);
    start = monday.toISOString().slice(0, 10);
  } else {
    throw new GrowthError(`Invalid --week value: ${weekArg}. Use YYYY-MM-DD (any day in the week) or YYYY-Www.`, 'BAD_WEEK');
  }
  const end = addDays(start, 6);
  const startIso = new Date(`${start}T00:00:00+05:30`).toISOString();
  const endExclusiveIso = new Date(`${addDays(start, 7)}T00:00:00+05:30`).toISOString();
  return { week_start: start, week_end: end, startIso, endExclusiveIso };
}

function groupBy(posts, key) {
  const map = new Map();
  for (const p of posts) {
    const k = p[key] || 'unspecified';
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(p);
  }
  return [...map.entries()].map(([name, items]) => ({ name, ...summarizePostMetrics(items) }));
}

export function weeklyReportData(weekArg = null) {
  const db = getDb();
  const week = resolveWeek(weekArg);
  const baseline = getMetaJson('baseline_json');
  const snaps = db.prepare('SELECT * FROM snapshots ORDER BY taken_at ASC, id ASC').all();
  const before = [...snaps].reverse().find((s) => s.taken_at < week.startIso) || null;
  const inWeek = snaps.filter((s) => s.taken_at >= week.startIso && s.taken_at < week.endExclusiveIso);
  const latestInWeek = inWeek.length ? inWeek[inWeek.length - 1] : null;

  const startFollowers = before?.followers ?? baseline?.followers ?? null;
  const endFollowers = latestInWeek?.followers ?? null;
  const startFollowing = before?.following ?? baseline?.following ?? null;
  const endFollowing = latestInWeek?.following ?? null;

  const allWeekPosts = db
    .prepare("SELECT * FROM posts WHERE status = 'published' AND published_at >= ? AND published_at < ? ORDER BY published_at ASC")
    .all(week.startIso, week.endExclusiveIso);
  const originals = allWeekPosts.filter((p) => p.kind !== 'reply');
  const replies = allWeekPosts.filter((p) => p.kind === 'reply');
  const origSummary = summarizePostMetrics(originals);

  const calendar = db.prepare('SELECT * FROM calendar WHERE date >= ? AND date <= ? ORDER BY date, scheduled_time').all(week.week_start, week.week_end);
  const experiments = db.prepare('SELECT * FROM experiments WHERE week_start = ? ORDER BY created_at').all(week.week_start);
  const runningExps = db.prepare("SELECT * FROM experiments WHERE status = 'running' ORDER BY created_at").all();
  const learningsWeek = db.prepare('SELECT * FROM learnings WHERE created_at >= ? AND created_at < ? ORDER BY id').all(week.startIso, week.endExclusiveIso);

  const parsed = (p) => (p.metrics_json ? safeJsonParse(p.metrics_json) : null);
  const anyLinkClicks = originals.some((p) => {
    const m = parsed(p);
    return m && m.linkClicks !== null && m.linkClicks !== undefined;
  });
  const anyBookmarks = originals.some((p) => {
    const m = parsed(p);
    return m && m.bookmarks !== null && m.bookmarks !== undefined;
  });

  const data_gaps = [];
  data_gaps.push('account-level analytics (posts overview) is X Premium-gated for this account; follower/following counts come from the profile header');
  if (!anyLinkClicks) data_gaps.push('link clicks are not exposed in the observed per-post analytics dialog');
  if (!anyBookmarks) data_gaps.push('bookmarks are not exposed in the observed per-post analytics dialog');
  if (origSummary.missing_metrics > 0) data_gaps.push(`${origSummary.missing_metrics} published original(s) this week have no per-post analytics yet; run "node scripts/x.mjs metrics refresh"`);

  return {
    week: { start: week.week_start, end: week.week_end, timezone: 'Asia/Kolkata' },
    generated_at: toIstIso(),
    data_source: 'browser-only: profile header + per-post analytics dialog + mentions timeline (browser-use/browser-harness); no X API',
    followers: {
      start: startFollowers,
      end: endFollowers,
      delta: startFollowers !== null && endFollowers !== null ? endFollowers - startFollowers : null,
      following_start: startFollowing,
      following_end: endFollowing,
      snapshots_in_week: inWeek.length,
    },
    baseline: baseline || null,
    published: {
      originals_count: originals.length,
      replies_count: replies.length,
      originals: originals.map((p) => ({
        id: p.id,
        kind: p.kind,
        pillar: p.pillar,
        format: p.format,
        title: p.title,
        published_at: p.published_at,
        url: p.published_url,
        experiment: p.experiment,
        metrics: parsed(p),
      })),
      replies: replies.map((p) => ({ id: p.id, target_author: p.target_author, published_at: p.published_at, url: p.published_url, metrics: parsed(p) })),
      original_summary: origSummary,
      by_format: groupBy(originals, 'format'),
      by_pillar: groupBy(originals, 'pillar'),
      by_kind: groupBy(originals, 'kind'),
    },
    calendar: { planned: calendar.length, published: calendar.filter((c) => c.status === 'published').length, entries: calendar },
    experiments: experiments.length ? experiments : runningExps,
    learnings: learningsWeek,
    data_gaps,
  };
}

function fmtNum(v, digits = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return 'unavailable';
  return digits ? Number(v).toFixed(digits) : String(Math.round(v));
}

function fmtPct(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return 'unavailable';
  return `${(v * 100).toFixed(2)}%`;
}

export function weeklyReportMarkdown(data) {
  const L = [];
  L.push(`# Weekly X Performance Report — ${data.week.start} to ${data.week.end}`);
  L.push('');
  L.push(`Generated: ${data.generated_at} (Asia/Kolkata)`);
  L.push(`Data source: ${data.data_source}`);
  L.push('');
  L.push('## 1. Account growth');
  L.push('| KPI | Start of week | End of week | Change |');
  L.push('|---|---|---|---|');
  L.push(`| Followers | ${data.followers.start ?? 'unavailable'} | ${data.followers.end ?? 'unavailable'} | ${deltaText(data.followers.start, data.followers.end)} |`);
  L.push(`| Following | ${data.followers.following_start ?? 'unavailable'} | ${data.followers.following_end ?? 'unavailable'} | ${deltaText(data.followers.following_start, data.followers.following_end)} |`);
  L.push('| Profile visits (account level) | unavailable | unavailable | unavailable |');
  L.push('| Link clicks (account level) | unavailable | unavailable | unavailable |');
  L.push('');
  if (data.followers.snapshots_in_week === 0) {
    L.push('> No snapshots were taken during this week; growth deltas are unavailable. Run `node scripts/x.mjs metrics refresh`.');
    L.push('');
  }
  L.push('## 2. Published original content');
  const s = data.published.original_summary;
  L.push(`- Originals/threads published: **${data.published.originals_count}** · replies published (human-approved): **${data.published.replies_count}**`);
  L.push(`- Originals with per-post analytics: **${s.with_metrics}** of ${s.count}`);
  L.push(`- Avg impressions per original (with analytics): ${fmtNum(s.avg_impressions)} · median: ${fmtNum(s.median_impressions)} · avg engagements: ${fmtNum(s.avg_engagements)} · avg engagement rate: ${fmtPct(s.avg_engagement_rate)}`);
  L.push(`- Profile visits per original (with analytics): ${fmtNum(s.total_profile_visits, 0)} total · replies received: ${fmtNum(s.total_replies, 0)} total`);
  L.push('');
  if (data.published.originals.length) {
    L.push('| ID | Date (IST) | Kind | Pillar | Format | Impressions | Engagements | ER | Profile visits | Replies | URL | Text |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const p of data.published.originals) {
      const m = p.metrics || {};
      L.push(
        `| ${p.id} | ${toIstIso(new Date(p.published_at)).slice(0, 16)} | ${p.kind} | ${p.pillar || '—'} | ${p.format || '—'} | ${m.impressions ?? '—'} | ${m.engagements ?? '—'} | ${fmtPct(m.engagementRate)} | ${m.profileVisits ?? '—'} | ${m.replies ?? '—'} | ${p.url || '—'} | ${mdCell(p.title || p.text || '', 70)} |`
      );
    }
    L.push('');
  } else {
    L.push('- No original posts were published this week.');
    L.push('');
  }
  L.push('## 3. Baseline comparison');
  const b = data.baseline;
  if (b) {
    L.push('| Metric | Baseline (audit) | This week | Change |');
    L.push('|---|---|---|---|');
    const dImp = s.avg_impressions !== null && b.avg_impressions_original !== null && b.avg_impressions_original !== undefined ? s.avg_impressions - b.avg_impressions_original : null;
    const dER = s.avg_engagement_rate !== null && b.avg_engagement_rate_original !== null && b.avg_engagement_rate_original !== undefined ? s.avg_engagement_rate - b.avg_engagement_rate_original : null;
    const dFol = data.followers.end !== null && b.followers !== null && b.followers !== undefined ? data.followers.end - b.followers : null;
    L.push(`| Followers | ${b.followers ?? 'unavailable'} | ${data.followers.end ?? 'unavailable'} | ${dFol === null ? 'unavailable' : (dFol >= 0 ? '+' : '') + dFol} |`);
    L.push(`| Avg impressions / original | ${fmtNum(b.avg_impressions_original)} | ${fmtNum(s.avg_impressions)} | ${dImp === null ? 'unavailable' : (dImp >= 0 ? '+' : '') + dImp.toFixed(1)} |`);
    L.push(`| Avg engagement rate / original | ${fmtPct(b.avg_engagement_rate_original)} | ${fmtPct(s.avg_engagement_rate)} | ${dER === null ? 'unavailable' : (dER >= 0 ? '+' : '') + (dER * 100).toFixed(2) + 'pp'} |`);
    L.push('');
    L.push(`> Baseline sample: ${b.originals} originals, ${b.analytics_sample_size ?? 0} with per-post analytics. Small weekly samples are directional only; treat differences under ~20% or with fewer than 5 posts per group as hypotheses.`);
  } else {
    L.push('- Baseline unavailable; run the account audit first (`node scripts/x.mjs audit`).');
  }
  L.push('');
  L.push('## 4. Performance by format');
  if (data.published.by_format.some((g) => g.with_metrics > 0)) {
    L.push('| Format | Posts | Posts with analytics | Avg impressions | Avg engagements | Avg ER |');
    L.push('|---|---|---|---|---|---|');
    for (const g of data.published.by_format) L.push(`| ${g.name} | ${g.count} | ${g.with_metrics} | ${fmtNum(g.avg_impressions)} | ${fmtNum(g.avg_engagements)} | ${fmtPct(g.avg_engagement_rate)} |`);
  } else L.push('- No data (needs published posts with per-post analytics).');
  L.push('');
  L.push('## 5. Performance by pillar');
  if (data.published.by_pillar.some((g) => g.with_metrics > 0)) {
    L.push('| Pillar | Posts | Posts with analytics | Avg impressions | Avg engagements | Avg ER |');
    L.push('|---|---|---|---|---|---|');
    for (const g of data.published.by_pillar) L.push(`| ${g.name} | ${g.count} | ${g.with_metrics} | ${fmtNum(g.avg_impressions)} | ${fmtNum(g.avg_engagements)} | ${fmtPct(g.avg_engagement_rate)} |`);
  } else L.push('- No data (needs published posts with per-post analytics).');
  L.push('');
  L.push('## 6. Content calendar adherence');
  L.push(`- Planned entries this week: ${data.calendar.planned} · marked published: ${data.calendar.published}`);
  L.push('');
  L.push('## 7. Experiments');
  if (data.experiments.length) {
    for (const e of data.experiments) {
      L.push(`- **${e.name}** (${e.id}, ${e.status || 'planned'}) — hypothesis: ${e.hypothesis || '—'} · variable: ${e.variable || '—'} · variants: ${(safeJsonParse(e.variants_json, []) || []).join(' / ') || '—'} · metric: ${e.metric || '—'} · result: ${e.result || 'pending'}${e.decision ? ` · decision: ${e.decision}` : ''}`);
    }
  } else L.push('- No experiments recorded for this week.');
  L.push('');
  L.push('## 8. Learnings recorded this week');
  if (data.learnings.length) for (const l of data.learnings) L.push(`- [${l.area}] ${l.text}${l.evidence ? ` _(${truncate(l.evidence, 140)})_` : ''}`);
  else L.push('- None.');
  L.push('');
  L.push('## 9. Data gaps');
  for (const g of data.data_gaps) L.push(`- ${g}`);
  L.push('- Bookmark counts were not exposed; quote counts and retweets of others are not scraped.');
  L.push('- Follower quality / relevance is not directly measurable; judge by replies, profile visits and conversation quality.');
  L.push('');
  L.push('## 10. Recommended next-week changes (confirm with evidence before adopting)');
  L.push('- Keep formats/topics that beat baseline on avg impressions or ER with a meaningful sample (≥ 5 comparable posts); rewrite or drop those below baseline for 2 consecutive weeks.');
  L.push('- Change one variable at a time; record the experiment before running it (`node scripts/x.mjs ingest <plan.json>`).');
  L.push('');
  return L.join('\n');
}

export function writeWeeklyReport(weekArg = null, { log = console.log } = {}) {
  const data = weeklyReportData(weekArg);
  const md = weeklyReportMarkdown(data);
  fs.mkdirSync(P.reports, { recursive: true });
  const file = path.join(P.reports, `weekly-${data.week.start}.md`);
  fs.writeFileSync(file, md);
  fs.writeFileSync(path.join(P.reports, `weekly-${data.week.start}.json`), JSON.stringify(data, null, 2));
  logAction({ actor: 'x-analytics', action: 'weekly_report', target: data.week.start, status: 'success', detail: `originals=${data.published.originals_count} replies=${data.published.replies_count}` });
  log(`Weekly report saved: ${file}`);
  return { path: file, jsonPath: path.join(P.reports, `weekly-${data.week.start}.json`), data, markdown: md };
}
