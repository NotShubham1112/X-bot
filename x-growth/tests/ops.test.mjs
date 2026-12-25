import test, { beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { freshRoot, removeRoot, mockBrowser } from './helpers.mjs';

const root = freshRoot('xgrowth-ops-');
const util = await import('../scripts/lib/util.mjs');
const control = await import('../scripts/lib/control.mjs');
const dbMod = await import('../scripts/lib/db.mjs');
const ingest = await import('../scripts/lib/ingest.mjs');
const pub = await import('../scripts/lib/publisher.mjs');
const ops = await import('../scripts/lib/ops.mjs');
const { P } = await import('../scripts/lib/paths.mjs');

const db = dbMod.getDb();
const TABLES = ['posts', 'opportunities', 'people', 'calendar', 'experiments', 'learnings', 'research', 'snapshots', 'actions', 'runs', 'checkpoints', 'usage', 'meta', 'baseline_tweets'];
// Wednesday 2026-12-23, 13:30 IST
const NOW = new Date('2026-12-23T08:00:00.000Z');
const quiet = () => {};

beforeEach(() => {
  for (const t of TABLES) db.exec(`DELETE FROM ${t}`);
  fs.rmSync(P.stop, { force: true });
  fs.rmSync(path.join(P.locks, 'phase.lock'), { force: true });
  const c = control.defaultControl();
  c.handle = 'testhandle';
  control.saveControl(c);
  control.grantConsent({ by: 'Test Operator' });
});

after(() => {
  dbMod.closeDb();
  removeRoot(root);
});

const RUN_OK = { ok: true, exitCode: 0, timedOut: false, stopped: false, output: 'done', stderr: '', ms: 5 };

test('phase prompts carry the workflow rules and week placeholders', () => {
  const p = ops.buildTaskPrompt({ agent: 'x-strategist', phase: 'content', task: 'plan', handle: 'testhandle', today: '2026-12-25', minutes: 10, extra: null });
  assert.match(p, /@testhandle/);
  assert.match(p, /BROWSER-ONLY/);
  assert.match(p, /week starting 2026-12-21/);
  assert.doesNotMatch(p, /\$\{WEEK_START\}/);
  const pubPrompt = ops.buildTaskPrompt({ agent: 'x-manager', phase: 'publish', task: 'publish_summary', handle: 'testhandle', today: '2026-12-25', minutes: 15, extra: 'publish-due: due=0 published=0' });
  assert.match(pubPrompt, /must NOT publish/);
  assert.match(pubPrompt, /publish-due: due=0 published=0/);
  // Every agent used by a phase pipeline is a named agent.
  const used = new Set(Object.values(ops.PHASE_PIPELINES).flat().map((t) => t.agent));
  assert.deepEqual([...used].sort(), [...ops.AGENT_NAMES].sort());
  for (const phase of Object.keys(ops.PHASE_PIPELINES)) {
    for (const t of ops.PHASE_PIPELINES[phase]) {
      assert.ok(ops.buildTaskPrompt({ agent: t.agent, phase, task: t.task, handle: 'testhandle', today: '2026-12-25', minutes: t.minutes, extra: null }).length > 500);
    }
  }
});

test('phases are blocked without consent and while stopped; unknown phases fail', async () => {
  control.saveControl(control.defaultControl());
  let calls = 0;
  const runner = async () => {
    calls++;
    return RUN_OK;
  };
  let res = await ops.runPhase('research', { runner, now: NOW, log: quiet });
  assert.equal(res.status, 'blocked');
  assert.match(res.reason, /consent/);
  assert.equal(calls, 0);

  control.grantConsent({ by: 'Test Operator' });
  control.setStop('test stop');
  res = await ops.runPhase('research', { runner, now: NOW, log: quiet });
  assert.equal(res.status, 'blocked');
  assert.match(res.reason, /stopped/);
  assert.equal(calls, 0);
  control.clearStop();
  assert.equal(fs.existsSync(path.join(P.locks, 'phase.lock')), false);

  await assert.rejects(() => ops.runPhase('bogus', { runner, now: NOW, log: quiet }), (e) => e.code === 'BAD_PHASE');
});

test('phase runner checkpoints successful agents, resumes after failure, skips the rest of the day', async () => {
  const seen = [];
  let failWriterOnce = true;
  const runner = async ({ agent, prompt, timeoutMs }) => {
    seen.push(agent);
    assert.ok(prompt.length > 500);
    assert.ok(timeoutMs > 0);
    if (agent === 'x-writer' && failWriterOnce) {
      failWriterOnce = false;
      return { ok: false, exitCode: 1, timedOut: false, stopped: false, output: '', stderr: 'boom', error: 'simulated failure', ms: 5 };
    }
    return RUN_OK;
  };
  let res = await ops.runPhase('content', { runner, now: NOW, log: quiet });
  assert.deepEqual(seen, ['x-strategist', 'x-writer']);
  assert.equal(res.status, 'partial');
  assert.equal(res.tasks.length, 2);
  assert.equal(res.tasks[0].ok, true);
  assert.equal(res.tasks[1].ok, false);
  assert.equal(ops.isTaskDone(db, 'content', '2026-12-23', { agent: 'x-strategist', task: 'plan' }), true);
  assert.equal(ops.isTaskDone(db, 'content', '2026-12-23', { agent: 'x-writer', task: 'write' }), false);
  assert.equal(ops.isPhaseDone(db, 'content', '2026-12-23'), false);
  const runs = db.prepare('SELECT agent, status, phase FROM runs ORDER BY id').all();
  assert.deepEqual(runs.map((r) => r.agent), ['x-strategist', 'x-writer']);
  assert.deepEqual(runs.map((r) => r.status), ['success', 'failed']);
  assert.ok(runs.every((r) => r.phase === 'content'));

  seen.length = 0;
  res = await ops.runPhase('content', { runner, now: NOW, log: quiet });
  assert.equal(res.status, 'done');
  assert.deepEqual(seen, ['x-writer', 'x-editor']);
  assert.equal(ops.isPhaseDone(db, 'content', '2026-12-23'), true);
  assert.equal(ops.isTaskDone(db, 'content', '2026-12-23', { agent: 'x-editor', task: 'edit' }), true);

  seen.length = 0;
  res = await ops.runPhase('content', { runner, now: NOW, log: quiet });
  assert.equal(res.status, 'skipped');
  assert.equal(res.reason, 'already completed today');
  assert.equal(seen.length, 0);

  // --force re-runs every task even when checkpoints exist
  res = await ops.runPhase('content', { runner, now: NOW, log: quiet, force: true });
  assert.equal(res.status, 'done');
  assert.deepEqual(seen, ['x-strategist', 'x-writer', 'x-editor']);

  // A new IST day starts fresh (2026-12-24 00:05 IST)
  seen.length = 0;
  res = await ops.runPhase('content', { runner, now: new Date('2026-12-23T18:35:00.000Z'), log: quiet });
  assert.equal(res.status, 'done');
  assert.deepEqual(seen, ['x-strategist', 'x-writer', 'x-editor']);
});

test('daily agent run cap bounds repeated retries', async () => {
  control.updateControl((c) => {
    c.limits.max_agent_runs_per_day = 2;
    return c;
  });
  let calls = 0;
  const runner = async () => {
    calls++;
    return { ok: false, exitCode: 1, timedOut: false, stopped: false, output: '', stderr: 'nope', error: 'always fails', ms: 5 };
  };
  let res = await ops.runPhase('research', { runner, now: NOW, log: quiet });
  assert.equal(calls, 1);
  assert.equal(res.status, 'partial');
  res = await ops.runPhase('research', { runner, now: NOW, log: quiet });
  assert.equal(calls, 2);
  assert.equal(res.status, 'partial');
  res = await ops.runPhase('research', { runner, now: NOW, log: quiet });
  assert.equal(calls, 2);
  assert.equal(res.status, 'partial');
  assert.match(res.reason, /daily agent run cap/);
});

test('monitor phase refreshes metrics before the analytics agent runs', async () => {
  const text = 'A published post used by the monitor test to verify per-post analytics refresh.';
  const at = new Date(NOW.getTime() - 3600000).toISOString();
  db.prepare(
    `INSERT INTO posts (id, kind, status, pillar, format, tweets_json, text, created_at, updated_at, published_at, published_tweet_ids, published_url)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run('P-pub1', 'original', 'published', 'ai-agents', 'technical-post', JSON.stringify([text]), text, at, at, at, JSON.stringify(['101']), 'https://x.com/testhandle/status/101');

  const browser = mockBrowser({
    analytics: () => ({
      ok: true,
      available: true,
      metrics: { impressions: 140, engagements: 6, likes: 4, replies: 1, reposts: 1, detailExpands: 2, profileVisits: 1, linkClicks: null, bookmarks: null, quotes: null },
    }),
  });
  let calledWith = null;
  const runner = async (arg) => {
    calledWith = arg;
    return RUN_OK;
  };
  const res = await ops.runPhase('monitor', { runner, browser, now: NOW, log: quiet });
  assert.equal(res.status, 'done');
  assert.equal(calledWith.agent, 'x-analytics');
  assert.match(calledWith.prompt, /metrics refresh/);
  assert.equal(res.pre[0].step, 'refresh_metrics');
  assert.equal(res.pre[0].followers, 5);
  assert.equal(res.pre[0].posts_refreshed, 1);
  assert.equal(res.pre[0].analytics_available, 1);
  assert.equal(res.pre[0].mentions_count, 0);
  const snap = db.prepare('SELECT * FROM snapshots ORDER BY id DESC LIMIT 1').get();
  assert.equal(snap.source, 'browser_refresh');
  assert.equal(snap.followers, 5);
  const metrics = JSON.parse(db.prepare("SELECT metrics_json FROM posts WHERE id = 'P-pub1'").get().metrics_json);
  assert.equal(metrics.impressions, 140);
  assert.equal(metrics.linkClicks, null);
});

test('review phase writes the weekly report on Sundays', async () => {
  const sundayNow = new Date('2026-12-27T08:00:00.000Z'); // Sunday 13:30 IST
  const browser = mockBrowser();
  const agents = [];
  const runner = async ({ agent }) => {
    agents.push(agent);
    return RUN_OK;
  };
  const res = await ops.runPhase('review', { runner, browser, now: sundayNow, log: quiet });
  assert.equal(res.status, 'done');
  assert.deepEqual(agents, ['x-analytics', 'x-manager']);
  const steps = res.pre.map((p) => p.step);
  assert.ok(steps.includes('refresh_metrics'));
  assert.ok(steps.includes('weekly_report'));
  const weekly = res.pre.find((p) => p.step === 'weekly_report');
  assert.match(weekly.path, /weekly-2026-12-21\.md$/);
  assert.ok(fs.existsSync(path.join(root, weekly.path)));
  assert.ok(fs.existsSync(path.join(root, weekly.path.replace(/\.md$/, '.json'))));

  // A non-Sunday review does not write a weekly report.
  db.exec('DELETE FROM runs; DELETE FROM checkpoints;');
  const wed = new Date('2026-12-23T08:00:00.000Z');
  const res2 = await ops.runPhase('review', { runner, browser, now: wed, log: quiet });
  assert.equal(res2.status, 'done');
  assert.ok(!res2.pre.some((p) => p.step === 'weekly_report'));
});

test('publish phase runs due-publish on every invocation and skips the summary agent once done', async () => {
  const text = 'Publish-phase due post: an approved and scheduled item must be published by the deterministic due step.';
  const r = ingest.ingestPayload({ type: 'drafts', drafts: [{ kind: 'original', format: 'technical-post', pillar: 'ai-agents', text }] }, { actor: 'x-writer' });
  assert.equal(r.errors.length, 0);
  const id = r.ids[0];
  ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: id, verdict: 'pass', notes: 'ok' }] }, { actor: 'x-editor' });
  pub.approvePost(id, { by: 'Human Reviewer', now: NOW });
  pub.schedulePost(id, { at: '13:00', now: NOW }); // 13:00 IST = 07:30Z, due at NOW (13:30 IST)

  const browser = mockBrowser({ fixedId: '990000000000000020' });
  const agents = [];
  const runner = async ({ agent, prompt }) => {
    agents.push(agent);
    assert.match(prompt, /publish-due: due=1 published=1/);
    return { ...RUN_OK, output: 'handoff summary' };
  };
  let res = await ops.runPhase('publish', { runner, browser, now: NOW, log: quiet, settleMs: 0, verifyAttempts: 1 });
  assert.equal(res.status, 'done');
  assert.equal(res.pre[0].step, 'publish_due');
  assert.equal(res.pre[0].due, 1);
  assert.equal(res.pre[0].published, 1);
  assert.equal(res.pre[0].failed, 0);
  assert.deepEqual(agents, ['x-manager']);
  assert.equal(browser.livePublishCalls().length, 1);
  assert.equal(db.prepare('SELECT status FROM posts WHERE id = ?').get(id).status, 'published');

  // 15 minutes later: due-publish still runs (no due items now), summary agent is not re-run.
  res = await ops.runPhase('publish', { runner, browser, now: new Date(NOW.getTime() + 15 * 60000), log: quiet, settleMs: 0, verifyAttempts: 1 });
  assert.equal(res.status, 'done');
  assert.match(res.reason, /due-publish check still ran/);
  assert.equal(res.pre[0].step, 'publish_due');
  assert.equal(res.pre[0].due, 0);
  assert.equal(res.pre[0].published, 0);
  assert.deepEqual(agents, ['x-manager']);
  assert.equal(browser.livePublishCalls().length, 1);
});

test('dry evidence check: a stopped flag set mid-run halts the phase', async () => {
  // The fake runner triggers emergency stop during the first task.
  let calls = 0;
  const runner = async () => {
    calls++;
    if (calls === 1) control.setStop('mid-run stop');
    return RUN_OK;
  };
  const res = await ops.runPhase('content', { runner, now: NOW, log: quiet });
  assert.equal(res.status, 'stopped');
  assert.equal(calls, 1); // remaining tasks are not started once stop is active
  assert.equal(res.tasks.length, 1);
  assert.equal(ops.isTaskDone(db, 'content', '2026-12-23', { agent: 'x-writer', task: 'write' }), false);
  control.clearStop();
});

test('scheduler plan matches the 5-hour daily IST workflow and dry-run builds safe schtasks args', () => {
  const c = control.loadControl();
  const sched = c.schedule;
  assert.equal(sched.timezone, 'Asia/Kolkata');
  assert.equal(sched.repetition_minutes, 15);
  assert.equal(sched.phases.reduce((n, p) => n + p.minutes, 0), 300);
  assert.deepEqual(
    sched.phases.map((p) => `${p.phase}@${p.at}=${p.minutes}=${p.task}`),
    [
      'monitor@09:00=30=XGrowth-Monitor',
      'research@09:30=60=XGrowth-Research',
      'content@10:30=60=XGrowth-Content',
      'engage@11:30=90=XGrowth-Engage',
      'publish@13:00=30=XGrowth-Publish',
      'review@13:30=30=XGrowth-Review',
    ]
  );
  const cmd = ops.taskCommand('monitor');
  assert.ok(cmd.includes(path.join(root, 'scripts', 'x.mjs')));
  assert.ok(cmd.endsWith('phase monitor'));

  const dry = ops.installSchedule({ dryRun: true, log: quiet });
  assert.equal(dry.ok, true);
  assert.equal(dry.dryRun, true);
  assert.equal(dry.tasks.length, 6);
  for (const r of dry.results) {
    assert.equal(r.dryRun, true);
    assert.ok(r.args.includes('/Create'));
    assert.ok(r.args.includes('/SC'));
    assert.ok(r.args.includes('DAILY'));
    assert.ok(r.args.includes('/ST'));
    assert.ok(r.args.includes('/RI'));
    assert.ok(r.args.includes('15'));
    assert.ok(r.args.includes('/DU'));
    assert.ok(r.args.includes('05:00'));
    assert.ok(r.args.includes('/RL'));
    assert.ok(r.args.includes('LIMITED'));
    assert.ok(r.args.includes('/F'));
  }
  assert.equal(dry.results[0].args[dry.results[0].args.indexOf('/TN') + 1], 'XGrowth-Monitor');
  assert.equal(dry.results[0].args[dry.results[0].args.indexOf('/ST') + 1], '09:00');
  assert.equal(dry.results[5].args[dry.results[5].args.indexOf('/ST') + 1], '13:30');
  // dry run must not record installation
  assert.equal(ops.readInstalledMeta().installed, false);
  assert.equal(ops.readInstalledMeta().tasks?.length || 0, 0);
});

test('schtasks /Query output is parsed correctly', () => {
  const sample = [
    'Folder Name:                          \\',
    'TaskName:                             \\XGrowth-Monitor',
    'Next Run Time:                        25-12-2026 13:45:00',
    'Status:                               Ready',
    'Logon Mode:                           Interactive only',
    'Last Run Time:                        25-12-2026 13:30:01',
    'Last Result:                          267011',
    'Task To Run:                          "D:\\nodejs\\node.exe" "D:\\PVTstar\\X bot\\x-growth\\scripts\\x.mjs" phase monitor',
    'Start In:                             N/A',
    'Scheduled Task State:                 Enabled',
    'Start Time:                           09:00:00',
    'Repeat: Every:                        0 Hour(s), 15 Minute(s)',
    'Repeat: Until: Duration:              5 Hour(s), 0 Minute(s)',
  ].join('\r\n');
  const info = ops.parseTaskQuery(sample);
  assert.equal(info.name, 'XGrowth-Monitor');
  assert.equal(info.status, 'Ready');
  assert.equal(info.state, 'Enabled');
  assert.equal(info.next_run, '25-12-2026 13:45:00');
  assert.equal(info.last_result, '267011');
  assert.match(info.command, /scripts\\x\.mjs" phase monitor$/);
  assert.equal(info.start_time, '09:00:00');
});

test('preflight reports environment health and control state', () => {
  const res = ops.runPreflight({ now: NOW });
  const by = Object.fromEntries(res.checks.map((c) => [c.name, c]));
  assert.equal(by.sqlite.ok, true);
  assert.equal(by.inbox_dir.ok, true);
  assert.equal(by.node.ok, true);
  assert.equal(by.consent.ok, true);
  assert.equal(by.not_stopped.ok, true);
  assert.equal(res.controls.autopublish, false);
  assert.equal(res.controls.consent_granted, true);
  // agents check will fail until the agent files are present; that is reported, not thrown
  assert.equal(typeof by.agents.ok, 'boolean');
  assert.ok(Array.isArray(res.checks));
});
