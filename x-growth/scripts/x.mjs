#!/usr/bin/env node
/**
 * x-growth CLI — browser-only, supervised multi-agent X growth system.
 *
 * Run `node scripts/x.mjs help` for the command list.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { P, PHASES, ensureDirs } from './lib/paths.mjs';
import {
  ensureControlFile,
  loadControl,
  grantConsent,
  revokeConsent,
  setStop,
  clearStop,
  isStopped,
  CONSENT_SCOPE,
  phaseSchedule,
  updateControl,
} from './lib/control.mjs';
import { getDb, getUsage, getMeta, getMetaJson, logAction, closeDb } from './lib/db.mjs';
import { renderMemory, showMemory } from './lib/memory.mjs';
import { runAudit } from './lib/audit.mjs';
import { refreshMetrics } from './lib/analytics.mjs';
import { writeWeeklyReport } from './lib/report.mjs';
import { ingestFile } from './lib/ingest.mjs';
import {
  approvePost,
  schedulePost,
  publishPost,
  publishDue,
  dryRunPost,
  resolveUncertainPost,
  duePosts,
} from './lib/publisher.mjs';
import {
  runPhase,
  runPreflight,
  installSchedule,
  removeSchedule,
  scheduleStatus,
  setScheduleEnabled,
  disableScheduleTasks,
  enableScheduleTasks,
  readInstalledMeta,
  PHASE_PIPELINES,
} from './lib/ops.mjs';
import { browserSearch, browserTweet, browserUser, browserProfile, browserMentions } from './lib/xbrowser.mjs';
import { toIstIso, todayIst, GrowthError, truncate, parseArgs, nowIso, safeJsonParse, istParts } from './lib/util.mjs';

const USAGE = `x-growth — browser-only, supervised multi-agent X growth system

USAGE
  node scripts/x.mjs <command> [options]

CONTROL
  status [--json]                      Dashboard: consent, stop, pipeline, caps, audit, runs
  consent show                         Show consent state and scope
  consent grant --by "<name>" --yes    Record explicit consent for the printed scope
  consent revoke                       Revoke consent (also pauses + turns autopublish off)
  stop [--reason "..."]                EMERGENCY STOP (STOP file + pause + disable tasks)
  resume                               Clear emergency stop / pause (re-enables tasks if stop disabled them)
  autopublish status                   Show autopublish state
  autopublish on --yes [--by name]     Explicitly enable autopublish for editor-passed scheduled originals only
  autopublish off                      Turn autopublish off (supervised mode)
  doctor [--json]                      Preflight health checks

BROWSER (read-only, browser-use/browser-harness; no X API/OAuth)
  audit [--days 365] [--scrolls 12] [--analytics-posts 10] [--json]
  metrics refresh [--max-posts 10] [--no-mentions] [--json]
  search "<query>" [--mode latest|top] [--max 20] [--scrolls 2]
  tweet <url|tweet-id> [--handle h] [--max 20]
  user <handle>
  profile [handle] [--tab posts|replies] [--scrolls 3] [--max 40]
  mentions [--max 20]

CONTENT PIPELINE (agents only ingest; humans approve/schedule)
  ingest <file.json> [--actor name]    Validate + store an agent JSON payload (or: ingest --all)
  drafts [--status S] [--kind K] [--json]
  approve <post-id> --by "<name>"      Human approval bound to the exact editor-passed text
  schedule <post-id> --at "<when>"     Schedule in IST: "YYYY-MM-DD HH:MM", "HH:MM", or "now"
  publish <post-id> [--now]            Publish one approved+scheduled+due post (one click)
  publish <post-id> --dry-run          Fill composer, verify text/button, clear (NO click)
  publish-due                          Publish every due approved/scheduled post
  resolve <post-id> --published --url "<tweet url>"   Manually resolve an uncertain post
  resolve <post-id> --not-published                  Manually mark uncertain post as not posted

INSIGHT & MEMORY
  report weekly [--week YYYY-MM-DD|YYYY-Www] [--print] [--json]
  memory render | memory show <name> | memory path
  runs [--limit 12]
  events [--limit 25]

SCHEDULED WORKFLOW (Asia/Kolkata, 5-hour daily window)
  phase <monitor|research|content|engage|publish|review> [--force] [--print]
  tasks status [--json]    tasks install [--dry-run]    tasks remove    tasks disable    tasks enable

NOTES
  - Autopublish is OFF by default. Replies ALWAYS require explicit human approval (--by).
  - Every live browser operation requires recorded consent and no active stop.
  - Never share passwords, OTPs or session cookies; nothing here asks for them.
`;

function out(...a) {
  console.log(...a);
}
function printJson(v) {
  console.log(JSON.stringify(v, null, 2));
}
function fmtIst(iso, withSeconds = false) {
  if (!iso) return '—';
  try {
    const s = toIstIso(new Date(iso));
    return (withSeconds ? s.slice(0, 19) : s.slice(0, 16)).replace('T', ' ') + ' IST';
  } catch {
    return String(iso);
  }
}
function numOrUnavailable(v) {
  return v === null || v === undefined ? 'unavailable' : String(v);
}
function requireId(args, name = 'post id') {
  const id = args._[2];
  if (!id) throw new GrowthError(`Missing ${name}.`, 'BAD_INPUT');
  return String(id);
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

function cmdStatus(args) {
  ensureControlFile();
  const ctrl = loadControl();
  const db = getDb();
  const stop = isStopped();
  const counts = {};
  for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM posts GROUP BY status').all()) counts[r.status] = r.n;
  const byKind = {};
  for (const r of db.prepare('SELECT kind, COUNT(*) AS n FROM posts GROUP BY kind').all()) byKind[r.kind] = r.n;
  const rows = db.prepare('SELECT id, kind, status, scheduled_for, editor_verdict, approved_by, updated_at, text, published_url, publish_error FROM posts ORDER BY updated_at DESC').all();
  const ready = rows.filter((r) => r.status === 'ready').map((r) => ({ id: r.id, kind: r.kind, text: truncate(r.text, 90) }));
  const approvedUnscheduled = rows.filter((r) => r.status === 'approved').map((r) => ({ id: r.id, kind: r.kind, text: truncate(r.text, 90) }));
  const scheduled = rows
    .filter((r) => r.status === 'scheduled' && r.scheduled_for)
    .sort((a, b) => String(a.scheduled_for).localeCompare(String(b.scheduled_for)))
    .map((r) => ({ id: r.id, kind: r.kind, scheduled_for: r.scheduled_for, scheduled_ist: fmtIst(r.scheduled_for), text: truncate(r.text, 90) }));
  const uncertain = rows.filter((r) => r.status === 'uncertain' || r.status === 'publishing').map((r) => ({ id: r.id, kind: r.kind, status: r.status, error: r.publish_error, text: truncate(r.text, 90) }));
  const publishedRows = db.prepare("SELECT id, kind, published_at FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 5").all();
  const today = todayIst();
  const todayStart = new Date(`${today}T00:00:00+05:30`).toISOString();
  const publishedToday = db.prepare("SELECT kind, COUNT(*) AS n FROM posts WHERE status = 'published' AND published_at >= ? GROUP BY kind").all(todayStart);
  const pubToday = { original: 0, thread: 0, reply: 0 };
  for (const r of publishedToday) pubToday[r.kind] = r.n;
  const usage = { x_reads: getUsage('x_reads'), x_writes: getUsage('x_writes') };
  const runsToday = db.prepare('SELECT COUNT(*) AS n FROM runs WHERE started_at >= ?').get(todayStart).n;
  const recentRuns = db.prepare('SELECT run_id, phase, agent, started_at, ended_at, status, error FROM runs ORDER BY id DESC LIMIT 6').all();
  const baseline = getMetaJson('baseline_json');
  const account = getMetaJson('account_json');
  const installed = readInstalledMeta();
  const reports = fs.existsSync(P.reports) ? fs.readdirSync(P.reports).filter((f) => f.endsWith('.md')).sort().reverse().slice(0, 5) : [];
  const meta = {
    generated_at: nowIso(),
    today_ist: today,
    handle: ctrl.handle,
    account: account ? { name: account.name, followers: account.followers, following: account.following, verified_at: account.verified_at } : null,
    control: {
      consent_granted: Boolean(ctrl.consent?.granted),
      consent_by: ctrl.consent?.granted_by || null,
      consent_at: ctrl.consent?.granted_at || null,
      stopped: stop.stopped,
      stop_reason: stop.reason,
      paused: Boolean(ctrl.paused),
      paused_reason: ctrl.paused_reason || null,
      autopublish: Boolean(ctrl.autopublish),
      autopublish_enabled_at: ctrl.autopublish_enabled_at || null,
    },
    limits: ctrl.limits,
    pipeline: { counts, by_kind: byKind },
    waiting: { ready_for_approval: ready, approved_unscheduled: approvedUnscheduled, scheduled, uncertain },
    today: { published: pubToday, agent_runs: runsToday, browser: usage },
    audit: { completed_at: getMeta('audit_completed_at'), baseline: baseline ? { followers: baseline.followers, following: baseline.following, sample_tweets: baseline.sample_tweets, originals: baseline.originals, replies: baseline.replies, window_note: baseline.window_note } : null },
    metrics: { last_refresh_at: getMeta('last_metrics_refresh_at') },
    runs_recent: recentRuns,
    reports,
    tasks: { installed: Boolean(installed.installed), installed_at: installed.installed_at || null, disabled_by_stop: Boolean(installed.disabled_by_stop), count: installed.tasks?.length || 0, tasks: installed.tasks || [] },
    schedule: ctrl.schedule,
    phase_pipelines: Object.fromEntries(Object.entries(PHASE_PIPELINES).map(([p, t]) => [p, t.map((x) => `${x.agent}:${x.task}`)])),
    publish_due_times: ctrl.schedule.publish_due_times,
  };
  if (args.json) {
    printJson(meta);
    return 0;
  }
  const parts = istParts();
  out(`x-growth status — @${meta.handle} · ${parts.date} ${parts.time} IST`);
  out(`Control   : consent=${meta.control.consent_granted ? `granted by ${meta.control.consent_by}` : 'NOT GRANTED'} · stop=${meta.control.stopped ? `ACTIVE (${meta.control.stop_reason})` : 'no'} · paused=${meta.control.paused ? 'yes' : 'no'} · autopublish=${meta.control.autopublish ? 'ON' : 'OFF'}`);
  out(`Pipeline  : ${['draft', 'needs_revision', 'ready', 'approved', 'scheduled', 'publishing', 'published', 'uncertain', 'rejected'].map((s) => `${s} ${counts[s] || 0}`).join(' · ')}`);
  if (ready.length) out(`Awaiting human approval (ready): ${ready.map((r) => `${r.id}(${r.kind})`).join(', ')}`);
  if (approvedUnscheduled.length) out(`Approved, awaiting schedule   : ${approvedUnscheduled.map((r) => `${r.id}(${r.kind})`).join(', ')}`);
  if (scheduled.length) out(`Scheduled                     : ${scheduled.map((r) => `${r.id} @ ${r.scheduled_ist}`).join(' · ')}`);
  if (uncertain.length) out(`NEEDS MANUAL RESOLUTION       : ${uncertain.map((r) => `${r.id}[${r.status}]`).join(', ')}`);
  const lim = ctrl.limits;
  out(`Today (IST)  : originals ${pubToday.original + pubToday.thread}/${lim.max_original_per_day} · threads ${pubToday.thread}/${lim.max_threads_per_day} · replies ${pubToday.reply}/${lim.max_replies_published_per_day} · agent runs ${runsToday}/${lim.max_agent_runs_per_day} · browser reads ${usage.x_reads}/${lim.max_x_reads_per_day} · browser writes ${usage.x_writes}/${lim.max_x_writes_per_day}`);
  out(`Audit     : ${meta.audit.completed_at ? `completed ${fmtIst(meta.audit.completed_at)} · baseline ${meta.audit.baseline?.followers ?? '?'} followers, sample ${meta.audit.baseline?.sample_tweets ?? '?'} posts` : 'not run yet (node scripts/x.mjs audit)'}`);
  out(`Metrics   : last refresh ${meta.metrics.last_refresh_at ? fmtIst(meta.metrics.last_refresh_at) : 'never'}`);
  out(`Tasks     : ${installed.installed ? `${installed.tasks?.length || 0} installed at ${fmtIst(installed.installed_at)}${installed.disabled_by_stop ? ' · DISABLED BY STOP' : ''}` : 'not installed (node scripts/x.mjs tasks install)'} · live check: node scripts/x.mjs tasks status`);
  out(`Reports   : ${reports.length ? reports.join(', ') : 'none yet'}`);
  if (recentRuns.length) {
    out('Recent agent runs:');
    for (const r of recentRuns) out(`  - ${fmtIst(r.started_at)} ${r.phase}/${r.agent} → ${r.status}${r.error ? ` (${truncate(r.error, 80)})` : ''}`);
  }
  return 0;
}

function printConsent(ctrl) {
  const c = ctrl.consent;
  out(`Consent: ${c.granted ? `GRANTED by ${c.granted_by} at ${fmtIst(c.granted_at, true)}` : 'NOT GRANTED'}${c.revoked_at ? ` · last revoked ${fmtIst(c.revoked_at, true)}` : ''}`);
  out('Scope:');
  for (const s of c.granted ? c.scope : CONSENT_SCOPE) out(`  - ${s}`);
}

function cmdConsent(args) {
  ensureControlFile();
  const sub = args._[1] || 'show';
  if (sub === 'show') {
    printConsent(loadControl());
    return 0;
  }
  if (sub === 'grant') {
    printConsent(loadControl());
    if (!args.yes) {
      out('\nConsent NOT granted. Re-run with --yes and --by "<your name>" if you agree to exactly this scope:');
      out('  node scripts/x.mjs consent grant --yes --by "<your name>"');
      return 0;
    }
    const by = String(args.by || '').trim();
    if (!by) throw new GrowthError('Name the consenting human with --by "<your name>".', 'CONSENT_BY_REQUIRED');
    const ctrl = grantConsent({ by });
    logAction({ actor: 'operator', action: 'consent_granted', target: ctrl.handle, status: 'success', detail: `by ${by}` });
    out(`\nConsent recorded by ${ctrl.consent.granted_by} at ${fmtIst(ctrl.consent.granted_at, true)}.`);
    out('Autopublish remains ' + (ctrl.autopublish ? 'ON' : 'OFF') + '. Run "node scripts/x.mjs audit" next.');
    return 0;
  }
  if (sub === 'revoke') {
    const ctrl = revokeConsent();
    logAction({ actor: 'operator', action: 'consent_revoked', target: ctrl.handle, status: 'success', detail: 'consent revoked; paused; autopublish off' });
    out('Consent revoked. The system is paused, autopublish is OFF, and no browser operation will run.');
    out('Recorded data (SQLite + memory) is kept. Run "node scripts/x.mjs resume" if you want to re-enable non-browser scheduling later, and "consent grant --yes --by <name>" to re-consent.');
    return 0;
  }
  throw new GrowthError(`Unknown consent subcommand: ${sub}. Use show|grant|revoke.`, 'BAD_INPUT');
}

function cmdStop(args) {
  ensureControlFile();
  const reason = String(args.reason || 'manual emergency stop');
  const r = setStop(reason);
  logAction({ actor: 'operator', action: 'emergency_stop', target: null, status: 'success', detail: reason });
  out(`EMERGENCY STOP active since ${r.at}: ${reason}`);
  try {
    const res = disableScheduleTasks({ log: (m) => out(m) });
    if (res.some((x) => x.ok)) out('Installed XGrowth scheduled tasks were disabled.');
    else out('No installed XGrowth tasks needed disabling.');
  } catch (err) {
    out(`Note: could not disable scheduled tasks (${err.message}); every phase/operation still refuses to run while STOP is active.`);
  }
  out('All browser operations, publishing and agent phases are blocked. Clear with: node scripts/x.mjs resume');
  return 0;
}

function cmdResume() {
  ensureControlFile();
  const ctrl = loadControl();
  if (!ctrl.consent?.granted) {
    out('Warning: no recorded consent yet — phases/browser operations will still be blocked until "node scripts/x.mjs consent grant --yes --by \\"<name>\\"".');
  }
  clearStop();
  logAction({ actor: 'operator', action: 'resume', target: null, status: 'success', detail: 'stop cleared; pause cleared' });
  out('Emergency stop cleared; paused flag cleared.');
  try {
    const res = enableScheduleTasks({ log: (m) => out(m) });
    if (res.length) out('Re-enabled scheduled tasks that the emergency stop had disabled.');
  } catch (err) {
    out(`Note: could not re-enable scheduled tasks automatically (${err.message}). Run: node scripts/x.mjs tasks enable`);
  }
  return 0;
}

function cmdAutopublish(args) {
  ensureControlFile();
  const sub = args._[1] || 'status';
  if (sub === 'status') {
    const c = loadControl();
    out(`Autopublish: ${c.autopublish ? `ON since ${fmtIst(c.autopublish_enabled_at, true)}` : 'OFF (supervised — human approval required for every post)'}`);
    out('Even when ON: only ORIGINAL posts/threads that passed the editor and were scheduled can auto-publish; replies ALWAYS need human approval; daily caps and stop still apply.');
    return 0;
  }
  if (sub === 'on') {
    const stop = isStopped();
    if (stop.stopped) throw new GrowthError(`Cannot enable autopublish while stopped: ${stop.reason}. Run resume first.`, 'STOPPED');
    const c = loadControl();
    if (!c.consent?.granted) throw new GrowthError('Record consent first: node scripts/x.mjs consent grant --yes --by "<name>"', 'NO_CONSENT');
    if (!args.yes) {
      out('Autopublish is OFF. Enabling it allows editor-passed ORIGINAL posts/threads that you scheduled to be published by the publish phase without a second approval click.');
      out('Replies NEVER auto-publish. Daily caps, dedupe and the emergency stop still apply.');
      out('Re-run with --yes to enable: node scripts/x.mjs autopublish on --yes --by "<your name>"');
      return 0;
    }
    const by = String(args.by || 'operator').trim();
    const at = nowIso();
    updateControl((ctrl) => {
      ctrl.autopublish = true;
      ctrl.autopublish_enabled_at = at;
      return ctrl;
    });
    logAction({ actor: 'operator', action: 'autopublish_enabled', target: c.handle, status: 'success', detail: `by ${by}` });
    out(`Autopublish ENABLED by ${by} at ${fmtIst(at, true)}. Only editor-passed scheduled originals/threads; replies still require human approval.`);
    return 0;
  }
  if (sub === 'off') {
    updateControl((ctrl) => {
      ctrl.autopublish = false;
      ctrl.autopublish_enabled_at = null;
      return ctrl;
    });
    logAction({ actor: 'operator', action: 'autopublish_disabled', target: null, status: 'success', detail: 'supervised mode' });
    out('Autopublish OFF. Every post now requires human approval (--by) before scheduling.');
    return 0;
  }
  throw new GrowthError(`Unknown autopublish subcommand: ${sub}. Use status|on|off.`, 'BAD_INPUT');
}

async function cmdAudit(args) {
  const res = await runAudit({
    days: Number(args.days || 365),
    maxScrolls: Number(args.scrolls || 12),
    analyticsPosts: Number(args['analytics-posts'] || 10),
    log: args.json ? () => {} : (m) => out(m),
  });
  if (args.json) {
    const { report, ...rest } = res;
    printJson(rest);
    return 0;
  }
  out(`Audit complete for @${res.handle}. Report: ${path.relative(P.root, res.reportPath)}`);
  out(`Baseline: followers ${numOrUnavailable(res.baseline.followers)} · following ${numOrUnavailable(res.baseline.following)} · sample ${res.baseline.sample_tweets} posts (${res.baseline.originals} originals, ${res.baseline.replies} replies; ${res.baseline.window_note})`);
  out(`Per-post analytics available for ${res.analytics.available}/${res.analytics.requested} sampled originals; unavailable ${res.analytics.unavailable}.`);
  out(`Recommended cadence: ${res.recommendation.frequency}`);
  out('Data gaps:');
  for (const g of res.data_gaps || []) out(`  - ${g}`);
  return 0;
}

async function cmdMetrics(args) {
  const sub = args._[1] || 'refresh';
  if (sub !== 'refresh') throw new GrowthError(`Unknown metrics subcommand: ${sub}. Use: metrics refresh.`, 'BAD_INPUT');
  const res = await refreshMetrics({
    maxPosts: Number(args['max-posts'] || 10),
    includeMentions: !args['no-mentions'],
    log: args.json ? () => {} : (m) => out(m),
  });
  if (args.json) {
    printJson(res);
    return 0;
  }
  out(`Metrics refreshed at ${fmtIst(res.taken_at, true)} for @${res.handle}`);
  out(`Followers ${numOrUnavailable(res.followers)} · following ${numOrUnavailable(res.following)} · posts in header ${numOrUnavailable(res.posts_count)}`);
  out(`Posts refreshed: ${res.posts_refreshed} (per-post analytics available ${res.analytics_available}, unavailable ${res.analytics_unavailable})`);
  out(`Mentions: ${res.mentions_count} (${res.mentions_new} new)${res.mentions_error ? ` — error: ${res.mentions_error}` : ''}`);
  if (res.analytics_unavailable) out('Note: per-post analytics is not shown by X for every post; unavailable metrics are stored as null, never estimated.');
  return 0;
}

async function cmdBrowse(sub, args) {
  let res;
  if (sub === 'search') {
    const query = args._.slice(2).join(' ').trim();
    if (!query) throw new GrowthError('Search query required: node scripts/x.mjs search "your query"', 'BAD_INPUT');
    res = await browserSearch({ query, mode: String(args.mode || 'latest'), maxScrolls: Number(args.scrolls || 2), maxTweets: Number(args.max || 20) });
  } else if (sub === 'tweet') {
    const raw = String(args._[2] || '').trim();
    if (!raw) throw new GrowthError('Tweet URL or numeric tweet id required.', 'BAD_INPUT');
    const isUrl = /^https?:\/\//.test(raw);
    const isId = /^\d{6,25}$/.test(raw);
    if (!isUrl && !isId) throw new GrowthError('Provide an x.com/twitter.com tweet URL or numeric tweet id.', 'BAD_INPUT');
    res = await browserTweet({ url: isUrl ? raw : undefined, tweetId: isId ? raw : undefined, handle: args.handle, maxScrolls: Number(args.scrolls || 1), maxTweets: Number(args.max || 20) });
  } else if (sub === 'user') {
    const handle = String(args._[2] || '').replace(/^@/, '');
    if (!handle) throw new GrowthError('Handle required: node scripts/x.mjs user <handle>', 'BAD_INPUT');
    res = await browserUser(handle);
  } else if (sub === 'profile') {
    res = await browserProfile({ handle: args._[2], tab: args.tab === 'replies' ? 'replies' : 'posts', maxScrolls: Number(args.scrolls || 3), staleLimit: Number(args.stale || 2), maxTweets: Number(args.max || 40) });
  } else if (sub === 'mentions') {
    res = await browserMentions({ maxScrolls: Number(args.scrolls || 2), staleLimit: 2, maxTweets: Number(args.max || 20) });
  } else {
    throw new GrowthError(`Unknown browse command: ${sub}`, 'BAD_INPUT');
  }
  printJson(res);
  return 0;
}

function cmdIngest(args) {
  ensureDirs();
  const actor = String(args.actor || 'agent');
  let files = [];
  if (args.all) {
    files = fs
      .readdirSync(P.inbox)
      .filter((f) => f.toLowerCase().endsWith('.json'))
      .sort()
      .map((f) => path.join(P.inbox, f));
    if (!files.length) {
      out('Inbox has no .json payloads.');
      return 0;
    }
  } else if (args.stdin) {
    const raw = fs.readFileSync(0, 'utf8');
    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      throw new GrowthError(`--stdin was not valid JSON: ${err.message}`, 'INVALID_JSON');
    }
    // Support stdin by writing a temporary payload into inbox then ingesting it.
    const tmp = path.join(P.inbox, `stdin-${Date.now()}.json`);
    fs.writeFileSync(tmp, JSON.stringify(data));
    files = [tmp];
  } else {
    files = args._.slice(1).map((f) => path.resolve(String(f)));
    if (!files.length) throw new GrowthError('Provide a payload file, --all (inbox), or --stdin: node scripts/x.mjs ingest state/inbox/drafts.json', 'BAD_INPUT');
  }
  let fatal = 0;
  let itemErrors = 0;
  let totalIngested = 0;
  let totalUpdated = 0;
  const summaries = [];
  for (const file of files) {
    try {
      const res = ingestFile(file, { actor });
      itemErrors += res.errors.length;
      totalIngested += res.ingested;
      totalUpdated += res.updated;
      summaries.push(res);
      // Move processed inbox payloads out of the inbox.
      if (path.dirname(file) === path.resolve(P.inbox) && fs.existsSync(file)) {
        let dest = path.join(P.processed, path.basename(file));
        if (fs.existsSync(dest)) dest = path.join(P.processed, `${Date.now()}-${path.basename(file)}`);
        try {
          fs.renameSync(file, dest);
        } catch {
          fs.copyFileSync(file, dest);
          fs.unlinkSync(file);
        }
        res.processed_to = path.relative(P.root, dest);
      }
    } catch (err) {
      fatal++;
      summaries.push({ file, fatal: true, error: err.message, code: err.code || 'ERROR' });
    }
  }
  const payload = { files: files.length, ingested: totalIngested, updated: totalUpdated, item_errors: itemErrors, fatal_errors: fatal, results: summaries };
  if (summaries.length === 1) printJson(summaries[0]);
  else printJson(payload);
  return fatal || itemErrors ? 1 : 0;
}

function cmdDrafts(args) {
  const db = getDb();
  const where = [];
  const params = [];
  if (args.status) {
    where.push('status = ?');
    params.push(String(args.status));
  }
  if (args.kind) {
    where.push('kind = ?');
    params.push(String(args.kind));
  }
  const rows = db
    .prepare(`SELECT * FROM posts ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY updated_at DESC, created_at DESC LIMIT ?`)
    .all(...params, Number(args.limit || 50));
  const shaped = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    pillar: r.pillar,
    format: r.format,
    title: r.title,
    text: r.text,
    tweets: safeJsonParse(r.tweets_json, []),
    editor_verdict: r.editor_verdict,
    editor_notes: r.editor_notes,
    approved_by: r.approved_by,
    approved_at: r.approved_at,
    scheduled_for: r.scheduled_for,
    scheduled_ist: r.scheduled_for ? fmtIst(r.scheduled_for) : null,
    published_at: r.published_at,
    published_url: r.published_url,
    published_tweet_ids: safeJsonParse(r.published_tweet_ids, null),
    target_tweet_id: r.target_tweet_id,
    target_author: r.target_author,
    target_url: r.target_url,
    publish_error: r.publish_error,
    experiment: r.experiment,
    revision_count: r.revision_count,
    updated_at: r.updated_at,
  }));
  if (args.json) {
    printJson(shaped);
    return 0;
  }
  if (!shaped.length) {
    out('No posts match.');
    return 0;
  }
  for (const p of shaped) {
    const bits = [
      `${p.id} [${p.status}] ${p.kind}`,
      p.pillar ? p.pillar : null,
      p.format ? p.format : null,
      `editor=${p.editor_verdict || '-'}`,
      p.approved_by ? `approved_by=${p.approved_by}` : null,
      p.scheduled_ist ? `scheduled=${p.scheduled_ist}` : null,
      p.published_url ? `url=${p.published_url}` : null,
    ].filter(Boolean);
    out(bits.join(' · '));
    out(`    ${truncate((p.text || '').replace(/\n/g, ' ⏎ '), 170)}`);
    if (p.editor_notes) out(`    editor notes: ${truncate(p.editor_notes, 170)}`);
    if (p.publish_error) out(`    publish error: ${truncate(p.publish_error, 170)}`);
    if (p.status === 'scheduled' && p.scheduled_for && new Date(p.scheduled_for).getTime() <= Date.now()) out('    ^ due now (publish-due will pick it up)');
  }
  out('\nNext steps:');
  out('  Approve (human):  node scripts/x.mjs approve <id> --by "<your name>"');
  out('  Schedule (IST):   node scripts/x.mjs schedule <id> --at "YYYY-MM-DD HH:MM"');
  out('  Dry-run composer: node scripts/x.mjs publish <id> --dry-run');
  out('  Publish now:      node scripts/x.mjs publish <id> --now');
  return 0;
}

function cmdApprove(args) {
  const id = requireId(args);
  const res = approvePost(id, { by: args.by });
  if (args.json) printJson(res);
  else {
    out(`Approved ${res.postId} by ${res.approved_by} (hash ${res.approved_hash.slice(0, 12)}…).`);
    out(`Schedule it: node scripts/x.mjs schedule ${res.postId} --at "YYYY-MM-DD HH:MM"   (or --at now)`);
  }
  return 0;
}

function cmdSchedule(args) {
  const id = requireId(args);
  if (!args.at) throw new GrowthError('When should it publish? Use --at "YYYY-MM-DD HH:MM" (IST), --at HH:MM, or --at now.', 'BAD_INPUT');
  const res = schedulePost(id, { at: args.at });
  if (args.json) printJson(res);
  else {
    out(`Scheduled ${res.postId} for ${res.scheduled_ist} (status: scheduled).`);
    out('The publish phase (13:00 IST default) or "node scripts/x.mjs publish-due" will publish it once due, if all gates still pass.');
  }
  return 0;
}

async function cmdPublish(args) {
  if (args._[1] === 'due') {
    const res = await publishDue({ log: args.json ? () => {} : (m) => out(m) });
    if (args.json) printJson(res);
    else {
      out(`publish-due: due=${res.due} published=${res.published} uncertain=${res.uncertain} blocked=${res.blocked} failed=${res.failed}`);
      for (const r of res.results) {
        if (r.published) out(`  ✓ ${r.postId} → ${r.url}`);
        else if (r.uncertain) out(`  ! ${r.postId} UNCERTAIN — ${r.error} (verify on X, then "resolve")`);
        else if (r.blocked) out(`  - ${r.postId} blocked: ${(r.blockers || []).map((b) => b.code).join(', ')}`);
        else out(`  ✗ ${r.postId} failed: ${r.error}`);
      }
    }
    return res.failed || res.uncertain ? 1 : 0;
  }
  const id = requireId(args);
  if (args['dry-run']) {
    const res = await dryRunPost({ postId: id });
    if (args.json) printJson(res);
    else out(`Dry run OK for ${res.postId} (${res.mode}, ${res.parts} part(s)): composer accepted the exact text and the submit button was enabled; cleared without clicking.`);
    return 0;
  }
  if (args.now) {
    // Explicit "publish now": set schedule to now (re-checks approval/editor gates), then publish.
    schedulePost(id, { at: 'now' });
  }
  const res = await publishPost({ postId: id, log: args.json ? () => {} : (m) => out(m) });
  if (args.json) printJson(res);
  else if (res.published) out(`Published ${res.postId} (${res.kind}) → ${res.url}${res.partial ? ' (partial thread verification)' : ''}`);
  else if (res.uncertain) {
    out(`UNCERTAIN: ${res.postId} — a click may have posted but could not be verified. NOT retried.`);
    out(`Check X, then: node scripts/x.mjs resolve ${res.postId} --published --url "<tweet url>"  OR  resolve ${res.postId} --not-published`);
  }
  return res.published ? 0 : 1;
}

function cmdResolve(args) {
  const id = requireId(args);
  let outcome = null;
  if (args.published) outcome = 'published';
  else if (args['not-published']) outcome = 'not-published';
  else throw new GrowthError('Specify --published --url "<tweet url>" (or --ids id[,id]) OR --not-published.', 'BAD_INPUT');
  const ids = args.ids ? String(args.ids).split(',').map((s) => s.trim()).filter(Boolean) : null;
  const res = resolveUncertainPost(id, { outcome, url: args.url || null, tweetIds: ids });
  if (args.json) printJson(res);
  else out(`Resolved ${res.postId}: ${res.status}${res.url ? ` → ${res.url}` : ''}`);
  return 0;
}

function cmdReport(args) {
  const sub = args._[1] || 'weekly';
  if (sub !== 'weekly') throw new GrowthError(`Unknown report: ${sub}. Use: report weekly [--week YYYY-MM-DD|YYYY-Www].`, 'BAD_INPUT');
  const res = writeWeeklyReport(args.week ? String(args.week) : null, { log: args.json || args.print ? () => {} : (m) => out(m) });
  if (args.json) {
    printJson({ path: path.relative(P.root, res.path), json_path: path.relative(P.root, res.jsonPath), data: res.data });
    return 0;
  }
  out(`Weekly report saved: ${path.relative(P.root, res.path)} (data: ${path.relative(P.root, res.jsonPath)})`);
  if (args.print) out('\n' + res.markdown);
  return 0;
}

function cmdMemory(args) {
  const sub = args._[1] || 'render';
  if (sub === 'render') {
    const files = renderMemory(getDb());
    logAction({ actor: 'operator', action: 'memory_render', target: null, status: 'success', detail: `files=${files.length}` });
    out(`Rendered ${files.length} memory files from state/x-growth.db:`);
    for (const f of files) out(`  - ${path.relative(P.root, f)}`);
    return 0;
  }
  if (sub === 'show') {
    const name = args._[2];
    if (!name) throw new GrowthError('Which memory file? e.g. node scripts/x.mjs memory show style|strategy|history|research|networking|performance|account', 'BAD_INPUT');
    out(showMemory(String(name)));
    return 0;
  }
  if (sub === 'path') {
    out(P.memory);
    return 0;
  }
  if (sub === 'list') {
    if (!fs.existsSync(P.memory)) return 0;
    for (const f of fs.readdirSync(P.memory).sort()) out(`${f}  (${fs.statSync(path.join(P.memory, f)).size} bytes)`);
    return 0;
  }
  throw new GrowthError(`Unknown memory subcommand: ${sub}. Use render|show <name>|list|path.`, 'BAD_INPUT');
}

function cmdRuns(args) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT ?').all(Number(args.limit || 12));
  if (args.json) {
    printJson(rows);
    return 0;
  }
  if (!rows.length) {
    out('No agent runs recorded yet.');
    return 0;
  }
  for (const r of rows) {
    out(`${r.run_id} · ${r.phase}/${r.agent} · ${r.status} · started ${fmtIst(r.started_at)}${r.ended_at ? ` · ended ${fmtIst(r.ended_at)}` : ''}${r.exit_code !== null ? ` · exit ${r.exit_code}` : ''}`);
    if (r.error) out(`    error: ${truncate(r.error, 200)}`);
  }
  return 0;
}

function cmdEvents(args) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM actions ORDER BY id DESC LIMIT ?').all(Number(args.limit || 25));
  if (args.json) {
    printJson(rows);
    return 0;
  }
  if (!rows.length) {
    out('No actions recorded yet.');
    return 0;
  }
  for (const a of rows) out(`${a.at} · ${a.actor} · ${a.action} · ${a.status}${a.target ? ` · ${a.target}` : ''}${a.detail ? ` — ${truncate(a.detail, 180)}` : ''}`);
  return 0;
}

async function cmdPhase(args) {
  const phase = args._[1];
  if (!phase) throw new GrowthError(`Which phase? Use one of: ${PHASES.join(', ')}`, 'BAD_INPUT');
  const summary = await runPhase(phase, { force: Boolean(args.force), print: Boolean(args.print) });
  if (args.json) {
    printJson(summary);
  } else if (!args.print) {
    out(`Phase ${phase}: ${summary.status}${summary.reason ? ` (${summary.reason})` : ''}`);
  }
  if (summary.print) return 0;
  return ['partial', 'failed'].includes(summary.status) ? 1 : 0;
}

function cmdTasks(args) {
  const sub = args._[1] || 'status';
  if (sub === 'status') {
    const st = scheduleStatus();
    if (args.json) {
      printJson(st);
      return 0;
    }
    out(`Task Scheduler status (planned times are Asia/Kolkata; system timezone matches IST: ${st.system_timezone_matches_ist ? 'yes' : 'NO — check!'})`);
    out(`Installed metadata: ${st.installed_meta.installed ? `installed ${fmtIst(st.installed_meta.installed_at, true)}` : 'not installed'}${st.installed_meta.disabled_by_stop ? ' · disabled by emergency stop' : ''}`);
    for (const t of st.tasks) {
      if (t.installed) {
        out(`  ${t.name.padEnd(17)} ${t.phase.padEnd(8)} planned ${t.planned_at} ×${t.planned_minutes}m · state=${t.state || '?'} · status=${t.status || '?'} · next=${t.next_run || '—'} · last=${t.last_run || '—'} · result=${t.last_result || '—'}`);
      } else {
        out(`  ${t.name.padEnd(17)} ${t.phase.padEnd(8)} planned ${t.planned_at} ×${t.planned_minutes}m · NOT INSTALLED`);
      }
    }
    if (!st.all_installed) out('Install/refresh with: node scripts/x.mjs tasks install');
    return 0;
  }
  if (sub === 'install') {
    const res = installSchedule({ dryRun: Boolean(args['dry-run']), log: (m) => out(m) });
    return res.ok ? 0 : 1;
  }
  if (sub === 'remove') {
    const res = removeSchedule({ log: (m) => out(m) });
    return res.ok ? 0 : 1;
  }
  if (sub === 'disable') {
    const res = setScheduleEnabled(false, { log: (m) => out(m) });
    logAction({ actor: 'operator', action: 'tasks_disabled', target: null, status: 'success', detail: res.map((r) => `${r.name}:${r.ok}`).join(',') });
    return res.every((r) => r.ok || /not installed|cannot find/i.test(r.stderr || '')) ? 0 : 1;
  }
  if (sub === 'enable') {
    const res = setScheduleEnabled(true, { log: (m) => out(m) });
    logAction({ actor: 'operator', action: 'tasks_enabled', target: null, status: 'success', detail: res.map((r) => `${r.name}:${r.ok}`).join(',') });
    return res.every((r) => r.ok) ? 0 : 1;
  }
  throw new GrowthError(`Unknown tasks subcommand: ${sub}. Use status|install|remove|disable|enable.`, 'BAD_INPUT');
}

function cmdDoctor(args) {
  const res = runPreflight();
  if (args.json) {
    printJson(res);
    return res.ok ? 0 : 1;
  }
  out(`Preflight @ ${fmtIst(res.at, true)}`);
  for (const c of res.checks) out(`  ${c.ok ? '✓' : '·'} ${c.name.padEnd(16)} ${c.detail}`);
  out(`Environment OK: ${res.ok ? 'yes' : 'NO'} · Ready to run live phases: ${res.ready_to_run ? 'yes' : 'no (grant consent / clear stop / fix items above)'}`);
  return res.ok ? 0 : 1;
}

async function route(argv) {
  const args = parseArgs(argv);
  const cmd = args._[0];
  if (!cmd || cmd === 'help' || args.help) {
    out(USAGE);
    return 0;
  }
  ensureDirs();
  ensureControlFile();
  switch (cmd) {
    case 'status':
      return cmdStatus(args);
    case 'consent':
      return cmdConsent(args);
    case 'stop':
      return cmdStop(args);
    case 'resume':
      return cmdResume();
    case 'autopublish':
      return cmdAutopublish(args);
    case 'audit':
      return cmdAudit(args);
    case 'metrics':
      return cmdMetrics(args);
    case 'search':
    case 'tweet':
    case 'user':
    case 'profile':
    case 'mentions':
      return cmdBrowse(cmd, args);
    case 'ingest':
      return cmdIngest(args);
    case 'drafts':
      return cmdDrafts(args);
    case 'approve':
      return cmdApprove(args);
    case 'schedule':
      return cmdSchedule(args);
    case 'publish':
      return cmdPublish(args);
    case 'publish-due':
      return cmdPublish({ ...args, _: ['publish', 'due'] });
    case 'resolve':
      return cmdResolve(args);
    case 'report':
      return cmdReport(args);
    case 'memory':
      return cmdMemory(args);
    case 'runs':
      return cmdRuns(args);
    case 'events':
    case 'log':
      return cmdEvents(args);
    case 'phase':
      return cmdPhase(args);
    case 'tasks':
    case 'schedule-tasks':
      return cmdTasks(args);
    case 'doctor':
    case 'preflight':
      return cmdDoctor(args);
    default:
      throw new GrowthError(`Unknown command: ${cmd}. Run "node scripts/x.mjs help".`, 'UNKNOWN_COMMAND');
  }
}

export async function main(argv = process.argv.slice(2)) {
  try {
    return await route(argv);
  } catch (err) {
    const code = err.code || 'ERROR';
    console.error(`Error [${code}]: ${err.message}`);
    return 1;
  }
}

const isDirect = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirect) {
  main(process.argv.slice(2))
    .then((code) => {
      try {
        closeDb();
      } catch {
        /* ignore */
      }
      process.exitCode = code || 0;
    })
    .catch((err) => {
      console.error(`Fatal: ${err.stack || err.message}`);
      process.exitCode = 1;
    });
}
