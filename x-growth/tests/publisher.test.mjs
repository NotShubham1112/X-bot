import test, { beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { freshRoot, removeRoot, mockBrowser } from './helpers.mjs';

const root = freshRoot('xgrowth-publisher-');
const util = await import('../scripts/lib/util.mjs');
const control = await import('../scripts/lib/control.mjs');
const dbMod = await import('../scripts/lib/db.mjs');
const ingest = await import('../scripts/lib/ingest.mjs');
const pub = await import('../scripts/lib/publisher.mjs');

const db = dbMod.getDb();
const TABLES = ['posts', 'opportunities', 'people', 'calendar', 'experiments', 'learnings', 'research', 'snapshots', 'actions', 'runs', 'checkpoints', 'usage', 'meta', 'baseline_tweets'];
// 13:30 IST on Friday 2026-12-25
const NOW = new Date('2026-12-25T08:00:00.000Z');
const LATER = new Date(NOW.getTime() + 60_000);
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

const getPost = (id) => db.prepare('SELECT * FROM posts WHERE id = ?').get(id);

function makeDraft(text, extra = {}) {
  const r = ingest.ingestPayload({ type: 'drafts', drafts: [{ kind: 'original', format: 'technical-post', pillar: 'ai-agents', text, ...extra }] }, { actor: 'x-writer' });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  return r.ids[0];
}
function makeThread(tweets, extra = {}) {
  const r = ingest.ingestPayload({ type: 'drafts', drafts: [{ kind: 'thread', format: 'thread', pillar: 'ai-agents', tweets, ...extra }] }, { actor: 'x-writer' });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  return r.ids[0];
}
function passEditor(postId, extra = {}) {
  const r = ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: postId, verdict: 'pass', notes: 'checked', ...extra }] }, { actor: 'x-editor' });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  return getPost(postId);
}
function makeReply(targetId, author, text, extra = {}) {
  const r = ingest.ingestPayload({ type: 'replies', replies: [{ target_tweet_id: targetId, target_author: author, text, ...extra }] }, { actor: 'x-engagement' });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  return r.ids[0];
}
const approve = (id, by = 'Human Reviewer') => pub.approvePost(id, { by, now: NOW });
const schedule = (id, at) => pub.schedulePost(id, { at, now: NOW });
const gate = (id, now = LATER) => pub.publishGate(getPost(id), control.loadControl(), { now, db });
const codes = (g) => g.blockers.map((b) => b.code);

test('editor pass, human approval, schedule and due-time gates', () => {
  const id = makeDraft('SQLite WAL mode lets readers proceed while a writer commits, which matters when an agent CLI and a web UI share one local database.');
  let g = gate(id);
  assert.equal(g.ok, false);
  assert.ok(codes(g).includes('BAD_STATUS'));
  assert.ok(codes(g).includes('EDITOR_NOT_PASSED'));
  assert.ok(codes(g).includes('APPROVAL_MISSING'));
  assert.ok(codes(g).includes('NOT_SCHEDULED'));

  assert.throws(() => approve(id, ''), (e) => e.code === 'APPROVAL_BY_REQUIRED');
  assert.throws(() => approve(id, 'Human'), (e) => e.code === 'NOT_READY');

  let post = passEditor(id);
  assert.equal(post.status, 'ready');
  assert.equal(post.editor_hash, util.contentHash([post.text]));
  g = gate(id);
  assert.ok(codes(g).includes('APPROVAL_MISSING'));
  assert.ok(codes(g).includes('NOT_SCHEDULED'));
  assert.ok(!codes(g).includes('EDITOR_NOT_PASSED'));

  const ap = approve(id, 'Human Reviewer');
  assert.equal(ap.status, 'approved');
  post = getPost(id);
  assert.equal(post.approved_by, 'Human Reviewer');
  assert.equal(post.approved_hash, util.contentHash(JSON.parse(post.tweets_json)));
  assert.throws(() => schedule(id, undefined), (e) => e.code === 'BAD_TIME');
  assert.throws(() => schedule(id, '25:99'), (e) => e.code === 'BAD_TIME');

  const sc = schedule(id, '15:00');
  assert.equal(sc.status, 'scheduled');
  assert.equal(sc.scheduled_for, new Date('2026-12-25T15:00:00+05:30').toISOString());
  g = gate(id);
  assert.deepEqual(codes(g), ['NOT_DUE']);
  g = gate(id, new Date('2026-12-25T09:30:00.000Z')); // 15:00 IST exactly
  assert.equal(g.ok, true);
});

