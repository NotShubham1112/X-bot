# Performance Learnings

<!-- Generated from state/x-growth.db by `node scripts/x.mjs memory render`. Structured data in SQLite is canonical; do not hand-edit this file. -->

## Account snapshots
| Taken (IST) | Source | Followers | Following | Posts | Refreshed impressions | Refreshed engagements |
|---|---|---|---|---|---|---|
| 2026-12-25T14:04 | browser_audit | 5 | 67 | — | 220 | 9 |
| 2026-12-25T14:06 | browser_refresh | 5 | 67 | — | — | — |

- Change since baseline: +0 followers

> "Refreshed impressions" are the sum for posts refreshed in that snapshot (not account-wide impressions; the account-level total is Premium-gated).

## Learnings
- None yet. Hypotheses only until supported by numbers.

## Experiments log
- None yet.

## Reports
- reports/audit-2026-12-25.md

## Notes on data (browser-only)
- Account-level analytics redirects to X Premium signup for this account, so daily account impressions / profile visits / link clicks are unavailable.
- Per-post analytics (Post Analytics dialog) shows Impressions, Engagements, Detail expands, Profile visits and like/repost/reply counts. Link clicks and bookmarks were not exposed (observed 2026-12-25).
- Posts without per-post analytics have only visible likes/replies/reposts; impressions are reported as unavailable, never estimated.
- Small samples are hypotheses, not findings.
