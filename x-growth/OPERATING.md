# OPERATING — x-growth

Daily runbook for the supervised `@notshubhamdev` X growth system.

## Core principle

Agents may research, draft, and review. **Humans control consent, approval, scheduling, and emergency stop.** The browser is real; every publish is a real X action.

## Normal day (automated)

With consent granted and tasks installed, Windows Task Scheduler runs:

| IST | Phase | What happens |
|---:|---|---|
| 09:00 | Monitor | Refresh profile/post metrics + mentions (browser read-only), then `x-analytics` records observations/learnings/opportunities. |
| 09:30 | Research | `x-researcher` finds verifiable developments and ingests sourced `research` items. |
| 10:30 | Content | `x-strategist` plans week/calendar/experiments; `x-writer` drafts 1–2 posts/threads; `x-editor` passes/revises/rejects. |
| 11:30 | Engage | `x-engagement` finds conversations and drafts replies; `x-editor` reviews reply drafts; `x-networking` updates people memory. |
| 13:00 | Publish | Deterministic `publish-due` publishes any *approved + scheduled + due* item (single click, verified). `x-manager` summarizes. |
| 13:30 | Review | Refresh metrics, write Sunday weekly report, `x-analytics` records learnings/experiments, `x-manager` handoff summary. |

Each phase is checkpointed in SQLite (`checkpoints`) and lock-protected. A completed agent step is not rerun the same day unless you use `--force`.

## Human review workflow

### 1) See what needs attention

```powershell
node scripts/x.mjs status
node scripts/x.mjs drafts
node scripts/x.mjs drafts --status ready
```

Or in OpenCode: `/x-status`, `/x-review`.

### 2) Review a ready draft

A draft becomes `ready` only after an `x-editor` pass whose hash matches the exact text. Review:
- Is the claim true and sourced (`source_refs`, `claim_notes`, `memory/RESEARCH_MEMORY.md`, `memory/PROJECTS.md`)?
- Does it sound like the account (concrete, technical, no AI filler/bait/hashtag piles)?
- Is it original and not repetitive (`memory/CONTENT_HISTORY.md`)?
- For replies: does it add real value to that specific conversation? no generic praise, no promo, no invented experience?
- Length: <= 280 weighted chars per tweet (URL counts as 23).

### 3) Approve (human only)

```powershell
node scripts/x.mjs approve <post-id> --by "Shubham Kambli"
```

Rules:
- Approval is bound to the exact editor-passed text hash.
- Replies **always** require human approval.
- If the text is edited/revised after approval, approval is invalidated and the item must be re-reviewed/re-approved.

### 4) Schedule

```powershell
node scripts/x.mjs schedule <post-id> --at "2026-12-26 09:30"   # IST
node scripts/x.mjs schedule <post-id> --at "09:30"              # today/tomorrow IST
node scripts/x.mjs schedule <post-id> --at "now"                # due immediately
```

### 5) Publish

Publishing happens automatically on the publish phase when an item is due. You can also run manually:

```powershell
node scripts/x.mjs publish <post-id> --dry-run   # fills composer, verifies, CLEARS (no click)
node scripts/x.mjs publish <post-id>             # real publish (must be due/scheduled/approved)
node scripts/x.mjs publish-due                   # publish all due approved items
```

The publisher:
- checks consent/stop/caps;
- requires editor pass + human approval;
- runs a dry-run composer check;
- clicks Post/Reply once;
- verifies the new post appears on the profile/replies timeline;
- marks `published` with URL on success;
- marks `uncertain` if the click may have happened but verification failed (no auto-retry).

### 6) Handle uncertain posts

`uncertain` means **maybe posted**. Never assume it posted.

```powershell
node scripts/x.mjs drafts --status uncertain
# Manually check X in the browser, then:
node scripts/x.mjs resolve <post-id> --published --url "https://x.com/notshubhamdev/status/<id>"
# or
node scripts/x.mjs resolve <post-id> --not-published
```

## Approve/schedule/publish command reference

