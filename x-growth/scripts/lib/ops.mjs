/**
 * Phase operations: OpenCode runner, timeouts, daily run caps, checkpoints, recovery,
 * preflight checks and Windows Task Scheduler management.
 *
 * Phases (Asia/Kolkata, 5-hour daily workflow, all persistent scheduled tasks):
 *   monitor 09:00 (30m) · research 09:30 (60m) · content 10:30 (60m)
 *   engage 11:30 (90m) · publish 13:00 (30m) · review 13:30 (30m)
 *
 * Each agent invocation is bounded by a timeout and killed on timeout or emergency stop.
 * Runs are recorded in SQLite (runs table) and counted against max_agent_runs_per_day.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { P, PHASES, ensureDirs } from './paths.mjs';
import { getDb, setCheckpoint, insertRun, finishRun, countRunsToday, logAction } from './db.mjs';
import { isStopped, loadControl, phaseSchedule, updateControl, DEFAULT_PHASES } from './control.mjs';
import { opencodeConfig, browserConfig } from './env.mjs';
import { refreshMetrics } from './analytics.mjs';
import { writeWeeklyReport } from './report.mjs';
import { publishDue } from './publisher.mjs';
import { renderMemory } from './memory.mjs';
import {
  GrowthError,
  nowIso,
  toIstIso,
  todayIst,
  isSunday,
  weekStartOf,
  appendLog,
  truncate,
  randomToken,
  sleep,
  PILLARS,
  FORMATS,
} from './util.mjs';

/** Which agents run, in order, for each phase. Minutes are per-agent ceilings. */
export const PHASE_PIPELINES = {
  monitor: [{ agent: 'x-analytics', task: 'monitor_metrics', minutes: 20 }],
  research: [{ agent: 'x-researcher', task: 'research', minutes: 42 }],
  content: [
    { agent: 'x-strategist', task: 'plan', minutes: 10 },
    { agent: 'x-writer', task: 'write', minutes: 22 },
    { agent: 'x-editor', task: 'edit', minutes: 12 },
  ],
  engage: [
    { agent: 'x-engagement', task: 'engage', minutes: 45 },
    { agent: 'x-editor', task: 'edit_replies', minutes: 15 },
    { agent: 'x-networking', task: 'network', minutes: 15 },
  ],
  publish: [{ agent: 'x-manager', task: 'publish_summary', minutes: 15 }],
  review: [
    { agent: 'x-analytics', task: 'review', minutes: 12 },
    { agent: 'x-manager', task: 'review_summary', minutes: 8 },
  ],
};

export const AGENT_NAMES = [
  'x-manager',
  'x-researcher',
  'x-strategist',
  'x-writer',
  'x-engagement',
  'x-networking',
  'x-analytics',
  'x-editor',
];

const COMMON_PROMPT = ({ handle, today, minutes }) => `You are one specialist agent in a supervised multi-agent system that grows the existing X account @${handle} by publishing original technical work and genuinely useful replies. Today is ${today} (Asia/Kolkata). Working directory: ${P.root}

HOW TO WORK
- Read AGENTS.md and the relevant memory/*.md files first with the read tool.
- X is accessed BROWSER-ONLY through this CLI (no X API, no OAuth, no passwords/OTP/cookies):
    node scripts/x.mjs search "<query>" [--mode latest|top] [--max 20] [--scrolls 2]
    node scripts/x.mjs tweet <url-or-tweet-id> [--handle <handle>]
    node scripts/x.mjs user <handle>
    node scripts/x.mjs profile [handle] --tab posts|replies [--scrolls 3] [--max 40]
    node scripts/x.mjs mentions [--max 20]
  Each prints structured JSON. If an operation fails (login, CAPTCHA, rate limit, timeout), stop using the browser for this run and report the error — never try to bypass it.
- Inspect state with: node scripts/x.mjs status | drafts [--status S] | runs | memory show <name>
- Save EVERY verified output as a JSON payload file under state/inbox/ (e.g. state/inbox/<kind>-<short-name>.json) and run:
    node scripts/x.mjs ingest state/inbox/<file>.json
  Supported payloads:
    {"type":"research","items":[{"title","url","source_type","published_at":"YYYY-MM-DD","pillar","summary","why_it_matters","evidence_level":"primary|reputable|community|unverified","claims"}]}
    {"type":"drafts","drafts":[{"kind":"original|thread","pillar","format","title","text" | "tweets":[2..7 strings],"source_refs":["https://..."],"claim_notes","experiment"}]}
    {"type":"replies","replies":[{"target_tweet_id":"<numeric id>","target_author":"handle","target_url":"https://x.com/.../status/<id>","text","pillar","claim_notes","source_refs"}]}
    {"type":"opportunities","items":[{"tweet_id","author_handle","author_name","tweet_url","tweet_text","tweet_created_at","conversation_context","why_relevant","pillar"}]}
    {"type":"people","items":[{"handle","name","bio","focus","follower_count","relevance","relation","notes","url"}]}
    {"type":"learnings","items":[{"area":"performance|research|process|account|writing_style|strategy","text","evidence"}]}
    {"type":"plan","strategy":{"week_start":"YYYY-MM-DD","positioning","posting_frequency","themes":[],"notes"},"calendar":[{"date":"YYYY-MM-DD","scheduled_time":"HH:MM","slot":"main","pillar","format","topic","notes"}],"experiments":[{"id","week_start","name","hypothesis","variable","variants":[],"metric","status":"planned|running|completed|abandoned","result","decision"}]}
    {"type":"editor_review","reviews":[{"post_id","verdict":"pass|revise|reject","notes","tweets":["optional edited parts"]}]}
  Valid pillars: ${PILLARS.join(', ')}
  Valid formats: ${FORMATS.join(', ')}
  Ingest validates everything (URLs, enum values, 280-weighted-char limit, duplicates, daily caps) and returns JSON with errors/warnings — read it and fix rejected items if sensible.
- You may only write files under state/inbox/ and run "node scripts/x.mjs ...". Do NOT edit code, config/control.json, .env, or memory/*.md (memory is rendered from SQLite).
- NEVER publish, schedule, approve, or edit control state. The deterministic publisher enforces editor pass + human approval and only the human approves/schedules (or explicitly enables autopublish for editor-passed originals).
- NEVER automate likes, follows, reposts, DMs, or profile edits. No engagement bait, hashtag piles, fabricated metrics/news/quotes/sources, or invented personal experiences. First person only for things actually built or done, backed by memory/PROJECTS.md.
- Time budget: about ${minutes} minutes. Prefer a few high-quality, verified items over volume. Finish with a concise summary of what you ingested, what you rejected, and what needs a human.`;

