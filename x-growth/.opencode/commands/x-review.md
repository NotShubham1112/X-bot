---
description: Review drafts, reply drafts and the publishing queue (read-only; never approves)
agent: build
---

Help the human review the x-growth publishing queue. Do NOT approve, schedule, publish, resolve, or edit anything — only read and present.

Run:
1. `node scripts/x.mjs drafts --json`
2. `node scripts/x.mjs status`

Then present, grouped by status:
- **ready** (editor-passed, awaiting human approval): for each, show id, kind (original/thread/reply), pillar, format, age, the **full text** (every thread/reply part), `source_refs`, `claim_notes`, and editor notes. For reply drafts also show `target_url` and `target_author`.
- **approved** (need a schedule): ids + times if already scheduled.
- **scheduled** (upcoming publish time in IST).
- **uncertain** (a click was attempted but not verified): id, text preview, scheduled time — these MUST be checked manually on X; never claim they were published.
- **needs_revision** / **draft**: ids + editor notes (waiting for writer revision).
- **published** recently: id + url + published_at.

For each `ready` item, end the line with the exact commands the human would run themselves if they approve:
`node scripts/x.mjs approve <id> --by "<your name>"`
`node scripts/x.mjs schedule <id> --at "YYYY-MM-DD HH:MM"`

Flag anything that looks risky: unsupported claims, invented experience not in memory/PROJECTS.md, duplicate topics, engagement bait, or a reply that adds no real value. $ARGUMENTS
