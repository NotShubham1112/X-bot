# AGENTS.md — x-growth (multi-agent X growth system for @notshubhamdev)

This project runs 8 OpenCode specialist agents through a deterministic pipeline to grow the **existing** X
account `@notshubhamdev` ("Building AI Agents, Developer Tools and Open-Source AI Systems") by publishing
original technical work and genuinely useful, human-approved replies.

**Everything on X happens through a real logged-in browser session via `browser-use` / `browser-harness`.
There is no X API, no OAuth, and no passwords/OTP/cookies are ever requested or stored.**

## Non-negotiable rules (agents + humans)

1. **Existing account only.** Never create another X account. Never modify the profile, header, bio, handle or password.
2. **Browser only.** X is accessed only through `node scripts/x.mjs <browser-command>`, which drives `browser-harness`. Agents must not use Playwright/MCP/webfetch to touch x.com. If a browser op hits login, CAPTCHA, rate limit, suspicious-activity or timeout, **stop and report — never bypass**.
3. **No secret handling.** Never ask for or print passwords, OTPs, session cookies, or `.env` contents.
4. **No fabricated facts.** Never invent news, metrics, benchmarks, quotes, dates, sources, or personal experiences. Metrics that are unavailable (account analytics = Premium-gated; link clicks/bookmarks/quotes not exposed) are reported as **unavailable** — never estimated.
5. **First person only for verified facts** in `memory/PROJECTS.md` and this account's own posts/research.
6. **Agents never publish, approve, schedule, or change control.** The pipeline is:
   `agent payload → state/inbox/*.json → node scripts/x.mjs ingest` (validated) → SQLite `state/x-growth.db`
   → **editor pass** (`x-editor`, status `ready`) → **human approval** (`approve <id> --by "<name>"`)
   → **human schedule** (`schedule <id> --at "YYYY-MM-DD HH:MM"`) → `publish-due` (single click, verified) .
   Autopublish is **OFF** by default. If a human explicitly turns it on (`autopublish on --yes`), it applies only
   to editor-passed *original posts/threads* that are already scheduled; **replies always need human approval**.
7. **No automation of likes, follows, reposts, bookmarks, DMs, or mass outreach.** No engagement bait,
   hashtag piles, generic AI filler, motivational fluff, copied text or repetitive hooks. No cold-DM outreach.
8. **Write scope for agents:** only files under `state/inbox/`; shell only `node scripts/x.mjs …`.
   Never edit `config/control.json`, `.env`, `scripts/`, `.opencode/`, `memory/*.md` (memory markdown is rendered from SQLite with `memory render`).
9. **Everything is logged.** Browser ops in `state/logs/browser.log`, audit trail in SQLite `actions`, phase runs in `state/logs/phase-*.log`.

## Account snapshot (verified 2026-12-25, see `memory/PROJECTS.md` & `memory/ACCOUNT_CONTEXT.md`)
- Handle `@notshubhamdev` (Shubham Kambli) · bio: "Building AI agents & decision systems in public. CSE undergrad | Open-source | Startups. Sharing lessons on systems, math & shipping."
- Small account: **5 followers, 67 following, 140 historical posts** — treat every metric difference as a small-sample hypothesis, never proof.
- Positioning: **"Building AI Agents, Developer Tools and Open-Source AI Systems."**
- Pillars: `ai-agents`, `opencode-coding-agents`, `mcp-tool-use`, `rag-vector-db`, `llm-infra-local`, `open-source-ai`, `ai-experiments`, `dev-tools-projects`.
- Formats: `technical-post`, `educational`, `thread`, `project-update`, `engineering-breakdown`, `technical-opinion`, `tool-comparison`, `research-explainer`, `experiment-lesson`.