test('schedule parser understands IST times, explicit datetimes and "now"', () => {
  assert.equal(pub.parseScheduleAt('15:00', NOW), new Date('2026-12-25T15:00:00+05:30').toISOString());
  assert.equal(pub.parseScheduleAt('2026-12-26 09:15', NOW), new Date('2026-12-26T09:15:00+05:30').toISOString());
  assert.equal(pub.parseScheduleAt('now', NOW), NOW.toISOString());
  assert.throws(() => pub.parseScheduleAt('', NOW), (e) => e.code === 'BAD_TIME');
  assert.throws(() => pub.parseScheduleAt('maybe tomorrow', NOW), (e) => e.code === 'BAD_TIME');
});

test('editor and approval hashes are bound to the exact text', () => {
  const id = makeDraft('A unique post about vector index recall tradeoffs when the embedding model changes halfway through a project.');
  passEditor(id);
  approve(id);
  schedule(id, '13:00'); // 13:00 IST is before LATER on the same day -> due

  const edited = ['Edited after approval: vector index recall drops when the embedding model changes.'];
  db.prepare('UPDATE posts SET tweets_json = ?, text = ? WHERE id = ?').run(JSON.stringify(edited), edited[0], id);
  let g = gate(id);
  assert.ok(codes(g).includes('EDITOR_HASH_MISMATCH'));
  assert.ok(codes(g).includes('APPROVAL_HASH_MISMATCH'));

  // Editor re-binds to the new text, but the old approval must still not cover it.
  db.prepare('UPDATE posts SET editor_hash = ? WHERE id = ?').run(util.contentHash(edited), id);
  g = gate(id);
  assert.ok(codes(g).includes('APPROVAL_HASH_MISMATCH'));
  assert.ok(!codes(g).includes('EDITOR_HASH_MISMATCH'));
  assert.throws(() => pub.schedulePost(id, { at: 'now', now: NOW }), (e) => e.code === 'APPROVAL_HASH_MISMATCH');

  // Without the editor's re-bind, the editor gate blocks too.
  db.prepare('UPDATE posts SET editor_hash = ? WHERE id = ?').run(util.contentHash([getPost(id).text + ' plus']), id);
  g = gate(id);
  assert.ok(codes(g).includes('EDITOR_HASH_MISMATCH'));
});

test('replies always need human approval even with autopublish ON; autopublish only covers editor-passed originals', () => {
  control.updateControl((c) => {
    c.autopublish = true;
    c.autopublish_enabled_at = util.nowIso();
    return c;
  });
  ingest.ingestPayload({
    type: 'opportunities',
    items: [{ tweet_id: '1234567890123456789', author_handle: 'devperson', tweet_text: 'Anyone benchmarked local embedding models on a laptop?', pillar: 'rag-vector-db' }],
  });
  const rid = makeReply('1234567890123456789', 'devperson', 'Benchmarked three small embedding models on a laptop CPU; the smallest was fastest but lost recall on long technical chunks. What chunk size are you testing?');
  assert.equal(passEditor(rid).status, 'ready');
  let g = gate(rid);
  assert.ok(codes(g).includes('APPROVAL_MISSING'));
  assert.throws(() => schedule(rid, 'now'), (e) => e.code === 'APPROVAL_MISSING');
  approve(rid, 'Human');
  schedule(rid, 'now');
  assert.equal(gate(rid).ok, true);

  const oid = makeDraft('Autopublish test post: measuring token usage per agent step turned an opaque loop into a budget I could reason about.');
  assert.equal(passEditor(oid).status, 'ready');
  g = gate(oid);
  assert.ok(!codes(g).includes('APPROVAL_MISSING'));
  assert.equal(schedule(oid, 'now').status, 'scheduled');
  assert.equal(gate(oid).ok, true);

  const oid2 = makeDraft('Second autopublish test post about MCP tool schemas: naming tools by user intent cut wrong-tool calls in my local harness.');
  passEditor(oid2);
  control.updateControl((c) => {
    c.autopublish = false;
    c.autopublish_enabled_at = null;
    return c;
  });
  assert.throws(() => schedule(oid2, 'now'), (e) => e.code === 'APPROVAL_MISSING');
  g = gate(oid);
  assert.ok(codes(g).includes('APPROVAL_MISSING'));
});