const TASK_PROMPTS = {
  'monitor:monitor_metrics': `TASK — Monitor & analytics (x-analytics)
The phase runner has already refreshed the profile/post metrics snapshot and mentions (see PHASE CONTEXT). Now interpret them:
1. Run "node scripts/x.mjs status" and read memory/ACCOUNT_CONTEXT.md, memory/PERFORMANCE_LEARNINGS.md, memory/CONTENT_HISTORY.md. Identify new mentions, replies or notable post-level metrics. Treat tiny-sample differences as observations, never as proof; never invent missing metrics (mark them unavailable).
2. For mentions or discovered conversations where a technical reply would add real value, save an "opportunities" payload. Only if you can write a specific, useful reply (<280 weighted chars, no self-promo unless directly relevant) also save a "replies" payload — at most 3 reply drafts in this phase. The editor and a human must review them before posting.
3. Save 0-3 genuinely new "learnings" (area performance/research/process/account) with concrete evidence. Check PERFORMANCE_LEARNINGS.md so you do not repeat existing ones.
Ingest your payloads and report what changed since the last run.`,

  'research:research': `TASK — Research (x-researcher)
Read memory/RESEARCH_MEMORY.md, memory/ACCOUNT_CONTEXT.md, memory/CONTENT_STRATEGY.md and memory/WRITING_STYLE.md.
Research current, high-signal developments (prefer the last 14 days) across the content pillars: official docs/changelogs, GitHub projects, papers, reputable publications and X conversations. Use the browser CLI (search/tweet/user/profile). Open the primary source URL when possible (webfetch is available) so claims are accurate.
Save 6-12 "research" items. Each needs a real title, URL, source_type (docs|github|paper|article|tweet|other), published_at if known, pillar (or omit), summary, why_it_matters, evidence_level (primary for official docs/repos/papers, reputable for established publications, community for posts, unverified when unsure) and claims. Never invent dates, numbers or findings; skip anything you cannot verify. Do not re-save URLs already in RESEARCH_MEMORY.md.
Ingest the payload and summarize the strongest 3 findings.`,

  'content:plan': `TASK — Plan the week (x-strategist)
Read memory/ACCOUNT_CONTEXT.md, memory/CONTENT_STRATEGY.md, memory/WRITING_STYLE.md, memory/RESEARCH_MEMORY.md, memory/CONTENT_HISTORY.md, memory/PERFORMANCE_LEARNINGS.md and reports/ (latest audit + weekly report if present). Check the existing calendar with "node scripts/x.mjs memory show strategy" and current drafts with "node scripts/x.mjs drafts".
Save one "plan" payload for the week starting ${'${WEEK_START}'}:
- strategy: week_start, positioning (from ACCOUNT_CONTEXT), posting_frequency (respect observed recommendation + daily caps: at most 1 original post/day and 1 thread/week), themes (2-4 concrete themes tied to pillars + research findings), notes.
- calendar: 5-7 entries over the next 7 days (do not duplicate existing upcoming calendar entries). Each: date, scheduled_time "HH:MM" (IST), slot (e.g. main), pillar, format (valid enum), topic (specific, not generic), notes. Keep at least one experiment-driven slot.
- experiments: 2-3 max, one variable each (format, topic, hook, posting time, thread structure, educational vs opinion), with hypothesis, variable, variants, metric, status "planned" or "running". Compare against the audit baseline.
Ingest and summarize the plan. Do not write full posts in this step.`,

  'content:write': `TASK — Write original posts/threads (x-writer)
Read memory/WRITING_STYLE.md, memory/ACCOUNT_CONTEXT.md, memory/CONTENT_STRATEGY.md (calendar + experiments), memory/RESEARCH_MEMORY.md, memory/PROJECTS.md, memory/CONTENT_HISTORY.md, and the latest drafts/status via "node scripts/x.mjs drafts".
Pick the next 1-2 due ideas from the calendar that have no draft yet (or need replacement). Write ORIGINAL technical content in the account's real voice:
- One strong idea per post; open with the concrete finding, number, failure or claim — no throat-clearing, no generic AI filler, no engagement bait, no hashtag piles, no copied text, no invented experiences or results.
- Use only claims supported by RESEARCH_MEMORY.md sources or verified PROJECTS.md facts; list the URLs in source_refs and mark anything uncertain in claim_notes. First person only for what the user actually built/did.
- Single post <= 280 weighted chars (URLs=23, emoji/CJK=2). Threads (2-7 parts) only when one post cannot carry the idea; each part must earn its place.
- Link at most sparingly; reference the calendar experiment in "experiment" when the draft is part of one.
Save a "drafts" payload (kind original|thread, pillar, format, title, text or tweets[], source_refs, claim_notes, experiment) and ingest it. Ingest enforces dedupe and daily caps. Report which calendar ideas are now drafted.`,

  'content:edit': `TASK — Edit drafts (x-editor)
Run "node scripts/x.mjs drafts" and read every post with status draft, needs_revision or ready. Read memory/WRITING_STYLE.md, memory/ACCOUNT_CONTEXT.md, memory/CONTENT_HISTORY.md, memory/PERFORMANCE_LEARNINGS.md.
For each post review: factual accuracy against source_refs/claim_notes (check the cited URLs when a claim is specific), voice match, specificity, originality vs CONTENT_HISTORY/RESEARCH_MEMORY, clarity, no bait/filler/hashtag piles, thread flow and per-part length, no fabricated personal experience or metrics. Tighten wording yourself if needed.
Save an "editor_review" payload: reviews[] with post_id, verdict:
- "pass": exact text is publish-ready (you may include edited "tweets" only if you also keep it pass-ready);
- "revise": concrete notes for the writer (required);
- "reject": off-brief/unsupported/duplicate (notes required; never use reject for a draft you can fix with edits).
Passing sets status to ready; it does NOT approve or schedule. Approve/reject only what you actually reviewed. Ingest and report the verdicts.`,

  'engage:engage': `TASK — Find conversations & draft replies (x-engagement)
Read memory/NETWORKING_MEMORY.md, memory/ACCOUNT_CONTEXT.md, memory/CONTENT_STRATEGY.md, memory/RESEARCH_MEMORY.md. Run "node scripts/x.mjs drafts" to see existing reply drafts.
Discover recent (prefer last 48 hours) relevant conversations on X in the pillars using search/tweet/user. Prefer engineers, builders and researchers discussing concrete technical problems; skip politics, fights, pile-ons, giveaway/engagement-bait threads. Never automate likes, follows, reposts or DMs.
Save an "opportunities" payload for 6-15 promising tweets (tweet_id, author_handle, author_name, tweet_url, tweet_text, tweet_created_at, conversation_context, why_relevant, pillar).
Then, for the 3-6 where you can add something specific and technical (a concrete insight, counter-example, experience from verified memory, or a useful source), save a "replies" payload: target_tweet_id, target_author, text (<=280 weighted chars, conversational, no "great post", no link unless directly relevant, no fabricated experience), pillar, claim_notes, source_refs. Max 10 reply drafts/day/author limit 1 enforced by ingest; prefer fewer, stronger replies. Ingest both payloads. Replies are drafts only — the editor and a human approve them.`,

  'engage:edit_replies': `TASK — Editor pass on new reply drafts (x-editor)
Run "node scripts/x.mjs drafts". The engagement agent just added reply drafts (kind "reply"). Review all posts with status draft or needs_revision — especially the new replies.
For replies check: does it actually add value to that conversation, is it specific and accurate, tone fits the account, under 280 weighted chars, no generic praise, no bait, no unverifiable claims, no self-promo unless directly relevant. You may tighten the text.
Save an "editor_review" payload with post_id, verdict (pass|revise|reject), notes, and optional edited tweets (array with one element for replies — keep target_tweet_id/author untouched). Passing makes a reply "ready"; it still requires explicit human approval with --by. Ingest and report.`,

  'engage:network': `TASK — Networking memory (x-networking)
Read memory/NETWORKING_MEMORY.md, memory/ACCOUNT_CONTEXT.md and the latest drafts/opportunities in memory (rendered from SQLite). Review the authors and accounts encountered today from the search/tweet results visible in memory/NETWORKING_MEMORY.md or via the browser CLI (user/profile). Focus on people whose audience or work is genuinely relevant to building AI agents, developer tools and open-source AI.
Save a "people" payload for 3-8 accounts worth remembering: handle (no @), name, bio, focus, follower_count only if actually shown, relevance, relation ("discovered"|"replied_to"|"mentioned_us"|"followed_by" etc.), notes, url. Do not mass-follow, DM or scrape follower lists. Optionally add 1-2 process learnings about which communities respond.
Ingest and report.`,

  'publish:publish_summary': `TASK — Publishing summary & queue handoff (x-manager)
The phase runner already executed the deterministic "publish-due" step before this prompt; its counts are in PHASE CONTEXT. You must NOT publish, approve, schedule or change control yourself.
1. Run "node scripts/x.mjs status" and "node scripts/x.mjs drafts" (and "node scripts/x.mjs runs --limit 5"). Read memory/ACCOUNT_CONTEXT.md.
2. Explain concisely: what was attempted/published/blocked/uncertain; which approved items are waiting for a future schedule; which "ready" originals/threads/replies are waiting for human approval (include post ids and one-line text previews); any "uncertain" posts that need manual verification on X (never say they were published unless status is published).
3. Record 1 process learning only if today's run revealed something reusable (payload type learnings, area process).
Your final message is the handoff note for the human operator.`,

  'review:review': `TASK — Weekly evaluation (x-analytics)
The phase runner refreshed metrics and, on Sundays, wrote the weekly report (see PHASE CONTEXT for the path). Run "node scripts/x.mjs status" and "node scripts/x.mjs drafts", then read memory/PERFORMANCE_LEARNINGS.md, memory/CONTENT_HISTORY.md, memory/CONTENT_STRATEGY.md and reports/weekly-*.md (latest).
Evaluate performance vs the audit baseline with statistical honesty: with a tiny account, differences are hypotheses, not conclusions; never invent unavailable metrics (account-level analytics is Premium-gated; link clicks/bookmarks are not exposed).
Save:
- a "learnings" payload with 2-5 concrete lessons (area performance/strategy) each citing the numbers or noting unavailability;
- a "plan" payload containing ONLY "experiments": 2-3 experiments for next week (id optional, week_start next Monday, name, hypothesis, variable, variants, metric, status planned|running|completed|abandoned, result/decision when closing this week's). Change one variable at a time.
Ingest and report what you would keep, change or stop.`,

  'review:review_summary': `TASK — Daily wrap-up & memory check (x-manager)
Run "node scripts/x.mjs status", "node scripts/x.mjs runs --limit 12" and "node scripts/x.mjs drafts". Read memory/ACCOUNT_CONTEXT.md and the latest reports/.
Check the day's state: what was published today, what is waiting on the human (ready for approval, approved but unscheduled, uncertain needing resolution), whether any phase failed or hit caps, whether consent/autopublish state is as expected (you cannot change it). Record 0-1 process learning if something about the workflow should change.
Do not publish or modify control. End with a short operator handoff note: what needs a human before tomorrow's run.`,
};

