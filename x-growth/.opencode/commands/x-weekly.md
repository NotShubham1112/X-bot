---
description: Generate and explain the weekly performance report (run with /x-weekly [YYYY-MM-DD or YYYY-Www])
agent: build
---

Generate the weekly report and interpret it honestly.

1. Run `node scripts/x.mjs report weekly --week "$ARGUMENTS" --print` (if `$ARGUMENTS` is empty, omit `--week` so it uses the latest week with data; if `--week` errors, run `node scripts/x.mjs report weekly --print` and mention the issue).
2. Run `node scripts/x.mjs status` and `node scripts/x.mjs tasks status`.

Summarize:
- Posts published in the window with verified metrics (impressions, likes, replies, reposts, engagements, profile visits, detail expands) and which metrics are **unavailable** (account analytics, link clicks, bookmarks, quotes).
- Comparison to the audit baseline — explicitly state that with a tiny audience, differences are directional hypotheses, not statistical proof.
- Experiments and their status/results from memory (if shown in the report).
- Concrete, single-variable suggestions for next week (do not invent numbers or results).

Do NOT edit memory, approve, schedule, or publish. Read-only analysis.
