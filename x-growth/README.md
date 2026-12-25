# x-growth — supervised multi-agent X growth system

`x-growth` is a browser-only, supervised growth system for the existing X account **`@notshubhamdev`** (Shubham Kambli).

It uses:
- **OpenCode agents** (8 specialist roles) for research, planning, writing, editing, engagement drafting, networking memory, analytics, and operator summaries.
- **`browser-use` / `browser-harness`** for real browser reads/writes on X (no X API, no OAuth).
- **SQLite + rendered markdown memory** for durable state.
- **Windows Task Scheduler** for a persistent 5-hour daily workflow (Asia/Kolkata).
- **Human approval gates** before any post/reply is published.

> Positioning: **Building AI Agents, Developer Tools and Open-Source AI Systems.**

## What this system does

- Audits the existing X account from the real logged-in browser session and stores a baseline.
- Researches current, verifiable developments (official docs, GitHub, papers, reputable publications, X conversations) and stores sourced notes.
- Turns research + performance evidence into a weekly plan, calendar slots, and single-variable experiments.
- Drafts original technical posts/threads in the account's voice (grounded in `memory/PROJECTS.md` and cited research).
- Discovers relevant X conversations and drafts **personalized reply drafts** for human review.
- Runs an editor pass (pass/revise/reject). Editor pass makes a draft `ready` — it does **not** approve or publish.
- Publishes only approved, scheduled, due items through a single browser click, then verifies the result.
- Refreshes per-post metrics, writes weekly reports, and renders memory markdown from SQLite.
- Logs every browser action/attempt, ingest, approval and publish attempt.

## What this system will NOT do

- No X API, no OAuth app, no API keys required for X.
- Never asks for or stores passwords, OTPs, or session cookies.
- Never creates another X account and never edits the profile/bio/handle.
- Never auto-likes, auto-follows, auto-reposts, auto-bookmarks, auto-DMs, or does mass outreach.
- Never bypasses login/CAPTCHA/rate-limit/suspicious-activity checks.
- Never fabricates metrics, news, quotes, sources, or personal experiences.
- Never publishes a reply without explicit human approval (`--by "<name>"`).
- Never publishes an original/thread unless editor-passed and human-approved (or autopublish explicitly enabled by a human for scheduled originals/threads only — replies still require approval). **Autopublish is OFF by default.**

## The 8 agents

| Agent | Role |
|---|---|
| `x-manager` | Operator handoffs/summaries; never publishes/approves/changes control |
| `x-researcher` | Verifiable research items with URLs/dates/evidence |
| `x-strategist` | Weekly strategy, calendar, single-variable experiments |
| `x-writer` | Original technical drafts/threads grounded in memory + sources |
| `x-engagement` | Finds relevant conversations and drafts reply drafts (no posting) |
| `x-networking` | Maintains people/relationship memory (no DMs/follows) |
| `x-analytics` | Interprets metrics honestly; records learnings/experiments |
| `x-editor` | Pass/revise/reject drafts and reply drafts; never approves/publishes |

Agent definitions: `.opencode/agents/*.md`. Operator slash commands: `.opencode/commands/*.md`.

## Daily workflow (Asia/Kolkata, 5 hours)

All tasks repeat every 15 minutes for a 5-hour window (catch-up / checkpoint resume) but each phase is checkpointed so completed agent work is not repeated.

| Task | Start (IST) | Duration | Agents / action |
|---|---:|---:|---|
| `XGrowth-Monitor` | 09:00 | 30m | refresh metrics/mentions → `x-analytics` monitor |
| `XGrowth-Research` | 09:30 | 60m | `x-researcher` |
| `XGrowth-Content` | 10:30 | 60m | `x-strategist` → `x-writer` → `x-editor` |
| `XGrowth-Engage` | 11:30 | 90m | `x-engagement` → `x-editor` (replies) → `x-networking` |
| `XGrowth-Publish` | 13:00 | 30m | deterministic `publish-due` → `x-manager` summary |
| `XGrowth-Review` | 13:30 | 30m | refresh metrics + weekly report (Sun) → `x-analytics` → `x-manager` |

## Safety model

