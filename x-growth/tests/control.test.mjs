import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { freshRoot, removeRoot } from './helpers.mjs';

const root = freshRoot('xgrowth-control-');
const control = await import('../scripts/lib/control.mjs');
const util = await import('../scripts/lib/util.mjs');
const { P } = await import('../scripts/lib/paths.mjs');

after(() => removeRoot(root));

test('default control is safe: no consent, not stopped, autopublish OFF', () => {
  const c = control.defaultControl();
  assert.equal(c.handle, 'notshubhamdev');
  assert.equal(c.consent.granted, false);
  assert.equal(c.paused, false);
  assert.equal(c.autopublish, false);
  assert.equal(c.timezone, 'Asia/Kolkata');
  assert.equal(c.limits.max_original_per_day, 1);
  assert.equal(c.limits.max_threads_per_day, 1);
  assert.equal(c.limits.max_replies_published_per_day, 10);
  assert.equal(c.limits.max_agent_runs_per_day, 14);
  assert.throws(() => control.assertOperational(), (e) => e.code === 'NO_CONSENT');
});

test('ensureControlFile writes defaults only when missing', () => {
  fs.rmSync(P.control, { force: true });
  const c = control.ensureControlFile();
  assert.equal(c.consent.granted, false);
  assert.ok(fs.existsSync(P.control));
  const onDisk = JSON.parse(fs.readFileSync(P.control, 'utf8'));
  assert.equal(onDisk.autopublish, false);
  assert.equal(onDisk.paused, false);
});

test('consent grant -> operational; revoke -> paused, autopublish off, not operational', () => {
  control.saveControl(control.defaultControl());
  control.grantConsent({ by: 'Unit Tester' });
  const c = control.loadControl();
  assert.equal(c.consent.granted, true);
  assert.equal(c.consent.granted_by, 'Unit Tester');
  assert.ok(c.consent.scope.length >= 4);
  assert.doesNotThrow(() => control.assertOperational());

  control.updateControl((x) => {
    x.autopublish = true;
    x.autopublish_enabled_at = util.nowIso();
    return x;
  });
  const revoked = control.revokeConsent();
  assert.equal(revoked.consent.granted, false);
  assert.ok(revoked.consent.revoked_at);
  assert.equal(revoked.autopublish, false);
  assert.equal(revoked.paused, true);
  assert.throws(() => control.assertOperational(), (e) => e.code === 'STOPPED');
});

test('emergency stop blocks operations immediately and resume clears it', () => {
  control.saveControl(control.defaultControl());
  control.grantConsent({ by: 'Unit Tester' });
  const r = control.setStop('unit-test stop');
  assert.ok(r.at);
  assert.ok(fs.existsSync(P.stop));
  assert.equal(control.isStopped().stopped, true);
  assert.throws(() => control.assertOperational(), (e) => e.code === 'STOPPED' && /unit-test stop/.test(e.message));
  control.clearStop();
  assert.equal(fs.existsSync(P.stop), false);
  assert.doesNotThrow(() => control.assertOperational());
  // env override also stops everything
  process.env.X_GROWTH_STOP = '1';
  try {
    assert.equal(control.isStopped().stopped, true);
  } finally {
    delete process.env.X_GROWTH_STOP;
  }
});

test('five-hour daily phase schedule is consistent with limits', () => {
  const c = control.defaultControl();
  assert.deepEqual(
    c.schedule.phases.map((p) => `${p.phase}@${p.at}=${p.minutes}`),
    ['monitor@09:00=30', 'research@09:30=60', 'content@10:30=60', 'engage@11:30=90', 'publish@13:00=30', 'review@13:30=30']
  );
  const total = c.schedule.phases.reduce((n, p) => n + p.minutes, 0);
  assert.equal(total, 300);
  for (const p of c.schedule.phases) {
    const sched = control.phaseSchedule(p.phase);
    assert.ok(sched.timeout_minutes >= 1 && sched.timeout_minutes <= p.minutes, `${p.phase} timeout ${sched.timeout_minutes}`);
  }
  assert.throws(() => control.phaseSchedule('nap'), (e) => e.code === 'BAD_PHASE');
});

test('IST date helpers are stable', () => {
  const d = new Date('2026-12-25T08:00:00.000Z'); // 13:30 IST
  assert.equal(util.istDate(d), '2026-12-25');
  assert.equal(util.istParts(d).time, '13:30');
  assert.equal(util.toIstIso(d), '2026-12-25T13:30:00+05:30');
  assert.equal(util.isSunday('2026-12-27'), true);
  assert.equal(util.isSunday('2026-12-25'), false);
  assert.equal(util.weekStartOf('2026-12-27'), '2026-12-21');
  assert.equal(util.weekStartOf('2026-12-25'), '2026-12-21');
  const h1 = util.contentHash(['a', 'b']);
  assert.equal(h1, util.contentHash(['a', 'b']));
  assert.notEqual(h1, util.contentHash(['a', 'b ']));
  assert.equal(util.weightedLength('https://example.com/' + 'x'.repeat(80)), 23);
});
