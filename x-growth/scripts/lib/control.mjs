import fs from 'node:fs';
import { P, ensureDirs } from './paths.mjs';
import { nowIso, GrowthError, atomicWrite, toIstIso } from './util.mjs';
import { loadEnv, env, normalizeHandle } from './env.mjs';

export const DEFAULT_LIMITS = {
  max_original_per_day: 1,
  max_threads_per_day: 1,
  max_original_drafts_per_day: 2,
  max_replies_published_per_day: 10,
  max_reply_drafts_per_day: 10,
  max_x_writes_per_day: 25,
  max_x_reads_per_day: 400,
  max_agent_runs_per_day: 14,
  opencode_timeout_minutes: 20,
};

/**
 * Five-hour daily workflow (Asia/Kolkata). Each phase is a persistent Task Scheduler
 * job; total = 30 + 60 + 60 + 90 + 30 + 30 = 300 minutes.
 */
export const DEFAULT_PHASES = [
  { phase: 'monitor', at: '09:00', minutes: 30, task: 'XGrowth-Monitor' },
  { phase: 'research', at: '09:30', minutes: 60, task: 'XGrowth-Research' },
  { phase: 'content', at: '10:30', minutes: 60, task: 'XGrowth-Content' },
  { phase: 'engage', at: '11:30', minutes: 90, task: 'XGrowth-Engage' },
  { phase: 'publish', at: '13:00', minutes: 30, task: 'XGrowth-Publish' },
  { phase: 'review', at: '13:30', minutes: 30, task: 'XGrowth-Review' },
];

/** Default times an approved / auto-publish item becomes due (publish phase at 13:00). */
export const PUBLISH_DUE_TIMES = ['13:00'];

export const DEFAULT_SCHEDULER = {
  timezone: 'Asia/Kolkata',
  publish_due_times: [...PUBLISH_DUE_TIMES],
  repetition_minutes: 15,
  first_run_date: null,
  phases: DEFAULT_PHASES.map((p) => ({ ...p })),
};

export const CONSENT_SCOPE = [
  'read the existing logged-in X account through browser-use/browser-harness only (no API/OAuth)',
  'store research, drafts, opportunities, people, learnings, metrics and audit logs locally',
  'publish original posts/threads and replies only after the editor pass and the required human approval',
  'autopublish original posts/threads only after the operator explicitly enables it; replies always need human approval',
  'run scheduled OpenCode agent phases with bounded time and budget; no likes/follows/reposts/DMs/profile edits',
];

export function defaultControl() {
  return {
    version: 2,
    timezone: 'Asia/Kolkata',
    handle: 'notshubhamdev',
    paused: false,
    paused_at: null,
    paused_reason: null,
    consent: {
      granted: false,
      granted_at: null,
      granted_by: null,
      revoked_at: null,
      scope: [],
    },
    autopublish: false,
    autopublish_enabled_at: null,
    limits: { ...DEFAULT_LIMITS, phase_timeout_minutes: { monitor: 22, research: 45, content: 50, engage: 75, publish: 25, review: 25 } },
    schedule: { ...DEFAULT_SCHEDULER, phases: DEFAULT_PHASES.map((p) => ({ ...p })) },
  };
}

export function loadControl() {
  ensureDirs();
  let parsed = {};
  try {
    parsed = JSON.parse(fs.readFileSync(P.control, 'utf8'));
  } catch {
    parsed = {};
  }
  const base = defaultControl();
  const limits = { ...base.limits, ...(parsed.limits || {}) };
  limits.phase_timeout_minutes = { ...base.limits.phase_timeout_minutes, ...(parsed.limits?.phase_timeout_minutes || {}) };
  const schedule = { ...base.schedule, ...(parsed.schedule || {}) };
  if (!Array.isArray(schedule.phases) || !schedule.phases.length) schedule.phases = base.schedule.phases.map((p) => ({ ...p }));
  // Keep the canonical phase order / task names, allowing at/minutes overrides per phase.
  schedule.phases = base.schedule.phases.map((bp) => {
    const override = schedule.phases.find((p) => p && p.phase === bp.phase) || {};
    return { ...bp, ...override, phase: bp.phase, task: bp.task };
  });
  return {
    ...base,
    ...parsed,
    consent: { ...base.consent, ...(parsed.consent || {}) },
    limits,
    schedule,
  };
}