1. **Consent gate:** browser operations and phases refuse to run until a human records explicit consent (`consent grant --by "<name>" --yes`).
2. **Emergency stop:** `node scripts/x.mjs stop --reason "..."` writes `state/STOP`, pauses control, and disables installed scheduled tasks. Resume with `resume`.
3. **Editor gate:** a draft must have an editor `pass` whose hash matches the exact text.
4. **Human approval gate:** `approve <id> --by "<name>"` binds approval to the exact editor-passed text hash. Replies always require this. If text changes, approval is invalidated.
5. **Schedule gate:** only approved+scheduled+due items are eligible; `publish-due` publishes due items.
6. **Publish verification:** dry-run composer check, then one click, then verify by finding the new post on the profile/replies timeline. If unverified, status becomes `uncertain` (never auto-retried); resolve manually.
7. **Caps:** originals/threads/replies per day, browser read/write caps, agent-run cap, per-phase timeouts.
8. **Audit trail:** SQLite `actions` table + `state/logs/*`.

## Quick start

```powershell
cd "D:\PVTstar\X bot\x-growth"
node --version                 # >= 22.5
node scripts/x.mjs doctor
node scripts/x.mjs status

# 1) Human records explicit consent (required before any browser/phase run)
node scripts/x.mjs consent grant --by "Shubham Kambli" --yes

# 2) Run a read-only audit (browser-only, no posting)
node scripts/x.mjs audit

# 3) Install the daily scheduled tasks (Windows Task Scheduler)
node scripts/x.mjs tasks install
node scripts/x.mjs tasks status

# 4) Review drafts produced by agents
node scripts/x.mjs drafts
node scripts/x.mjs approve <post-id> --by "Shubham Kambli"
node scripts/x.mjs schedule <post-id> --at "2026-12-26 09:30"

# Emergency stop / resume
node scripts/x.mjs stop --reason "pause"
node scripts/x.mjs resume
```

See **[SETUP.md](SETUP.md)** and **[OPERATING.md](OPERATING.md)**.

## Project layout

```text
x-growth/
  AGENTS.md                     system rules for all agents
  .opencode/
    opencode.jsonc
    agents/                     8 OpenCode agent definitions
    commands/                   safe operator slash commands
  config/
    control.json                consent/stop/autopublish/limits/schedule
  memory/                       rendered markdown memory (from SQLite) + PROJECTS.md
  reports/                      audit/weekly reports
  scripts/
    x.mjs                       main CLI
    lib/                        control/db/xbrowser/publisher/ops/audit/...
    py/x_browser_ops.py         browser-harness Python ops
  state/
    x-growth.db                 SQLite (canonical state)
    inbox/                      agent JSON payloads (write-only agent output)
    processed/                  ingested payloads
    logs/                       browser/phase logs
    locks/                      browser/phase locks
    scheduler/installed.json    scheduled task metadata
  tests/                        node:test suites (isolated temp roots)
```

## Data limitations (honest)

- **Account-level analytics are unavailable** for this account (X Premium-gated `/i/account_analytics` redirect observed). The system reports this as unavailable.
- **Per-post analytics dialog** exposes impressions, engagements, detail expands, profile visits, likes, replies, reposts. **Link clicks, bookmarks, and quotes are not exposed** by that dialog and are stored as `null` / unavailable.
- The account is small (audit baseline: 5 followers, 67 following, 120 original posts sampled). Metric differences are treated as **small-sample hypotheses**, not proof.
- Browser scraping depends on X's DOM; selectors may break if X changes its UI. Failures are logged and surfaced.

## Verification evidence (2026-12-25)

- `node --test tests/`: **47 passed, 0 failed** (isolated temp roots; mocked browser/OpenCode runner).
- `node scripts/x.mjs doctor`: core checks passed (Node 26.14.0, OpenCode CLI, browser-harness, browser script, inbox, SQLite, 8 agent defs).
- `opencode debug agents`: all 8 `x-*` agents discovered as subagents using `opencode/deepseek-v4.1-flash-free`.
- Live read-only browser audit completed for `@notshubhamdev` (consent temporarily granted, then revoked): profile/metrics sampled, report written to `reports/audit-2026-12-25.md`, memory rendered, metrics refresh recorded.
- Windows Task Scheduler tasks installed (`XGrowth-Monitor/Research/Content/Engage/Publish/Review`, daily IST, 15-min repeat for 5h). `phase monitor` confirmed **blocked without consent**.
- Final control state left safe: consent revoked, autopublish OFF, not paused, no STOP file.

## License / ownership

Private operator system for the `@notshubhamdev` account. Review `OPERATING.md` before enabling consent or publishing.