```powershell
node scripts/x.mjs drafts [--status ready|approved|scheduled|published|uncertain|draft|needs_revision|rejected] [--kind original|thread|reply] [--json]
node scripts/x.mjs approve <post-id> --by "<name>"
node scripts/x.mjs schedule <post-id> --at "<YYYY-MM-DD HH:MM|HH:MM|now>"
node scripts/x.mjs publish <post-id> --dry-run
node scripts/x.mjs publish <post-id> [--now]
node scripts/x.mjs publish-due
node scripts/x.mjs resolve <post-id> --published --url "<tweet url>"
node scripts/x.mjs resolve <post-id> --not-published
```

## Emergency stop

```powershell
node scripts/x.mjs stop --reason "captcha / suspicious activity / manual pause"
```

This immediately:
- writes `state/STOP`;
- pauses control and clears autopublish;
- disables installed XGrowth scheduled tasks (records which were disabled).

Resume:

```powershell
node scripts/x.mjs resume
```

`resume` clears STOP/pause and re-enables tasks that were disabled by stop. It does **not** grant consent.

## Consent and autopublish

```powershell
node scripts/x.mjs consent show
node scripts/x.mjs consent grant --by "Shubham Kambli" --yes
node scripts/x.mjs consent revoke

node scripts/x.mjs autopublish status
node scripts/x.mjs autopublish on --yes --by "Shubham Kambli"   # originals/threads only
node scripts/x.mjs autopublish off
```

Autopublish ON means: editor-passed originals/threads that are scheduled may be published by the publish phase without per-post human approval. **Replies still always require human approval.** Default is OFF.

## Manual phase runs

```powershell
node scripts/x.mjs phase monitor
node scripts/x.mjs phase research
node scripts/x.mjs phase content
node scripts/x.mjs phase engage
node scripts/x.mjs phase publish
node scripts/x.mjs phase review
node scripts/x.mjs phase <name> --force   # rerun even if today's checkpoint exists
node scripts/x.mjs phase <name> --print   # print prompts only, do not run
```

## Reports and memory

```powershell
node scripts/x.mjs report weekly
node scripts/x.mjs report weekly --week 2026-W52 --print
node scripts/x.mjs memory render
node scripts/x.mjs memory show account
node scripts/x.mjs memory show performance
node scripts/x.mjs runs --limit 20
node scripts/x.mjs events --limit 50
```

Memory files in `memory/` are rendered from SQLite. `memory/PROJECTS.md` is human-curated and is the only source for "I built..." claims.

## Content rules (enforced by prompts + ingest)

- Original, technical, specific. One idea per post.
- Evidence first: cite primary sources (`source_refs`). No invented numbers/news/quotes/benchmarks.
- No generic AI filler, motivational fluff, engagement bait, hashtag piles, copied posts, or repetitive hooks.
- First person only for verified project facts in `memory/PROJECTS.md`.
- Replies must add concrete value to the specific conversation; no "Great post!"; no promo unless directly relevant; <= 280 chars.
- Dedupe against recent drafts/published posts (ingest rejects duplicates).

## Troubleshooting

| Symptom | Action |
|---|---|
| `NO_CONSENT` | `node scripts/x.mjs consent grant --by "<name>" --yes` |
| `STOPPED` / paused | `node scripts/x.mjs resume` (check consent/autopublish after) |
| CAPTCHA / login / suspicious activity | Stop; resolve manually in the real browser profile; never bypass. |
| `BROWSER_HARNESS_MISSING` | Fix `X_GROWTH_BROWSER_EXE` / browser-use venv path. |
| X selector failure / `BROWSER_OP_FAILED` | Check `state/logs/browser.log`; update `scripts/py/x_browser_ops.py` selectors; re-run read-only check. |
| Post marked `uncertain` | Manually verify on X; use `resolve`. |
| Duplicate draft rejected | Edit topic/text or revise existing draft; check `memory/CONTENT_HISTORY.md`. |
| Over length | Shorten; remember URLs count as 23 weighted chars. |
| No analytics / null metrics | Expected for unavailable fields; do not estimate. |
| Scheduled tasks didn't run | `node scripts/x.mjs tasks status`; check Windows Task Scheduler history; confirm consent not revoked and not stopped. |

## Operator checklist before enabling autopublish

- Leave it OFF unless you have reviewed several days of drafts.
- Confirm editor passes are consistently accurate.
- Confirm dry-run publish works.
- Keep replies human-approved (system enforces this).
- Keep emergency stop command ready: `node scripts/x.mjs stop --reason "manual"`.
