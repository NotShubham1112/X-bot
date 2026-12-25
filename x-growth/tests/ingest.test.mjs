import test, { beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { freshRoot, removeRoot } from './helpers.mjs';

const root = freshRoot('xgrowth-ingest-');
const util = await import('../scripts/lib/util.mjs');
const control = await import('../scripts/lib/control.mjs');
const dbMod = await import('../scripts/lib/db.mjs');
const ingest = await import('../scripts/lib/ingest.mjs');

const db = dbMod.getDb();
const TABLES = ['posts', 'opportunities', 'people', 'calendar', 'experiments', 'learnings', 'research', 'snapshots', 'actions', 'runs', 'checkpoints', 'usage', 'meta', 'baseline_tweets'];

beforeEach(() => {
  for (const t of TABLES) db.exec(`DELETE FROM ${t}`);
  control.saveControl(control.defaultControl());
});

after(() => {
  dbMod.closeDb();
  removeRoot(root);
});

const getPost = (id) => db.prepare('SELECT * FROM posts WHERE id = ?').get(id);

function makeDraft(text, extra = {}) {
  const r = ingest.ingestPayload(
    { type: 'drafts', drafts: [{ kind: 'original', format: 'technical-post', pillar: 'ai-agents', text, ...extra }] },
    { actor: 'x-writer' }
  );
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  return r.ids[0];
}

test('unknown payload type and malformed top-level input are rejected', () => {
  assert.throws(() => ingest.ingestPayload({ type: 'nonsense' }), (e) => e.code === 'BAD_INPUT');
  assert.throws(() => ingest.ingestPayload(null), (e) => e.code === 'BAD_INPUT');
  assert.throws(() => ingest.ingestPayload([{ type: 'drafts' }]), (e) => e.code === 'BAD_INPUT');
  assert.deepEqual(ingest.INGEST_TYPES.sort(), ['drafts', 'editor_review', 'learnings', 'opportunities', 'people', 'plan', 'replies', 'research']);
});

test('draft validation: format, pillar, length, source refs, kinds', () => {
  control.updateControl((c) => {
    c.limits.max_original_drafts_per_day = 5;
    return c;
  });
  let r = ingest.ingestPayload({
    type: 'drafts',
    drafts: [{ kind: 'original', pillar: 'ai-agents', format: 'technical-post', text: 'A valid short technical post about MCP tool routing.', source_refs: ['https://example.com/mcp'] }],
  });
  assert.equal(r.errors.length, 0);
  assert.equal(r.ingested, 1);
  assert.equal(r.ids.length, 1);

  r = ingest.ingestPayload({
    type: 'drafts',
    drafts: [
      { kind: 'original', format: 'technical-post', text: 'x'.repeat(281) },
      { kind: 'original', format: 'made-up-format', text: 'Valid length text for a post about local LLM inference.' },
      { kind: 'original', format: 'technical-post', pillar: 'nonsense', text: 'Another valid length post about open-source agents.' },
      { kind: 'original', format: 'technical-post', text: 'Bad source ref post about agents.', source_refs: ['not-a-url'] },
      { kind: 'thread', format: 'thread', tweets: ['Only one part'] },
      { kind: 'reply', format: 'technical-post', text: 'Replies belong in the replies payload.' },
    ],
  });
  assert.equal(r.ingested, 0);
  assert.equal(r.errors.length, 6);
  assert.deepEqual(r.errors.map((e) => e.code).sort(), ['BAD_KIND', 'BAD_PARTS', 'INVALID_FORMAT', 'INVALID_PILLAR', 'INVALID_SOURCE_REF', 'TOO_LONG']);

  // URL weighting: a long URL counts as 23 chars, so a post with one fits comfortably.
  const withUrl = 'A short note with a link: https://example.com/' + 'a'.repeat(120);
  assert.ok(util.weightedLength(withUrl) < 280);
  r = ingest.ingestPayload({ type: 'drafts', drafts: [{ kind: 'original', format: 'technical-post', pillar: 'open-source-ai', text: withUrl }] });
  assert.equal(r.ingested, 1);

  // Valid thread
  r = ingest.ingestPayload({
    type: 'drafts',
    drafts: [{ kind: 'thread', format: 'thread', pillar: 'ai-agents', title: 'Thread on tool locks', tweets: ['First part of a thread about browser locks and why single-writer access matters.', 'Second part: a lock file with an expiry prevents two agents from fighting over one composer.'] }],
  });
  assert.equal(r.ingested, 1);
  const thread = getPost(r.ids[0]);
  assert.equal(thread.kind, 'thread');
  assert.equal(JSON.parse(thread.tweets_json).length, 2);
});

test('duplicates, revisions and daily draft caps', () => {
  const base = 'Retrieval quality changes when chunks are split at headings instead of fixed token windows; here is what I measure on my own docs.';
  const r1 = ingest.ingestPayload({ type: 'drafts', drafts: [{ kind: 'original', format: 'technical-post', pillar: 'rag-vector-db', text: base }] }, { actor: 'x-writer' });
  assert.equal(r1.ingested, 1);
  const id = r1.ids[0];

  // exact duplicate rejected
  const r2 = ingest.ingestPayload({ type: 'drafts', drafts: [{ kind: 'original', format: 'technical-post', pillar: 'rag-vector-db', text: base }] });
  assert.equal(r2.errors[0].code, 'DUPLICATE');

  // editor passes, then writer revises by id: status resets to draft, revision_count increments, editor state cleared
  let ed = ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: id, verdict: 'pass', notes: 'ok' }] });
  assert.equal(ed.updated, 1);
  assert.equal(getPost(id).status, 'ready');
  const revised = 'Retrieval quality changes when chunks are split at headings instead of fixed token windows; here is the recall I measured on my own docs.';
  const r3 = ingest.ingestPayload({ type: 'drafts', drafts: [{ id, kind: 'original', format: 'technical-post', pillar: 'rag-vector-db', text: revised }] }, { actor: 'x-writer' });
  assert.equal(r3.updated, 1);
  let p = getPost(id);
  assert.equal(p.status, 'draft');
  assert.equal(p.revision_count, 1);
  assert.equal(p.editor_verdict, null);
  assert.equal(p.editor_hash, null);

  // second new original allowed, third hits the daily cap
  const r4 = ingest.ingestPayload({ type: 'drafts', drafts: [{ kind: 'original', format: 'technical-post', pillar: 'mcp-tool-use', text: 'Second unique original about naming MCP tools after user intent rather than internal function names.' }] });
  assert.equal(r4.ingested, 1);
  const r5 = ingest.ingestPayload({ type: 'drafts', drafts: [{ kind: 'original', format: 'technical-post', pillar: 'mcp-tool-use', text: 'Third unique original about logging every MCP tool call so an agent failure can be replayed later.' }] });
  assert.equal(r5.errors[0].code, 'DRAFT_CAP');

  // revising an existing draft is still allowed at the cap
  const r6 = ingest.ingestPayload({ type: 'drafts', drafts: [{ id, kind: 'original', format: 'technical-post', pillar: 'rag-vector-db', text: revised + ' Measured on 40 docs.' }] });
  assert.equal(r6.updated, 1);
  p = getPost(id);
  assert.equal(p.revision_count, 2);
  assert.equal(p.status, 'draft');

  // near-duplicate in the same payload
  const r7 = ingest.ingestPayload({
    type: 'drafts',
    drafts: [
      { id, kind: 'thread', format: 'thread', pillar: 'ai-agents', title: 'Rewrite', tweets: ['A totally fresh part one about how MCP servers expose tools to coding agents through schemas.', 'A totally fresh part two about validating tool arguments before the handler runs.'] },
      { kind: 'thread', format: 'thread', pillar: 'ai-agents', tweets: ['A totally fresh part one about how MCP servers expose tools to coding agents through schemas.', 'A totally fresh part two about validating tool arguments before the handler runs.'] },
    ],
  });
  assert.equal(r7.updated, 1);
  assert.equal(r7.errors.length, 1);
  assert.equal(r7.errors[0].code, 'DUPLICATE');
  assert.equal(getPost(id).kind, 'thread');
  assert.equal(getPost(id).status, 'draft');
});