test('dry-run fills and clears without clicking; publish clicks once and verifies the new tweet', async () => {
  const id = makeDraft('Keeping browser actions behind one lock file prevents two agents from typing into the same composer at once.');
  passEditor(id);
  approve(id);
  schedule(id, 'now');
  const browser = mockBrowser({ fixedId: '990000000000000001' });
  browser.addTimelineTweet({ id: '111111111111111111', text: 'Older post on the timeline about debugging local LLM servers.', url: 'https://x.com/testhandle/status/111111111111111111' });

  const dry = await pub.dryRunPost({ postId: id, browser });
  assert.equal(dry.ok, true);
  assert.equal(dry.dryRun, true);
  assert.equal(dry.clicked, false);
  assert.equal(browser.livePublishCalls().length, 0);
  assert.equal(browser.publishCalls().filter((c) => c.dryRun).length, 1);
  assert.equal(getPost(id).status, 'scheduled');

  const res = await pub.publishPost({ postId: id, browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet });
  assert.equal(res.published, true);
  assert.equal(res.uncertain, false);
  assert.deepEqual(res.tweetIds, ['990000000000000001']);
  assert.equal(browser.livePublishCalls().length, 1);
  const post = getPost(id);
  assert.equal(post.status, 'published');
  assert.deepEqual(JSON.parse(post.published_tweet_ids), ['990000000000000001']);
  assert.match(post.published_url, /990000000000000001/);
  // the one live click was preceded by a dry-run preflight
  assert.ok(browser.publishCalls().some((c) => c.dryRun === true));

  await assert.rejects(
    () => pub.publishPost({ postId: id, browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet }),
    (e) => e.code === 'ALREADY_PUBLISHED'
  );
  assert.equal(browser.livePublishCalls().length, 1);

  const actions = db.prepare('SELECT action, status FROM actions').all();
  assert.ok(actions.some((a) => a.action === 'publish_clicked' && a.status === 'success'));
  assert.ok(actions.some((a) => a.action === 'post_published' && a.status === 'success'));
});

test('thread and reply publication update calendar and opportunity state', async () => {
  const tweets = [
    'Thread part one: a file lock around the browser harness stopped two agents from typing into one composer at the same time.',
    'Thread part two: giving the lock a heartbeat and an expiry meant a crashed process could not block the workflow forever.',
  ];
  const tid = makeThread(tweets);
  db.prepare("INSERT INTO calendar (date, scheduled_time, slot, pillar, format, topic, status, post_id) VALUES ('2026-12-25', '13:00', 'main', 'ai-agents', 'thread', 'Browser lock thread', 'planned', ?)").run(tid);
  passEditor(tid);
  approve(tid);
  schedule(tid, '13:00');
  const browser = mockBrowser();
  const tres = await pub.publishPost({ postId: tid, browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet });
  assert.equal(tres.published, true);
  assert.equal(tres.tweetIds.length, 2);
  assert.equal(tres.partial, false);
  assert.equal(db.prepare('SELECT status FROM calendar WHERE post_id = ?').get(tid).status, 'published');

  ingest.ingestPayload({ type: 'opportunities', items: [{ tweet_id: '1234567890123456788', author_handle: 'ops_dev', tweet_text: 'How do you stop concurrent agent browser sessions from colliding?', pillar: 'ai-agents' }] });
  const rid = makeReply('1234567890123456788', 'ops_dev', 'A lock file with a heartbeat plus a stale-expiry check; one writer at a time, and every attempt is logged before the click.');
  passEditor(rid);
  approve(rid);
  schedule(rid, '13:00');
  const rres = await pub.publishPost({ postId: rid, browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet });
  assert.equal(rres.published, true);
  assert.equal(rres.tweetIds.length, 1);
  const opp = db.prepare("SELECT * FROM opportunities WHERE tweet_id = '1234567890123456788'").get();
  assert.equal(opp.status, 'replied');
  assert.equal(opp.replied_tweet_id, rres.tweetIds[0]);
  assert.equal(opp.draft_id, rid);
});

