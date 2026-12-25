/**
 * Shared test helpers. Tests set X_GROWTH_ROOT to a throwaway directory BEFORE
 * importing project modules (dynamic import after freshRoot()).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function freshRoot(prefix = 'xgrowth-test-') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  process.env.X_GROWTH_ROOT = root;
  process.env.X_BROWSER_HANDLE = 'testhandle';
  delete process.env.X_GROWTH_STOP;
  return root;
}

export function removeRoot(root) {
  try {
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    /* Windows may keep WAL handles briefly; temp dir is harmless */
  }
}

/**
 * In-memory mock of the browser adapter used by publisher/analytics/ops tests.
 * Supports dry-run and live publish, timeline verification, and failure modes.
 */
export function mockBrowser(opts = {}) {
  const timeline = [];
  const calls = [];
  let counter = 880000000000000000n;
  const nextId = () => String(counter++);
  const browser = {
    timeline,
    calls,
    publishCalls: () => calls.filter((c) => c.op === 'publish'),
    livePublishCalls: () => calls.filter((c) => c.op === 'publish' && c.dryRun === false),
    addTimelineTweet(t) {
      timeline.unshift({ handle: 'testhandle', ...t });
    },
    async whoami() {
      calls.push({ op: 'whoami' });
      return {
        ok: true,
        handle: 'testhandle',
        name: 'Test Handle',
        profile: {
          name: 'Test Handle',
          bio: 'Building AI agents in public.',
          followers: opts.followers ?? 5,
          following: opts.following ?? 67,
          posts_count: null,
          category: 'Entrepreneur',
          location: 'Mumbai',
          website: 'github.com/example',
        },
      };
    },
    async profile({ handle, tab } = {}) {
      calls.push({ op: 'profile', tab });
      const wantReplies = tab === 'replies';
      const tweets = timeline.filter((t) => (wantReplies ? Boolean(t.isReply) : !t.isReply));
      return { ok: true, handle, tweets: tweets.map(({ isReply, ...rest }) => ({ ...rest })) };
    },
    async mentions() {
      calls.push({ op: 'mentions' });
      return { ok: true, tweets: opts.mentions || [] };
    },
    async analytics({ tweetId } = {}) {
      calls.push({ op: 'analytics', tweetId });
      if (opts.analytics) return opts.analytics(tweetId);
      return { ok: true, available: false, reason: 'analytics dialog not exposed for this post', metrics: null };
    },
    async search({ query, mode } = {}) {
      calls.push({ op: 'search', query, mode });
      return { ok: true, query, mode, tweets: opts.searchResults || [] };
    },
    async tweet({ url, tweetId } = {}) {
      calls.push({ op: 'tweet', url, tweetId });
      return { ok: true, tweets: opts.tweetResults || [] };
    },
    async user({ handle } = {}) {
      calls.push({ op: 'user', handle });
      return { ok: true, profile: { handle, name: 'Some Dev', bio: 'builds AI tools', followers: 100 } };
    },
    async publish(payload) {
      calls.push({ op: 'publish', ...payload });
      if (payload.dryRun) {
        if (opts.dryFail) {
          const e = new Error('submit button disabled (mock)');
          e.code = 'SUBMIT_DISABLED';
          e.result = { clickAttempted: false, clicked: false };
          throw e;
        }
        return {
          ok: true,
          dryRun: true,
          filled: true,
          textVerified: true,
          mode: payload.mode,
          parts: payload.texts.length,
          button: { text: payload.mode === 'thread' ? 'Post all' : payload.mode === 'reply' ? 'Reply' : 'Post' },
        };
      }
      if (opts.onLive) opts.onLive(payload);
      if (opts.liveFailBeforeClick) {
        const e = new Error('rate limited before click (mock)');
        e.code = 'RATE_LIMITED';
        e.result = { clickAttempted: false, clicked: false };
        throw e;
      }
      if (opts.throwAfterClick) {
        const e = new Error('harness crashed after click (mock)');
        e.code = 'BROWSER_TIMEOUT';
        e.result = { clickAttempted: true, clicked: true };
        throw e;
      }
      if (!opts.noTweetAppear) {
        for (const text of payload.texts) {
          timeline.unshift({
            id: opts.fixedId || nextId(),
            handle: 'testhandle',
            text,
            url: `https://x.com/testhandle/status/${opts.fixedId || 'new'}`,
            timeLabel: 'now',
            datetime: null,
            metrics: { likes: 0, replies: 0, reposts: 0 },
            isReply: payload.mode === 'reply',
          });
        }
      }
      return { ok: true, clicked: true, probablySent: !opts.notProbablySent, mode: payload.mode, parts: payload.texts.length };
    },
  };
  return browser;
}