test('reply drafts: target rules, duplicate target, per-author and daily limits, opportunity linking', () => {
  ingest.ingestPayload({
    type: 'opportunities',
    items: [
      { tweet_id: '1111111111111111111', author_handle: 'alice_dev', tweet_text: 'Benchmarking local embeddings on CPU.', pillar: 'rag-vector-db' },
      { tweet_id: '2222222222222222222', author_handle: 'alice_dev', tweet_text: 'Another post by alice.', pillar: 'ai-agents' },
      { tweet_id: '3333333333333333333', author_handle: 'bob_builds', tweet_text: 'MCP servers in prod.', pillar: 'mcp-tool-use' },
    ],
  });
  let r = ingest.ingestPayload({
    type: 'replies',
    replies: [
      { target_tweet_id: '1111111111111111111', target_author: 'alice_dev', text: 'For CPU-only embedding benchmarks, batch size changed my throughput more than model choice; what batch size did you test?' },
      { target_tweet_id: 'not-a-number', target_author: 'alice_dev', text: 'A reply to an invalid target id should be rejected.' },
      { target_tweet_id: '1111111111111111111', target_author: 'alice_dev', text: 'A second reply to the same target should also be rejected.' },
      { target_tweet_id: '2222222222222222222', target_author: 'alice_dev', text: 'A reply to the same author on the same day hits the per-author limit.' },
      { target_tweet_id: '3333333333333333333', target_author: 'bob_builds', text: 'y'.repeat(281) },
    ],
  });
  assert.equal(r.ingested, 1);
  assert.deepEqual(r.errors.map((e) => e.code).sort(), ['AUTHOR_DAILY_LIMIT', 'DUPLICATE_TARGET', 'INVALID_TARGET', 'TOO_LONG']);

  r = ingest.ingestPayload({
    type: 'replies',
    replies: [{ target_tweet_id: '3333333333333333333', target_author: '@bob_builds', text: 'Logging tool inputs and outputs made MCP failures reproducible; are you redacting secrets before persisting traces?' }],
  });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  const rid = r.ids[0];
  const post = getPost(rid);
  assert.equal(post.kind, 'reply');
  assert.equal(post.status, 'draft');
  assert.equal(post.target_author, 'bob_builds');
  assert.equal(post.target_url, 'https://x.com/bob_builds/status/3333333333333333333');
  const opp = db.prepare('SELECT * FROM opportunities WHERE tweet_id = ?').get('3333333333333333333');
  assert.equal(opp.draft_id, rid);
  assert.equal(opp.status, 'drafted');
  const firstOpp = db.prepare('SELECT * FROM opportunities WHERE tweet_id = ?').get('1111111111111111111');
  assert.equal(firstOpp.status, 'drafted');

  // daily reply draft cap
  control.updateControl((c) => {
    c.limits.max_reply_drafts_per_day = 2;
    return c;
  });
  r = ingest.ingestPayload({ type: 'replies', replies: [{ target_tweet_id: '4444444444444444444', target_author: 'carol', text: 'A third reply draft today should hit the configured reply draft cap.' }] });
  assert.equal(r.errors[0].code, 'REPLY_DRAFT_CAP');
});