const DAY_MS = 86400000;

function addDaysIso(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + n);
  return new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
}

export function buildTaskPrompt({ agent, phase, task, handle, today, minutes, extra = null }) {
  const key = `${phase}:${task}`;
  const specific = TASK_PROMPTS[key];
  if (!specific) throw new GrowthError(`No prompt defined for ${key}`, 'BAD_PHASE');
  const weekStart = weekStartOf(today);
  const nextMonday = addDaysIso(weekStart, 7);
  const body = specific.replace('${WEEK_START}', weekStart).replace('${NEXT_MONDAY}', nextMonday);
  return [
    COMMON_PROMPT({ handle, today, minutes }),
    '',
    '---',
    body,
    '',
    extra ? `PHASE CONTEXT (from the phase runner)\n${extra}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------------------------------------------------------------------------
// Phase lock / checkpoints
// ---------------------------------------------------------------------------

function phaseLockFile() {
  return path.join(P.locks, 'phase.lock');
}

export function acquirePhaseLock(phase, timeoutMinutes) {
  ensureDirs();
  const file = phaseLockFile();
  const staleMs = (Math.max(30, Number(timeoutMinutes) || 30) + 10) * 60000;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, phase, at: nowIso() }));
      fs.closeSync(fd);
      return () => {
        try {
          fs.unlinkSync(file);
        } catch {
          /* already gone */
        }
      };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      try {
        const st = fs.statSync(file);
        if (Date.now() - st.mtimeMs > staleMs) {
          fs.unlinkSync(file);
          continue;
        }
      } catch {
        continue;
      }
      return null;
    }
  }
  return null;
}

export function isTaskDone(db, phase, today, task) {
  return Boolean(db.prepare('SELECT 1 AS x FROM checkpoints WHERE job = ? AND cursor = ?').get(`phase:${phase}`, `${today}:${task.agent}:${task.task}`));
}

export function isPhaseDone(db, phase, today) {
  return Boolean(db.prepare('SELECT 1 AS x FROM checkpoints WHERE job = ? AND cursor = ?').get(`phase:${phase}`, `${today}:done`));
}

function logPhase(entry) {
  appendLog(P.logs + path.sep + 'phases.log', JSON.stringify({ at: nowIso(), ...entry }));
}

// ---------------------------------------------------------------------------
// OpenCode process runner
// ---------------------------------------------------------------------------

function killTree(child) {
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      child.kill('SIGKILL');
    }
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }
}

/**
 * Run one OpenCode agent non-interactively with a hard timeout and emergency-stop polling.
 * Never throws; returns a structured result. Output is stored in state/logs/.
 */
export function runOpenCode({ agent, prompt, timeoutMs = 15 * 60000, cwd = P.root, now = new Date() } = {}) {
  const cfg = opencodeConfig();
  const stamp = nowIso().replace(/[:.]/g, '-');
  const logFile = path.join(P.logs, `opencode-${stamp}-${agent}-${randomToken(2)}.log`);
  fs.mkdirSync(P.logs, { recursive: true });
  const started = Date.now();
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let stopped = false;
    let settled = false;
    let child;
    try {
      child = spawn(cfg.bin, ['run', '--agent', agent, prompt], {
        cwd,
        env: { ...process.env, X_GROWTH_PHASE_AGENT: agent },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      resolve({ ok: false, exitCode: null, timedOut: false, stopped: false, output: '', stderr: String(err.message), error: `spawn failed: ${err.message}`, ms: 0, logFile: null });
      return;
    }
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      clearInterval(stopTimer);
      try {
        fs.writeFileSync(
          logFile,
          `# agent: ${agent}\n# started: ${new Date(started).toISOString()}\n# timeoutMs: ${timeoutMs}\n# exitCode: ${result.exitCode}\n# timedOut: ${result.timedOut}\n# stopped: ${result.stopped}\n\n--- PROMPT ---\n${prompt}\n\n--- STDOUT ---\n${stdout}\n\n--- STDERR ---\n${stderr}\n`
        );
      } catch {
        /* logging must not crash the runner */
      }
      resolve({ ...result, ms: Date.now() - started, logFile });
    };
    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, Math.max(30000, Number(timeoutMs) || 15 * 60000));
    const stopTimer = setInterval(() => {
      try {
        if (isStopped().stopped) {
          stopped = true;
          killTree(child);
        }
      } catch {
        /* ignore */
      }
    }, 2000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      stdout += d;
      if (stdout.length > 2_000_000) stdout = stdout.slice(-1_000_000);
    });
    child.stderr.on('data', (d) => {
      stderr += d;
      if (stderr.length > 400_000) stderr = stderr.slice(-200_000);
    });
    child.on('error', (err) => {
      finish({ ok: false, exitCode: null, timedOut, stopped, output: stdout, stderr, error: `Could not start OpenCode (${cfg.bin}): ${err.message}` });
    });
    child.on('close', (code) => {
      const ok = !timedOut && !stopped && code === 0;
      finish({
        ok,
        exitCode: code,
        timedOut,
        stopped,
        output: stdout,
        stderr,
        error: ok ? null : timedOut ? `OpenCode run timed out after ${Math.round(timeoutMs / 60000)} minute(s) and was terminated.` : stopped ? 'Emergency stop active: run terminated.' : `OpenCode exited with code ${code}.`,
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Preflight / health
// ---------------------------------------------------------------------------

export function runPreflight({ now = new Date() } = {}) {
  const cfgO = opencodeConfig();
  const cfgB = browserConfig();
  const stop = isStopped();
  const ctrl = loadControl();
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });
  add('node', Number(process.versions.node.split('.')[0]) >= 22, `Node ${process.versions.node} (needs >= 22.5 for node:sqlite)`);
  add('opencode', fs.existsSync(cfgO.bin) || cfgO.bin === 'opencode', cfgO.bin);
  add('browser_harness', fs.existsSync(cfgB.harness), cfgB.harness);
  add('browser_script', fs.existsSync(cfgB.script), cfgB.script);
  add('inbox_dir', fs.existsSync(P.inbox), P.inbox);
  add('not_stopped', !stop.stopped && !ctrl.paused, stop.stopped ? stop.reason : 'not paused');
  add('consent', Boolean(ctrl.consent?.granted), ctrl.consent?.granted ? `granted by ${ctrl.consent.granted_by}` : 'no recorded consent (run "node scripts/x.mjs consent grant --yes --by <name>")');
  add('autopublish_off', ctrl.autopublish === false, ctrl.autopublish ? 'AUTOPUBLISH IS ON' : 'off (supervised)');
  let dbOk = false;
  let counts = null;
  try {
    const db = getDb();
    counts = {};
    for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM posts GROUP BY status').all()) counts[r.status] = r.n;
    dbOk = true;
  } catch (err) {
    add('sqlite', false, err.message);
  }
  if (dbOk) add('sqlite', true, JSON.stringify(counts || {}));
  const agentsDir = path.join(P.root, '.opencode', 'agents');
  const missingAgents = AGENT_NAMES.filter((a) => !fs.existsSync(path.join(agentsDir, `${a}.md`)));
  add('agents', missingAgents.length === 0, missingAgents.length ? `missing: ${missingAgents.join(', ')}` : '8 agent definitions present');
  const required = checks.filter((c) => ['node', 'opencode', 'browser_harness', 'browser_script', 'sqlite', 'agents'].includes(c.name));
  const ready = checks.filter((c) => ['node', 'opencode', 'browser_harness', 'browser_script', 'sqlite', 'agents', 'consent', 'not_stopped'].includes(c.name));
  return { at: nowIso(), today: todayIst(now), ok: required.every((c) => c.ok), ready_to_run: ready.every((c) => c.ok), controls: { stopped: stop.stopped, stop_reason: stop.reason, paused: Boolean(ctrl.paused), consent_granted: Boolean(ctrl.consent?.granted), consent_by: ctrl.consent?.granted_by || null, autopublish: Boolean(ctrl.autopublish) }, checks };
}

// ---------------------------------------------------------------------------
// Phase runner
// ---------------------------------------------------------------------------

function publicPreSummary(pre) {
  return pre.map((p) => ({ ...p, results: undefined }));
}

/**
 * Run one scheduled phase. Bounded by phase timeout, daily run cap, checkpoints and locks.
 * Options are injectable for tests: browser, runner, now, force, print.
 */
export async function runPhase(
  phase,
  { print = false, force = false, now = new Date(), browser = null, runner = runOpenCode, log = console.log, settleMs = 3000, verifyAttempts = 3 } = {}
) {
  ensureDirs();
  if (!PHASES.includes(phase)) throw new GrowthError(`Unknown phase: ${phase}. Use one of: ${PHASES.join(', ')}`, 'BAD_PHASE');
  const ctrl = loadControl();
  const sched = phaseSchedule(phase);
  const today = todayIst(now);
  const handle = ctrl.handle;
  const tasks = PHASE_PIPELINES[phase];
  const totalMinutes = sched.timeout_minutes;

  if (print) {
    const out = tasks.map((t) => ({
      agent: t.agent,
      task: t.task,
      minutes: t.minutes,
      prompt: buildTaskPrompt({ agent: t.agent, phase, task: t.task, handle, today, minutes: t.minutes, extra: phase === 'publish' || phase === 'monitor' || phase === 'review' ? '(generated at runtime by the runner)' : null }),
    }));
    log(`Phase ${phase}: ${tasks.length} agent run(s), phase timeout ${totalMinutes} min, scheduled at ${sched.at} for ${sched.minutes} min.`);
    for (const t of out) log(`  - ${t.agent} (${t.task}), up to ${t.minutes} min\n`);
    if (process.env.X_GROWTH_PRINT_PROMPTS !== '0') for (const t of out) log(`----- ${t.agent} prompt -----\n${t.prompt}\n`);
    return { phase, today, print: true, tasks: out.map(({ prompt, ...rest }) => rest) };
  }

  const release = acquirePhaseLock(phase, totalMinutes);
  if (!release) {
    log(`Phase ${phase} skipped: another phase is still running (state/locks/phase.lock).`);
    logAction({ actor: 'scheduler', action: 'phase_skipped_busy', target: phase, status: 'skipped', detail: 'phase lock held' });
    logPhase({ phase, status: 'skipped', reason: 'busy' });
    return { phase, today, status: 'skipped', reason: 'busy', tasks: [], pre: [] };
  }

  const db = getDb();
  const startedMs = Date.now();
  const deadline = startedMs + totalMinutes * 60000;
  const summary = { phase, today, started_at: nowIso(), status: 'done', pre: [], tasks: [], skipped: [], reason: null, count_mismatch: false };
  let extra = null;

  try {
    const stop = isStopped();
    if (stop.stopped) {
      summary.status = 'blocked';
      summary.reason = `stopped: ${stop.reason}`;
      logAction({ actor: 'scheduler', action: 'phase_blocked', target: phase, status: 'blocked', detail: truncate(summary.reason, 300) });
      log(`Phase ${phase} blocked: ${summary.reason}`);
      logPhase(summary);
      return summary;
    }
    if (!ctrl.consent?.granted) {
      summary.status = 'blocked';
      summary.reason = 'no recorded consent for browser automation';
      logAction({ actor: 'scheduler', action: 'phase_blocked', target: phase, status: 'blocked', detail: summary.reason });
      log(`Phase ${phase} blocked: no recorded consent. Run: node scripts/x.mjs consent grant --yes --by "<name>"`);
      logPhase(summary);
      return summary;
    }

    // Publish phase: the deterministic due-publisher runs on EVERY invocation (including the
    // 15-minute repeats) so any approved + due item is published in its due window.
    if (phase === 'publish') {
      try {
        const pub = await publishDue({ browser: browser || undefined, now, log, settleMs, verifyAttempts });
        summary.pre.push({
          step: 'publish_due',
          due: pub.due,
          published: pub.published,
          uncertain: pub.uncertain,
          blocked: pub.blocked,
          failed: pub.failed,
          recovered: pub.recovered,
          results: pub.results.map((r) => ({ postId: r.postId, ok: r.ok, published: r.published, uncertain: r.uncertain, blocked: r.blocked, url: r.url || null, error: r.error || null })),
        });
        extra = `publish-due: due=${pub.due} published=${pub.published} uncertain=${pub.uncertain} blocked=${pub.blocked} failed=${pub.failed} recovered=${pub.recovered.length}. Results: ${JSON.stringify(summary.pre[0].results)}`;
      } catch (err) {
        summary.pre.push({ step: 'publish_due', error: err.message, code: err.code || 'ERROR' });
        extra = `publish-due failed: ${err.code || 'ERROR'}: ${err.message}`;
        logAction({ actor: 'scheduler', action: 'phase_prestep_failed', target: phase, status: 'failed', detail: truncate(`${err.code || 'ERROR'}: ${err.message}`, 300) });
      }
      const allDone = !force && tasks.every((t) => isTaskDone(db, phase, today, t));
      if (allDone) {
        summary.status = 'done';
        summary.reason = 'summary agent already ran today; due-publish check still ran';
        log(`Phase publish: due-check ran (${summary.pre[0] ? `due=${summary.pre[0].due ?? '?'} published=${summary.pre[0].published ?? 0}` : 'error'}); summary agent already done today.`);
        logPhase(summary);
        return summary;
      }
    } else if (!force && tasks.every((t) => isTaskDone(db, phase, today, t))) {
      summary.status = 'skipped';
      summary.reason = 'already completed today';
      log(`Phase ${phase} skipped: already completed today (${today}). Use --force to run again.`);
      logAction({ actor: 'scheduler', action: 'phase_skipped_done', target: phase, status: 'skipped', detail: `already completed ${today}` });
      logPhase(summary);
      return summary;
    }

    // Deterministic analytics pre-steps (monitor + review).
    if (phase === 'monitor') {
      try {
        const r = await refreshMetrics({ browser: browser || undefined, maxPosts: 8, includeMentions: true, log: () => {}, now });
        summary.pre.push({ step: 'refresh_metrics', followers: r.followers, posts_refreshed: r.posts_refreshed, analytics_available: r.analytics_available, analytics_unavailable: r.analytics_unavailable, mentions_count: r.mentions_count, mentions_new: r.mentions_new });
        extra = `metrics refresh: ${JSON.stringify(summary.pre[0])}`;
      } catch (err) {
        summary.pre.push({ step: 'refresh_metrics', error: err.message, code: err.code || 'ERROR' });
        extra = `metrics refresh failed: ${err.code || 'ERROR'}: ${err.message}`;
        logAction({ actor: 'scheduler', action: 'phase_prestep_failed', target: phase, status: 'failed', detail: truncate(`${err.code || 'ERROR'}: ${err.message}`, 300) });
      }
    }
    if (phase === 'review') {
      try {
        const r = await refreshMetrics({ browser: browser || undefined, maxPosts: 12, includeMentions: true, log: () => {}, now });
        summary.pre.push({ step: 'refresh_metrics', followers: r.followers, posts_refreshed: r.posts_refreshed, analytics_available: r.analytics_available, analytics_unavailable: r.analytics_unavailable, mentions_count: r.mentions_count });
        extra = `metrics refresh: ${JSON.stringify(summary.pre[0])}`;
      } catch (err) {
        summary.pre.push({ step: 'refresh_metrics', error: err.message, code: err.code || 'ERROR' });
        extra = `metrics refresh failed: ${err.code || 'ERROR'}: ${err.message}`;
      }
      if (isSunday(today)) {
        try {
          const r = writeWeeklyReport(weekStartOf(today), { log: () => {} });
          summary.pre.push({ step: 'weekly_report', path: path.relative(P.root, r.path) });
          extra += `\nweekly report written: ${path.relative(P.root, r.path)}`;
        } catch (err) {
          summary.pre.push({ step: 'weekly_report', error: err.message });
          extra += `\nweekly report failed: ${err.message}`;
        }
      }
    }

    let stoppedDuringRun = false;
    for (const t of tasks) {
      if (!force && isTaskDone(db, phase, today, t)) {
        summary.skipped.push({ agent: t.agent, task: t.task, reason: 'done earlier today' });
        continue;
      }
      if (tokenStopped()) {
        stoppedDuringRun = true;
        summary.skipped.push({ agent: t.agent, task: t.task, reason: 'emergency stop became active' });
        break;
      }
      const remainingMs = deadline - Date.now();
      if (remainingMs < 45000) {
        summary.skipped.push({ agent: t.agent, task: t.task, reason: 'phase time budget exhausted' });
        summary.reason = summary.reason || 'phase time budget exhausted';
        break;
      }
      const lim = ctrl.limits || {};
      const used = countRunsToday({ withAgentOnly: true });
      if (used >= Number(lim.max_agent_runs_per_day ?? 14)) {
        summary.skipped.push({ agent: t.agent, task: t.task, reason: `daily agent run cap reached (${used}/${lim.max_agent_runs_per_day})` });
        summary.reason = summary.reason || 'daily agent run cap reached';
        break;
      }
      const budgetMin = Math.max(1, Math.min(Number(t.minutes) || 10, Math.floor(remainingMs / 60000)));
      const timeoutMs = budgetMin * 60000;
      const prompt = buildTaskPrompt({ agent: t.agent, phase, task: t.task, handle, today, minutes: budgetMin, extra });
      const runId = `run-${today}-${phase}-${t.agent}-${randomToken(3)}`;
      const rowId = insertRun({ runId, phase, agent: t.agent, startedAt: nowIso(), status: 'running', meta: { task: t.task, timeout_minutes: budgetMin } });
      log(`[${phase}] ${t.agent} (${t.task}) starting; timeout ${budgetMin}m, run ${runId}`);
      let res;
      try {
        res = await runner({ agent: t.agent, prompt, timeoutMs, cwd: P.root });
      } catch (err) {
        res = { ok: false, exitCode: null, timedOut: false, stopped: false, output: '', stderr: String(err.message), error: err.message, ms: 0, logFile: null };
      }
      const status = res.ok ? 'success' : res.stopped ? 'stopped' : res.timedOut ? 'timeout' : 'failed';
      finishRun(rowId, {
        status,
        exitCode: res.exitCode ?? null,
        summary: truncate(res.output || '', 2000),
        error: res.ok ? null : truncate(res.error || res.stderr || 'agent run failed', 800),
      });
      logAction({
        actor: t.agent,
        action: 'agent_run',
        target: phase,
        status: res.ok ? 'success' : status === 'timeout' ? 'failed' : status,
        detail: `task=${t.task} run=${runId} exit=${res.exitCode ?? 'null'} timedOut=${Boolean(res.timedOut)} ms=${res.ms ?? 0}${res.logFile ? ` log=${path.relative(P.root, res.logFile)}` : ''}`,
      });
      summary.tasks.push({ agent: t.agent, task: t.task, ok: Boolean(res.ok), status, exitCode: res.exitCode ?? null, timedOut: Boolean(res.timedOut), stopped: Boolean(res.stopped), ms: res.ms || 0, runId, logFile: res.logFile ? path.relative(P.root, res.logFile) : null, error: res.ok ? null : truncate(res.error || res.stderr || '', 300) });
      log(`[${phase}] ${t.agent} finished: ${status}${res.ok ? '' : ` — ${truncate(res.error || '', 140)}`}`);
      if (res.ok) setCheckpoint(`phase:${phase}`, `${today}:${t.agent}:${t.task}`);
      if (res.stopped || tokenStopped()) {
        stoppedDuringRun = true;
        break;
      }
      if (!res.ok) {
        // A failed/timed-out run is retried on the next scheduled repeat (bounded by the daily run cap).
        break;
      }
      if (budgetMin < t.minutes) {
        // Phase budget was shorter than planned; stop cleanly and let the next repeat continue.
        summary.reason = 'phase time budget limited this run';
        break;
      }
      await sleep(500);
    }

    const allDoneNow = tasks.every((t) => isTaskDone(db, phase, today, t));
    if (allDoneNow) {
      const prev = isPhaseDone(db, phase, today);
      setCheckpoint(`phase:${phase}`, `${today}:done`);
      summary.status = 'done';
      summary.reason = summary.reason || null;
      logAction({ actor: 'scheduler', action: 'phase_complete', target: phase, status: 'success', detail: `today=${today} runs=${summary.tasks.length} first_completion=${!prev}` });
      log(`Phase ${phase} complete for ${today} (${summary.tasks.length} agent run(s) this invocation).`);
    } else if (stoppedDuringRun || tokenStopped()) {
      summary.status = 'stopped';
      summary.reason = 'emergency stop became active';
      logAction({ actor: 'scheduler', action: 'phase_stopped', target: phase, status: 'stopped', detail: summary.reason });
    } else if (summary.reason) {
      summary.status = 'partial';
      logAction({ actor: 'scheduler', action: 'phase_incomplete', target: phase, status: 'partial', detail: summary.reason });
      log(`Phase ${phase} incomplete: ${summary.reason}. The next scheduled repeat will resume from checkpoints.`);
    } else {
      summary.status = 'partial';
      const why = 'one or more agent runs failed or were skipped';
      summary.reason = why;
      logAction({ actor: 'scheduler', action: 'phase_incomplete', target: phase, status: 'failed', detail: why });
      log(`Phase ${phase} incomplete: ${why}. The next repeat will retry the failed step (daily caps apply).`);
    }
    try {
      renderMemory(db);
    } catch {
      /* best effort */
    }
    logPhase({ ...summary, pre: publicPreSummary(summary.pre) });
    return summary;
  } finally {
    release();
  }
}

function tokenStopped() {
  try {
    return isStopped().stopped;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Windows Task Scheduler
// ---------------------------------------------------------------------------

const DURATION = '05:00'; // 5-hour daily workflow window

function schtasks(args) {
  const r = spawnSync('schtasks', args, { encoding: 'utf8', windowsHide: true });
  return { ok: r.status === 0, status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? r.error.message : null };
}

export function taskCommand(phase) {
  return `"${process.execPath}" "${path.join(P.root, 'scripts', 'x.mjs')}" phase ${phase}`;
}

function installedMetaFile() {
  return path.join(P.scheduler, 'installed.json');
}

export function readInstalledMeta() {
  try {
    return JSON.parse(fs.readFileSync(installedMetaFile(), 'utf8'));
  } catch {
    return { installed: false, tasks: [] };
  }
}

function writeInstalledMeta(meta) {
  ensureDirs();
  fs.writeFileSync(installedMetaFile(), JSON.stringify(meta, null, 2) + '\n');
}

export function parseTaskQuery(stdout) {
  const info = {};
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const m = line.match(/^([^:]+?):\s*(.*)$/);
    if (!m) continue;
    const k = m[1].trim();
    const v = m[2].trim();
    if (k === 'TaskName') info.name = v.replace(/^\\/, '');
    else if (k === 'Status') info.status = v;
    else if (k === 'Scheduled Task State') info.state = v;
    else if (k === 'Next Run Time') info.next_run = v;
    else if (k === 'Last Run Time') info.last_run = v;
    else if (k === 'Last Result') info.last_result = v;
    else if (k === 'Task To Run') info.command = v;
    else if (k === 'Start Time') info.start_time = v;
  }
  return info;
}

export function queryTask(name) {
  const r = schtasks(['/Query', '/TN', name, '/FO', 'LIST', '/V']);
  if (!r.ok) return { installed: false, name, error: (r.stderr || r.stdout || r.error || 'not found').trim() };
  return { installed: true, name, ...parseTaskQuery(r.stdout) };
}

/** Install/refresh all phase tasks. Each runs daily at its IST time and repeats every N minutes for 5 hours. */
export function installSchedule({ dryRun = false, log = console.log } = {}) {
  ensureDirs();
  const ctrl = loadControl();
  const s = ctrl.schedule;
  const repetition = Math.max(1, Number(s.repetition_minutes) || 15);
  const results = [];
  const records = [];
  for (const p of s.phases) {
    const cmd = taskCommand(p.phase);
    const args = ['/Create', '/TN', p.task, '/TR', cmd, '/SC', 'DAILY', '/ST', p.at, '/RI', String(repetition), '/DU', DURATION, '/RL', 'LIMITED', '/F'];
    records.push({ name: p.task, phase: p.phase, at: p.at, minutes: p.minutes, repetition_minutes: repetition, duration: DURATION, command: cmd });
    if (dryRun) {
      results.push({ name: p.task, ok: true, dryRun: true, args });
      log(`[dry-run] schtasks ${args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}`);
      continue;
    }
    const r = schtasks(args);
    results.push({ name: p.task, ok: r.ok, stdout: r.stdout.trim(), stderr: r.stderr.trim() || r.error || null });
    log(`${r.ok ? 'Installed' : 'FAILED to install'} ${p.task}: daily ${p.at} IST, repeats every ${repetition}m for ${DURATION} (${r.ok ? 'ok' : r.stderr || r.error})`);
  }
  const allOk = results.every((r) => r.ok);
  if (!dryRun && allOk) {
    writeInstalledMeta({ installed: true, installed_at: nowIso(), repetition_minutes: repetition, duration: DURATION, disabled_by_stop: false, tasks: records });
    logAction({ actor: 'operator', action: 'schedule_installed', target: null, status: 'success', detail: records.map((r) => `${r.name}@${r.at}`).join(', ') });
  }
  return { ok: allOk, dryRun: Boolean(dryRun), results, tasks: records };
}

export function removeSchedule({ log = console.log } = {}) {
  ensureDirs();
  const ctrl = loadControl();
  const results = [];
  for (const p of ctrl.schedule.phases) {
    const r = schtasks(['/Delete', '/TN', p.task, '/F']);
    const existed = r.ok || !/cannot find|does not exist/i.test(r.stderr || r.stdout || '');
    results.push({ name: p.task, ok: r.ok || !existed, existed: r.ok, stdout: r.stdout.trim(), stderr: r.stderr.trim() || r.error || null });
    log(`${r.ok ? 'Removed' : existed ? 'FAILED to remove' : 'Not installed'} ${p.task}`);
  }
  const meta = readInstalledMeta();
  writeInstalledMeta({ ...meta, installed: false, removed_at: nowIso(), disabled_by_stop: false });
  logAction({ actor: 'operator', action: 'schedule_removed', target: null, status: results.every((r) => r.ok) ? 'success' : 'partial', detail: results.map((r) => `${r.name}:${r.ok ? 'removed' : 'error'}`).join(', ') });
  return { ok: results.every((r) => r.ok), results };
}

function setTasksEnabled(enabled, { log = console.log } = {}) {
  const ctrl = loadControl();
  const results = [];
  for (const p of ctrl.schedule.phases) {
    const r = schtasks(['/Change', '/TN', p.task, enabled ? '/ENABLE' : '/DISABLE']);
    results.push({ name: p.task, ok: r.ok, stderr: r.stderr.trim() || r.error || null });
    log(`${enabled ? 'Enabled' : 'Disabled'} ${p.task}${r.ok ? '' : ` (${r.stderr.trim() || 'not installed'})`}`);
  }
  return results;
}

export function setScheduleEnabled(enabled, { log = console.log } = {}) {
  return setTasksEnabled(Boolean(enabled), { log });
}

/** Called by emergency stop: disable installed tasks (best effort) so they cannot re-trigger. */
export function disableScheduleTasks({ log = console.log } = {}) {
  const results = setTasksEnabled(false, { log });
  if (results.some((r) => r.ok)) {
    const meta = readInstalledMeta();
    writeInstalledMeta({ ...meta, disabled_by_stop: true });
  }
  return results;
}

/** Called by resume: re-enable tasks only if emergency stop disabled them. */
export function enableScheduleTasks({ log = console.log } = {}) {
  const meta = readInstalledMeta();
  if (!meta.disabled_by_stop) return [];
  const results = setTasksEnabled(true, { log });
  writeInstalledMeta({ ...meta, disabled_by_stop: false });
  return results;
}

export function scheduleStatus() {
  const ctrl = loadControl();
  const meta = readInstalledMeta();
  const s = ctrl.schedule;
  const tasks = s.phases.map((p) => {
    const q = queryTask(p.task);
    return { phase: p.phase, planned_at: p.at, planned_minutes: p.minutes, repetition_minutes: s.repetition_minutes, duration: DURATION, ...q };
  });
  return { timezone: s.timezone, system_timezone_matches_ist: (() => {
    try {
      const r = spawnSync('powershell', ['-NoProfile', '-Command', '[System.TimeZoneInfo]::Local.Id'], { encoding: 'utf8', windowsHide: true });
      return /India Standard Time/i.test(r.stdout || '');
    } catch {
      return false;
    }
  })(), publish_due_times: s.publish_due_times, installed_meta: meta, all_installed: tasks.every((t) => t.installed), tasks };
}

export const _opsInternals = { addDaysIso, schtasks, installedMetaFile, writeInstalledMeta, setTasksEnabled };
