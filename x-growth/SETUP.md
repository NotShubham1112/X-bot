# SETUP — x-growth

This guide sets up the browser-only, supervised X growth system for the existing `@notshubhamdev` account.

## Prerequisites

- **Windows** with PowerShell / Task Scheduler (`schtasks`).
- **Node.js >= 22.5** (uses built-in `node:sqlite`). Verified with Node 26.x.
- **OpenCode CLI** installed and available (`opencode --version`). Agents use model `opencode/deepseek-v4.1-flash-free` (set in `.opencode/agents/*.md`).
- **browser-use / browser-harness** available at `D:\PVTstar\browser-use\.venv\Scripts\browser-harness.exe` (or set `X_GROWTH_BROWSER_EXE`).
- The target X account (`@notshubhamdev`) is already logged in inside the browser profile used by browser-harness. **Do not provide passwords, OTPs, or cookies to this system.**

## Install / verify

```powershell
cd "D:\PVTstar\X bot\x-growth"
node --version
opencode --version
node scripts/x.mjs doctor
node scripts/x.mjs status
```

`doctor` should report the browser harness, browser script, SQLite, inbox dir, and 8 agent definitions. `consent` will be false until you grant it (that is the safe default).

## Environment (`.env`, optional)

Copy `.env.example` to `.env` only if you need overrides. Defaults work when the repo lives at `D:\PVTstar\X bot\x-growth` and browser-harness lives at the sibling `D:\PVTstar\browser-use` checkout.

```powershell
Copy-Item .env.example .env
```

Supported variables:

| Variable | Default | Purpose |
|---|---|---|
| `X_GROWTH_ROOT` | repo root | Isolate state (tests/sandboxes) |
| `X_GROWTH_BROWSER_EXE` | `D:\PVTstar\browser-use\.venv\Scripts\browser-harness.exe` | browser-harness executable |
| `X_GROWTH_BROWSER_SCRIPT` | `scripts/py/x_browser_ops.py` | Python ops script |
| `X_GROWTH_BROWSER_USER_DATA_DIR` | browser-harness default profile | use an already-logged-in X profile |
| `X_GROWTH_OPENCODE_BIN` | `opencode` on PATH / known install | OpenCode CLI |
| `X_GROWTH_TZ` | `Asia/Kolkata` | schedule/report timezone |

Never put X passwords, OTPs, cookies, or API keys in `.env`.

## First-run checklist (safe order)

### 1) Confirm safe default state

```powershell
node scripts/x.mjs consent show
node scripts/x.mjs status
node scripts/x.mjs doctor
```

Expected safe default: consent not granted, autopublish OFF, not paused, no STOP file.

### 2) Record explicit consent (human only)

This is required before any browser read/write or any scheduled phase run. It records an audit trail in `config/control.json`.

```powershell
node scripts/x.mjs consent grant --by "Shubham Kambli" --yes
node scripts/x.mjs consent show
```

The consent scope (printed by the command) covers: read the logged-in X account via browser-harness; store local research/drafts/metrics/logs; publish original posts/threads/replies only after editor pass + required human approval (autopublish only when explicitly enabled, and replies always need approval); run scheduled OpenCode phases with bounded time/budget; no likes/follows/reposts/DMs/profile edits.

To revoke at any time:

```powershell
node scripts/x.mjs consent revoke
```

`consent revoke` also pauses and turns autopublish off.

### 3) Run the read-only account audit

With consent granted and the X session already logged in:

```powershell
node scripts/x.mjs audit
node scripts/x.mjs metrics refresh
node scripts/x.mjs memory render
```

Outputs:
- `reports/audit-YYYY-MM-DD.md` (human-readable baseline)
- `state/audit-latest.json` (raw audit data)
- `memory/*.md` rendered from SQLite (ACCOUNT_CONTEXT, WRITING_STYLE, PERFORMANCE_LEARNINGS, etc.)

If browser-harness reports login required, CAPTCHA, suspicious activity, rate limit, or timeout: **stop**. Log in manually in the normal browser profile used by browser-harness, resolve any CAPTCHA yourself, then retry later. Do not bypass.

### 4) Install scheduled tasks

```powershell
node scripts/x.mjs tasks install --dry-run   # preview
node scripts/x.mjs tasks install             # real install
node scripts/x.mjs tasks status
```

This creates 6 Windows Task Scheduler tasks (`XGrowth-Monitor/Research/Content/Engage/Publish/Review`) that run daily at 09:00/09:30/10:30/11:30/13:00/13:30 IST, repeating every 15 minutes for 5 hours.

Tasks are inert when consent is not granted or when STOP/paused is active.

### 5) (Optional) Verify OpenCode agent discovery

```powershell
opencode debug agents
```

You should see the 8 project agents: `x-manager`, `x-researcher`, `x-strategist`, `x-writer`, `x-engagement`, `x-networking`, `x-analytics`, `x-editor` (subagents, `opencode/deepseek-v4.1-flash-free`).

## Safety defaults

- `autopublish`: **OFF**
- `consent`: **not granted** until you grant it
- `paused`: false; `state/STOP`: absent
- replies: **always human-approved**
- daily caps: 1 original, 1 thread, 10 reply publishes, 2 original drafts, 10 reply drafts, 25 X writes, 400 X reads, 14 agent runs

## Reset to a safe state

```powershell
node scripts/x.mjs stop --reason "manual pause"
# or
node scripts/x.mjs consent revoke
node scripts/x.mjs autopublish off
node scripts/x.mjs tasks disable
```

To fully remove scheduled tasks:

```powershell
node scripts/x.mjs tasks remove
```

## Troubleshooting

- **`NO_CONSENT` / phase blocked**: grant consent explicitly (`consent grant --by ... --yes`).
- **`STOPPED`**: run `node scripts/x.mjs resume` (and re-grant consent if it was revoked).
- **Browser login/CAPTCHA/rate limit**: resolve manually in the browser profile; do not automate bypass. Re-run later.
- **`BROWSER_HARNESS_MISSING`**: set `X_GROWTH_BROWSER_EXE` in `.env` to the real `browser-harness.exe`.
- **OpenCode not found**: install OpenCode CLI or set `X_GROWTH_OPENCODE_BIN`.
- **Task Scheduler permission errors**: run PowerShell as a user with permission to create scheduled tasks; use `tasks install --dry-run` to inspect commands.
- **Stale uncertain publish**: inspect the X profile manually. Then `node scripts/x.mjs resolve <id> --published --url "https://x.com/..."` or `--not-published`.
- **Analytics unavailable**: expected for this account (Premium-gated account analytics; link clicks/bookmarks/quotes not exposed). The system records `unavailable`/`null`.