test('editor review: statuses, notes requirement, edits, hash binding, unknown posts', () => {
  const id = makeDraft('Draft one for editorial flow: a small eval harness caught a regression that manual spot checks missed.');
  let r = ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: id, verdict: 'revise' }] });
  assert.equal(r.errors[0].code, 'MISSING_NOTES');
  r = ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: id, verdict: 'revise', notes: 'Name the eval metric.' }] });
  assert.equal(r.updated, 1);
  assert.equal(getPost(id).status, 'needs_revision');
  assert.equal(getPost(id).editor_hash, null);
  r = ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: id, verdict: 'reject', notes: 'Off-topic.' }] });
  assert.equal(getPost(id).status, 'rejected');
  const d = ingest.ingestPayload({ type: 'drafts', drafts: [{ id, kind: 'original', format: 'technical-post', text: 'Rewritten text for a rejected draft should not be accepted by the writer.' }] });
  assert.equal(d.errors[0].code, 'NOT_EDITABLE');

  const id2 = makeDraft('Draft two for editorial flow: with a fifty line script we cut our retrieval eval time from minutes to seconds.');
  const tightened = 'We cut our retrieval eval from minutes to seconds with a 50-line caching script; the cache key was the part that mattered.';
  r = ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: id2, verdict: 'pass', notes: 'tightened', tweets: [tightened] }] });
  assert.equal(r.updated, 1);
  const p = getPost(id2);
  assert.equal(p.status, 'ready');
  assert.equal(p.text, tightened);
  assert.equal(p.editor_verdict, 'pass');
  assert.equal(p.editor_hash, util.contentHash([tightened]));
  assert.equal(p.approved_hash, null);

  r = ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: 'P-missing', verdict: 'pass' }] });
  assert.equal(r.errors[0].code, 'POST_NOT_FOUND');

  // invalid edited tweet is rejected and leaves the post unchanged
  r = ingest.ingestPayload({ type: 'editor_review', reviews: [{ post_id: id2, verdict: 'pass', notes: 'too long', tweets: ['z'.repeat(300)] }] });
  assert.equal(r.errors[0].code, 'TOO_LONG');
  assert.equal(getPost(id2).text, tightened);
});

