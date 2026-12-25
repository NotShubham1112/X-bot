---
description: Refresh browser-only X analytics and render memory (read-only on X; requires recorded consent)
agent: build
---

Run the read-only browser refresh for the existing `@notshubhamdev` session, then summarize what changed:

1. `node scripts/x.mjs metrics refresh --max-posts 10`
2. `node scripts/x.mjs audit --days 365 --scrolls 12 --analytics-posts 10` $ARGUMENTS

If the CLI reports that consent is not granted, stop and tell the human to run `node scripts/x.mjs consent grant --by "<name>" --yes` themselves if they consent; do not grant it for them. If a browser op reports login/CAPTCHA/rate limit/timeout, stop and report the error verbatim — never attempt to bypass it or use another browser tool on x.com.

Summarize honestly from CLI output only: followers/following, latest audit report path, refreshed post count, any new mentions, and data gaps (account analytics unavailable = Premium-gated; link clicks/bookmarks/quotes unavailable). Never invent numbers. Do not publish, approve, schedule, or edit code/config.