## Memory files (rendered — read them, don't edit)
| File | Contents |
|---|---|
| `memory/ACCOUNT_CONTEXT.md` | Profile facts, metrics snapshot, posting frequency recommendation, data gaps |
| `memory/WRITING_STYLE.md` | Observed voice from historical posts |
| `memory/CONTENT_STRATEGY.md` | Positioning, weekly strategy, calendar, experiments |
| `memory/CONTENT_HISTORY.md` | Every post draft/approved/scheduled/published with text + status |
| `memory/RESEARCH_MEMORY.md` | Sourced research items (URL + date + claims) |
| `memory/NETWORKING_MEMORY.md` | People, opportunities, reply drafts |
| `memory/PERFORMANCE_LEARNINGS.md` | Metrics snapshots, post metrics, learnings |
| `memory/PROJECTS.md` | **Static, human-curated** verified project facts (only source for "I built…" claims) |

## The 8 agents (`.opencode/agents/*.md`)
| Agent | Phase(s) | Produces |
|---|---|---|
| `x-manager` | publish, review | Operator summaries/handoffs only (no posts) |
| `x-researcher` | research | 6–12 sourced `research` items |
| `x-strategist` | content | Weekly `plan` (strategy + calendar + experiments) |
| `x-writer` | content | 1–2 `drafts` (originals/threads) from calendar + research |
| `x-engagement` | engage | 6–15 `opportunities` + 3–6 `replies` drafts |
| `x-networking` | engage | 3–8 `people` items (+ optional learnings) |
| `x-analytics` | monitor, review | `learnings`, experiments, monitor `opportunities`/≤3 replies |
| `x-editor` | content, engage | `editor_review` verdicts: pass / revise / reject |

Daily schedule (Asia/Kolkata, **5 hours total**, Windows Task Scheduler tasks, repeat every 15 min for 5 h):
`09:00 monitor (30m)` → `09:30 research (60m)` → `10:30 content (60m)` → `11:30 engage (90m)` → `13:00 publish (30m)` → `13:30 review (30m)`.
Each phase has its own checkpoint rows, lock, timeout and per-phase agent run budget. `publish-due` runs
deterministically on every publish-phase tick; metrics refresh runs before the monitor and review agents.

## Commands
```powershell
node scripts/x.mjs status                 # dashboard: consent, stop, autopublish, caps, pipeline, runs
node scripts/x.mjs doctor                 # preflight health checks
node scripts/x.mjs consent show           # consent scope
node scripts/x.mjs consent grant --by "<name>" --yes   # human only — records explicit consent
node scripts/x.mjs consent revoke         # revoke + pause + autopublish off
node scripts/x.mjs stop --reason "..."    # EMERGENCY STOP: STOP file + pause + disables scheduled tasks
node scripts/x.mjs resume                 # clear stop/pause (re-enables tasks if stop disabled them)
node scripts/x.mjs autopublish status|on --yes|off
node scripts/x.mjs audit                  # read-only browser audit → reports/audit-<date>.md + memory
node scripts/x.mjs metrics refresh        # browser metrics snapshot
node scripts/x.mjs drafts [--status S] [--kind K] [--json]
node scripts/x.mjs approve <id> --by "<name>"      # human approval bound to editor-passed text hash
node scripts/x.mjs schedule <id> --at "YYYY-MM-DD HH:MM" | "HH:MM" | "now"
node scripts/x.mjs publish <id> --dry-run          # fill composer, verify, clear (NO click)
node scripts/x.mjs publish <id> --now | publish-due # one live click, then verify
node scripts/x.mjs resolve <id> --published --url "<url>" | --not-published
node scripts/x.mjs phase <monitor|research|content|engage|publish|review> [--force] [--print]
node scripts/x.mjs tasks status|install [--dry-run]|remove|disable|enable
node scripts/x.mjs report weekly [--week …] | memory render|show <name>|path | runs | events
node scripts/x.mjs ingest <file.json> | ingest --all
node scripts/x.mjs search|tweet|user|profile|mentions|whoami|analytics   # browser read-only
```
`.opencode/commands/*.md` expose safe operator shortcuts (`/x-status`, `/x-review`, `/x-stop`, `/x-resume`, `/x-audit`, `/x-weekly`, `/x-tasks`).