test('research, learnings, people and plan payloads validate and dedupe', () => {
  let r = ingest.ingestPayload({
    type: 'research',
    items: [
      { title: 'Spec', url: 'https://example.com/spec', source_type: 'docs', published_at: '2026-12-01', pillar: 'mcp-tool-use', summary: 'Spec text', evidence_level: 'primary' },
      { title: 'Dup', url: 'https://example.com/spec' },
      { title: 'Bad', url: 'ftp://example.com/x' },
      { title: 'Bad evidence', url: 'https://example.com/paper', evidence_level: 'rumor' },
    ],
  });
  assert.equal(r.ingested, 1);
  assert.equal(r.skipped, 1);
  assert.deepEqual(r.errors.map((e) => e.code).sort(), ['INVALID_EVIDENCE', 'INVALID_URL']);

  r = ingest.ingestPayload({
    type: 'learnings',
    items: [
      { area: 'process', text: 'Drafting replies before reading the whole thread produced shallow replies.', evidence: 'manual review' },
      { area: 'process', text: 'Drafting replies before reading the whole thread produced shallow replies.' },
      { area: 'performance', text: 'short' },
      { area: 'bogus', text: 'This area is invalid and should be rejected.' },
    ],
  });
  assert.equal(r.ingested, 1);
  assert.equal(r.skipped, 1);
  assert.deepEqual(r.errors.map((e) => e.code).sort(), ['INVALID_AREA', 'TOO_SHORT']);

  r = ingest.ingestPayload({
    type: 'people',
    items: [
      { handle: '@Alice_Dev', name: 'Alice', bio: 'Builds local RAG tools', focus: 'RAG', follower_count: 1200, relation: 'discovered' },
      { handle: 'bad handle!', name: 'Nope' },
    ],
  });
  assert.equal(r.ingested, 1);
  assert.equal(r.errors[0].code, 'INVALID_HANDLE');
  assert.ok(db.prepare("SELECT 1 AS x FROM people WHERE handle = 'alice_dev'").get());

  r = ingest.ingestPayload({ type: 'opportunities', items: [{ tweet_id: 'abc', author_handle: 'alice_dev' }, { tweet_id: '5555555555555555555', author_handle: 'alice_dev', tweet_text: 'hello' }] });
  assert.equal(r.ingested, 1);
  assert.equal(r.errors[0].code, 'INVALID_TWEET_ID');

  r = ingest.ingestPayload({
    type: 'plan',
    strategy: { week_start: '2026-12-21', themes: ['agents'], posting_frequency: '1/day' },
    calendar: [
      { date: '2026-12-26', scheduled_time: '09:00', slot: 'main', pillar: 'ai-agents', format: 'technical-post', topic: 'Tool routing lessons' },
      { date: 'bad-date', topic: 'x' },
      { date: '2026-12-27', scheduled_time: '25:99', topic: 'x' },
      { date: '2026-12-27', topic: '' },
    ],
    experiments: [
      { name: 'Thread vs single', week_start: '2026-12-21', hypothesis: 'A 4-part breakdown earns more impressions', variable: 'format', variants: ['single', 'thread'], metric: 'impressions', status: 'planned' },
      { name: 'Bad status', status: 'maybe' },
    ],
  });
  assert.equal(r.ingested, 3);
  assert.deepEqual(r.errors.map((e) => e.code).sort(), ['INVALID_DATE', 'INVALID_STATUS', 'INVALID_TIME', 'MISSING_TOPIC']);
  const cal = db.prepare("SELECT * FROM calendar WHERE date = '2026-12-26'").get();
  assert.equal(cal.status, 'planned');
  assert.equal(cal.scheduled_time, '09:00');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM experiments').get().n, 1);
  const strategy = dbMod.getMetaJson('strategy_json');
  assert.equal(strategy.week_start, '2026-12-21');
  assert.deepEqual(strategy.themes, ['agents']);
});

test('ingestFile reads JSON files and reports useful errors', () => {
  const file = path.join(root, 'state', 'inbox', 'test-learnings.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ type: 'learnings', items: [{ area: 'strategy', text: 'Posting one concrete build note beat generic commentary in replies.' }] }));
  const r = ingest.ingestFile(file, { actor: 'x-strategist' });
  assert.equal(r.ingested, 1);
  assert.throws(() => ingest.ingestFile(path.join(root, 'missing.json')), (e) => e.code === 'FILE_NOT_FOUND');
});