export function saveControl(control) {
  ensureDirs();
  atomicWrite(P.control, JSON.stringify(control, null, 2) + '\n');
}

export function ensureControlFile() {
  ensureDirs();
  if (!fs.existsSync(P.control)) {
    const c = defaultControl();
    c.handle = normalizeHandle(env('X_BROWSER_HANDLE', c.handle));
    saveControl(c);
    return c;
  }
  return loadControl();
}

export function updateControl(mutator) {
  const c = loadControl();
  const next = mutator(c) || c;
  saveControl(next);
  return next;
}

/** True if the emergency stop file, control flag, or env override is active. */
export function isStopped() {
  loadEnv();
  if (env('X_GROWTH_STOP') === '1') return { stopped: true, reason: 'X_GROWTH_STOP=1 environment override' };
  if (fs.existsSync(P.stop)) {
    let reason = 'STOP file present';
    try {
      const j = JSON.parse(fs.readFileSync(P.stop, 'utf8'));
      if (j.reason) reason = `${j.reason} (since ${j.at})`;
    } catch {
      /* ignore */
    }
    return { stopped: true, reason };
  }
  const c = loadControl();
  if (c.paused) return { stopped: true, reason: c.paused_reason || 'paused in control.json' };
  return { stopped: false, reason: null };
}

export function assertNotStopped() {
  const s = isStopped();
  if (s.stopped) {
    throw new GrowthError(
      `Emergency stop active: ${s.reason}. Run "node scripts/x.mjs resume" after the issue is cleared.`,
      'STOPPED'
    );
  }
}

export function assertConsent() {
  const c = loadControl();
  if (!c.consent?.granted) {
    throw new GrowthError(
      'No recorded consent for browser automation. Read the scope and run "node scripts/x.mjs consent grant --yes" first.',
      'NO_CONSENT'
    );
  }
}

/** Gate for every live browser read/write and every scheduled phase: stop + consent. */
export function assertOperational() {
  assertNotStopped();
  assertConsent();
}

export function setStop(reason = 'manual emergency stop') {
  ensureDirs();
  const at = toIstIso();
  fs.writeFileSync(P.stop, JSON.stringify({ at, reason }, null, 2));
  updateControl((c) => {
    c.paused = true;
    c.paused_at = nowIso();
    c.paused_reason = reason;
    return c;
  });
  return { at, reason };
}

export function clearStop() {
  try {
    fs.unlinkSync(P.stop);
  } catch {
    /* not present */
  }
  updateControl((c) => {
    c.paused = false;
    c.paused_at = null;
    c.paused_reason = null;
    return c;
  });
}

export function limits() {
  return loadControl().limits;
}

export function grantConsent({ by = 'operator', scope = CONSENT_SCOPE } = {}) {
  const at = nowIso();
  return updateControl((c) => {
    c.consent = {
      granted: true,
      granted_at: at,
      granted_by: String(by || 'operator'),
      revoked_at: null,
      scope: Array.isArray(scope) && scope.length ? scope.map(String) : [...CONSENT_SCOPE],
    };
    return c;
  });
}

export function revokeConsent() {
  const at = nowIso();
  return updateControl((c) => {
    c.consent = { ...c.consent, granted: false, revoked_at: at };
    c.autopublish = false;
    c.autopublish_enabled_at = null;
    c.paused = true;
    c.paused_at = at;
    c.paused_reason = 'consent revoked';
    return c;
  });
}

export function phaseSchedule(phase) {
  const c = loadControl();
  const entry = c.schedule.phases.find((p) => p.phase === phase);
  if (!entry) throw new GrowthError(`Unknown phase: ${phase}. Use one of: ${DEFAULT_PHASES.map((p) => p.phase).join(', ')}`, 'BAD_PHASE');
  const timeout = Number(c.limits.phase_timeout_minutes?.[phase] || c.limits.opencode_timeout_minutes || 20);
  return { ...entry, timeout_minutes: Math.max(1, Math.min(Number(timeout) || 20, Number(entry.minutes) || 30)) };
}