## Payloads (agents write `state/inbox/<kind>-<name>.json`, then `node scripts/x.mjs ingest <file>`)
- `research`: `{type:"research",items:[{title,url,source_type(docs|github|paper|article|tweet|other),published_at,pillar?,summary,why_it_matters?,evidence_level(primary|reputable|community|unverified),claims[],...}]}`
- `drafts`: `{type:"drafts",drafts:[{kind:"original"|"thread",pillar,format,title,text | tweets[2..7],source_refs[],claim_notes?,experiment?}]}`
- `replies`: `{type:"replies",replies:[{target_tweet_id,target_author,target_url,text,pillar?,claim_notes?,source_refs[]}]}`
- `opportunities`: `{type:"opportunities",items:[{tweet_id,author_handle,author_name?,tweet_url,tweet_text,conversation_context?,why_relevant,pillar?}]}`
- `people`: `{type:"people",items:[{handle,name?,bio?,focus?,follower_count?,relevance?,relation?,notes?,url?,...}]}`
- `learnings`: `{type:"learnings",items:[{area:"performance"|"research"|"process"|"account"|"writing_style"|"strategy",text,evidence?,...}]}`
- `plan`: `{type:"plan",strategy:{week_start,positioning,posting_frequency,themes[],notes},calendar:[{date,scheduled_time,slot,pillar,format,topic,notes}],experiments:[{week_start,name,hypothesis,variable,variants[],metric,status,result?,decision?}]}`
- `editor_review`: `{type:"editor_review",reviews:[{post_id,verdict:"pass"|"revise"|"reject",notes?,tweets?[],...}]}`

`ingest` validates schema/enums/URLs, weighted length (URL=23, emoji/CJK=2; ≤280 per tweet), duplicates,
daily draft caps (default 2 original drafts/day, 10 reply drafts/day, 1 reply per target/author per day),
and hash-binds editor passes to the exact text.

## Publishing safety gates
1. `assertOperational()` — recorded consent, no STOP file, not paused (`X_GROWTH_STOP=1` also forces stop).
2. Editor `pass` whose `editor_hash` matches `contentHash(tweets)`.
3. Human approval (`approved_hash` matches current text, `approved_by` set) — always for replies.
4. Scheduled time reached (`scheduled_for`; `publish-due` runs on publish ticks and daily).
5. Daily caps: originals/threads/replies/`x_writes` (default 25/day; uncertain counts) / `x_reads` (400/day).
6. Dry-run composer check first, then a **single** click on Post / Reply; post-verify via profile/replies timeline matching text.
7. Unverified or failed click → status `uncertain` (never auto-retried; resolve manually with `resolve <id> --published --url …` or `--not-published`). Stale `publishing` rows (>10 min) recover to `uncertain`.

## Data limits to remember
- Account-level analytics (`/i/account_analytics`) is Premium-gated → unavailable.
- Per-post analytics dialog exposes likes, replies, reposts, impressions, engagements, detail expands, profile visits; **link clicks, bookmarks, quotes are not exposed → stored `null` / unavailable**.
- Audience is tiny (5 followers): a 1–2 like difference is noise. Report honestly, propose hypotheses + weekly experiments.

## Layout
```
scripts/x.mjs                main CLI (control, browser, pipeline, schedule, reports)
scripts/lib/*.mjs            control, db, xbrowser, publisher, ops, audit, analytics, ingest, memory, report, metrics, util, env, paths
scripts/py/x_browser_ops.py  browser-harness python ops (profile, whoami, user, search, tweet, mentions, analytics, publish)
config/control.json          consent, stop/pause, autopublish, limits, schedule phases
state/x-growth.db            SQLite: posts, research, opportunities, people, calendar, experiments, learnings, snapshots, actions (audit), runs, checkpoints, usage, baseline_tweets, meta
state/inbox|processed|logs|locks|scheduler   agent payloads, processed payloads, logs, locks, installed task metadata
tests/                       47 node:test tests against isolated roots (mock browser + fake OpenCode runner)
.opencode/agents|commands    OpenCode agents + slash commands
memory/ reports/             rendered markdown memory + audit/weekly reports
```
See `README.md` (overview), `SETUP.md` (install & first run), `OPERATING.md` (daily runbook, approvals, stop, troubleshooting).