test('a click that cannot be verified becomes uncertain and is never retried', async () => {
  const id = makeDraft('Uncertain-path test post: a single click whose result cannot be verified must stop and ask a human to check X.');
  passEditor(id);
  approve(id);
  schedule(id, 'now');
  const browser = mockBrowser({ throwAfterClick: true });
  const res = await pub.publishPost({ postId: id, browser, now: LATER, settleMs: 0, verifyAttempts: 2, log: quiet });
  assert.equal(res.uncertain, true);
  assert.equal(res.published, false);
  assert.equal(res.retried, false);
  assert.equal(browser.livePublishCalls().length, 1);
  assert.equal(getPost(id).status, 'uncertain');

  await assert.rejects(
    () => pub.publishPost({ postId: id, browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet }),
    (e) => e.code === 'UNCERTAIN_NEEDS_MANUAL_CHECK'
  );
  assert.equal(browser.livePublishCalls().length, 1);

  const resolved = pub.resolveUncertainPost(id, { outcome: 'published', url: 'https://x.com/testhandle/status/777777777777777777', now: LATER });
  assert.equal(resolved.status, 'published');
  const post = getPost(id);
  assert.equal(post.status, 'published');
  assert.deepEqual(JSON.parse(post.published_tweet_ids), ['777777777777777777']);
  assert.ok(post.published_at);
  assert.throws(() => pub.resolveUncertainPost(id, { outcome: 'published', url: 'https://x.com/testhandle/status/777' }), (e) => e.code === 'BAD_STATUS');
});

test('click with no visible new tweet is uncertain; resolving as not published restores approved', async () => {
  const id = makeDraft('No-tweet-appears test post: if the new post never shows on the profile timeline after a click, it is marked uncertain.');
  passEditor(id);
  approve(id);
  schedule(id, 'now');
  const browser = mockBrowser({ noTweetAppear: true });
  const res = await pub.publishPost({ postId: id, browser, now: LATER, settleMs: 0, verifyAttempts: 2, log: quiet });
  assert.equal(res.uncertain, true);
  assert.equal(browser.livePublishCalls().length, 1);
  assert.equal(getPost(id).status, 'uncertain');
  const r2 = pub.resolveUncertainPost(id, { outcome: 'not-published', now: LATER });
  assert.equal(r2.status, 'approved');
  assert.equal(getPost(id).status, 'approved');
  // invalid / missing URL is rejected before mutating
  assert.throws(() => pub.resolveUncertainPost(id, { outcome: 'published', url: 'https://evil.example/status/123' }), (e) => e.code === 'BAD_STATUS' || e.code === 'BAD_URL');
});

test('failures before any click restore the previous status and do not become uncertain', async () => {
  const id = makeDraft('Pre-click failure test post: preflight catches a disabled composer submit button before anything is clicked.');
  passEditor(id);
  approve(id);
  schedule(id, 'now');

  const badDry = mockBrowser({ dryFail: true });
  await assert.rejects(
    () => pub.publishPost({ postId: id, browser: badDry, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet }),
    (e) => e.code === 'SUBMIT_DISABLED'
  );
  assert.equal(badDry.livePublishCalls().length, 0);
  assert.equal(getPost(id).status, 'scheduled');

  const badLive = mockBrowser({ liveFailBeforeClick: true });
  await assert.rejects(
    () => pub.publishPost({ postId: id, browser: badLive, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet }),
    (e) => e.code === 'RATE_LIMITED'
  );
  assert.equal(getPost(id).status, 'scheduled');
  assert.equal(badLive.livePublishCalls().length, 1);
  assert.equal(JSON.parse(getPost(id).published_tweet_ids || '[]').length, 0);
  assert.ok(getPost(id).publish_error);
});

