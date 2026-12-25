import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { freshRoot, removeRoot } from './helpers.mjs';

const root = freshRoot('xgrowth-xbrowser-');
const control = await import('../scripts/lib/control.mjs');
const dbMod = await import('../scripts/lib/db.mjs');
const xb = await import('../scripts/lib/xbrowser.mjs');
const util = await import('../scripts/lib/util.mjs');

after(() => {
  dbMod.closeDb();
  removeRoot(root);
});

function reset() {
  control.saveControl(control.defaultControl());
  control.clearStop();
  dbMod.getDb().exec('DELETE FROM usage');
}

function setUsage(kind, n) {
  dbMod.getDb().prepare('INSERT INTO usage (day, kind, count) VALUES (?, ?, ?) ON CONFLICT(day, kind) DO UPDATE SET count = excluded.count').run(new Date().toISOString().slice(0, 10), kind, n);
}

test('browser operations refuse to run without recorded consent', async () => {
  reset();
  await assert.rejects(() => xb.browserSearch({ query: 'ai agents' }), (e) => e.code === 'NO_CONSENT');
  await assert.rejects(() => xb.browserPublish({ texts: ['hello'], dryRun: false }), (e) => e.code === 'NO_CONSENT');
  assert.equal(dbMod.getUsage('x_reads'), 0);
  assert.equal(dbMod.getUsage('x_writes'), 0);
});

test('browser operations refuse to run while emergency stop is active', async () => {
  reset();
  control.grantConsent({ by: 'Unit Tester' });
  control.setStop('unit-test');
  await assert.rejects(() => xb.browserProfile({ handle: 'testhandle' }), (e) => e.code === 'STOPPED');
  control.clearStop();
});

// Uses the IST day that xbrowser counts against (istDate).
test('daily browser read and write caps are enforced before spawning the harness', async () => {
  reset();
  control.grantConsent({ by: 'Unit Tester' });
  const day = util.istDate();
  dbMod.getDb().prepare('INSERT INTO usage (day, kind, count) VALUES (?, ?, ?)').run(day, 'x_reads', 9999);
  dbMod.getDb().prepare('INSERT INTO usage (day, kind, count) VALUES (?, ?, ?)').run(day, 'x_writes', 9999);
  await assert.rejects(() => xb.browserSearch({ query: 'vector db' }), (e) => e.code === 'DAILY_READ_CAP');
  // a live publish (dryRun false) is a write and must hit the write cap
  await assert.rejects(() => xb.browserPublish({ mode: 'post', texts: ['cap test'], dryRun: false }), (e) => e.code === 'DAILY_WRITE_CAP');
  // verify the check happened before any harness process could be started (no action logged by harness runner)
  assert.equal(dbMod.getUsage('x_writes'), 9999);
});

test('missing harness yields a structured error without crashing (consent + no cap)', async () => {
  reset();
  control.grantConsent({ by: 'Unit Tester' });
  const prev = process.env.X_BROWSER_HARNESS;
  process.env.X_BROWSER_HARNESS = 'Z:\\definitely-missing\\browser-harness.exe';
  try {
    await assert.rejects(() => xb.browserSearch({ query: 'x' }), (e) => e.code === 'BROWSER_HARNESS_MISSING');
  } finally {
    if (prev === undefined) delete process.env.X_BROWSER_HARNESS;
    else process.env.X_BROWSER_HARNESS = prev;
  }
});