test('stale publishing rows are recovered as uncertain, never retried automatically', async () => {
  const tweets = ['Stale publishing row test: a crashed run leaves the row in publishing until recovery marks it uncertain.'];
  const at = NOW.toISOString();
  const old = new Date(NOW.getTime() - 30 * 60000).toISOString();
  db.prepare(
    `INSERT INTO posts (id, kind, status, pillar, format, tweets_json, text, created_at, updated_at, editor_verdict, editor_hash, approved_by, approved_at, approved_hash, scheduled_for)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run('P-stale', 'original', 'publishing', 'ai-agents', 'technical-post', JSON.stringify(tweets), tweets[0], old, old, 'pass', util.contentHash(tweets), 'Human', old, util.contentHash(tweets), old);
  const recovered = pub.recoverStalePublishing(NOW, quiet);
  assert.deepEqual(recovered, ['P-stale']);
  assert.equal(getPost('P-stale').status, 'uncertain');
  const browser = mockBrowser();
  await assert.rejects(() => pub.publishPost({ postId: 'P-stale', browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet }), (e) => e.code === 'UNCERTAIN_NEEDS_MANUAL_CHECK');
  assert.equal(browser.livePublishCalls().length, 0);
  // recent publishing rows are left alone
  db.prepare("UPDATE posts SET status = 'publishing', updated_at = ? WHERE id = 'P-stale'").run(NOW.toISOString());
  assert.deepEqual(pub.recoverStalePublishing(NOW, quiet), []);
  const r = pub.resolveUncertainPost('P-stale', { outcome: 'not-published', now: LATER });
  assert.equal(r.status, 'approved');
});

test('daily caps and duplicate guards block publication without clicking', async () => {
  const first = makeDraft('Cap test first original: one shipped tool per day beats three vague promises, especially when every post is reviewed.');
  passEditor(first);
  approve(first);
  schedule(first, 'now');
  const browser = mockBrowser({ fixedId: '990000000000000010' });
  const r1 = await pub.publishPost({ postId: first, browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet });
  assert.equal(r1.published, true);

  const second = makeDraft('Cap test second original: a different post on the same day should hit the daily original cap instead of publishing.');
  passEditor(second);
  approve(second);
  schedule(second, 'now');
  let g = gate(second);
  assert.ok(codes(g).includes('DAILY_ORIGINAL_CAP'));
  await assert.rejects(
    () => pub.publishPost({ postId: second, browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet }),
    (e) => e.code === 'DAILY_ORIGINAL_CAP'
  );
  const liveBefore = browser.livePublishCalls().length;
  assert.equal(liveBefore, 1);

  // publish-due must leave the capped post blocked (no click)
  let due = await pub.publishDue({ browser, now: LATER, log: quiet, settleMs: 0, verifyAttempts: 1 });
  assert.equal(due.published, 0);
  assert.equal(due.blocked, 1);
  assert.equal(browser.livePublishCalls().length, liveBefore);
  assert.equal(getPost(second).status, 'scheduled');
  assert.equal(gate(second).ok, false);

  // Move the capped post out of today's window, raise caps, then test the duplicate guard.
  db.prepare('UPDATE posts SET scheduled_for = ? WHERE id = ?').run(new Date(NOW.getTime() + 86400000).toISOString(), second);
  control.updateControl((c) => {
    c.limits.max_original_per_day = 5;
    return c;
  });
  const p1 = getPost(first);
  const dupParts = JSON.parse(p1.tweets_json);
  const at = LATER.toISOString();
  db.prepare(
    `INSERT INTO posts (id, kind, status, pillar, format, tweets_json, text, created_at, updated_at, editor_verdict, editor_hash, approved_by, approved_at, approved_hash, scheduled_for)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run('P-manual-dup', 'original', 'scheduled', 'ai-agents', 'technical-post', JSON.stringify(dupParts), dupParts.join('\n\n'), at, at, 'pass', util.contentHash(dupParts), 'Human', at, util.contentHash(dupParts), at);
  g = gate('P-manual-dup');
  assert.ok(codes(g).includes('DUPLICATE_PUBLISHED'));
  due = await pub.publishDue({ browser, now: LATER, log: quiet, settleMs: 0, verifyAttempts: 1 });
  assert.equal(due.published, 0);
  assert.equal(due.blocked, 1);
  assert.equal(browser.livePublishCalls().length, liveBefore);
  assert.equal(getPost('P-manual-dup').status, 'scheduled');
});

test('publishDue publishes approved due posts and leaves future or unapproved ones alone', async () => {
  control.updateControl((c) => {
    c.limits.max_original_drafts_per_day = 5;
    return c;
  });
  const duePost = makeDraft('Due post: the publish step should only pick up approved items whose scheduled time has arrived.');
  passEditor(duePost);
  approve(duePost);
  schedule(duePost, 'now'); // scheduled_for = NOW

  const future = makeDraft('Future post: a scheduled item for later in the day should not be touched by an earlier publish-due run.');
  passEditor(future);
  approve(future);
  schedule(future, '23:59');

  const blocked = makeDraft('Unapproved post: a ready draft must not be picked up by publish-due even if a schedule time is present.');
  passEditor(blocked);
  // Force a due schedule without approval to verify the gate inside publishDue.
  db.prepare("UPDATE posts SET status = 'scheduled', scheduled_for = ? WHERE id = ?").run(NOW.toISOString(), blocked);

  const browser = mockBrowser({ fixedId: '990000000000000011' });
  const res = await pub.publishDue({ browser, now: LATER, log: quiet, settleMs: 0, verifyAttempts: 1 });
  assert.equal(res.due, 2);
  assert.equal(res.published, 1);
  assert.equal(res.blocked, 1);
  assert.equal(res.failed, 0);
  assert.equal(res.uncertain, 0);
  assert.equal(browser.livePublishCalls().length, 1);
  assert.equal(getPost(duePost).status, 'published');
  assert.equal(getPost(future).status, 'scheduled');
  assert.equal(getPost(blocked).status, 'scheduled');
  const blockedResult = res.results.find((r) => r.postId === blocked);
  assert.equal(blockedResult.blocked, true);
  assert.ok(blockedResult.blockers.some((b) => b.code === 'APPROVAL_MISSING'));
  assert.deepEqual(pub.duePosts(LATER, db).map((p) => p.id), [blocked]);
});

test('uncertain attempts count toward the daily cap', async () => {
  const first = makeDraft('Uncertain cap test first original: a click that could not be verified still consumes the daily original slot.');
  passEditor(first);
  approve(first);
  schedule(first, 'now');
  const browser = mockBrowser({ throwAfterClick: true });
  const res = await pub.publishPost({ postId: first, browser, now: LATER, settleMs: 0, verifyAttempts: 1, log: quiet });
  assert.equal(res.uncertain, true);
  const second = makeDraft('Uncertain cap test second original: after an uncertain click, no second original should be attempted the same day.');
  passEditor(second);
  approve(second);
  schedule(second, 'now');
  assert.ok(codes(gate(second)).includes('DAILY_ORIGINAL_CAP'));
  assert.equal(pub.countPublishedToday(db, ['original', 'thread'], LATER), 1);
});

test('thread cap applies separately from originals when configured', () => {
  control.updateControl((c) => {
    c.limits.max_original_per_day = 2;
    c.limits.max_threads_per_day = 1;
    c.limits.max_original_drafts_per_day = 5;
    return c;
  });
  const tweets = ['Thread cap part one: a daily thread cap prevents turning every update into a long multi-part thread.', 'Thread cap part two: single posts stay the default and threads need a reason.'];
  const tid = makeThread(tweets);
  passEditor(tid);
  approve(tid);
  schedule(tid, 'now');
  const at = LATER.toISOString();
  db.prepare("UPDATE posts SET status = 'published', published_at = ? WHERE id = ?").run(at, tid);

  const tweets2 = ['Second thread part one: another thread on the same day should hit the thread cap.', 'Second thread part two: this should be blocked before any click.'];
  const tid2 = makeThread(tweets2);
  passEditor(tid2);
  approve(tid2);
  schedule(tid2, 'now');
  let c = codes(gate(tid2));
  assert.ok(c.includes('DAILY_THREAD_CAP'));
  assert.ok(!c.includes('DAILY_ORIGINAL_CAP'));

  const oid = makeDraft('Single original under the raised cap: one single post is still within the original allowance.');
  passEditor(oid);
  approve(oid);
  schedule(oid, 'now');
  const g = gate(oid);
  assert.equal(g.ok, true);
});
