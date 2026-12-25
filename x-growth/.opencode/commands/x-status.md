---
description: Show x-growth status, health checks and recent runs (read-only)
agent: build
---

Check the x-growth system state. Run these read-only commands in the project directory and summarize for the operator:

1. `node scripts/x.mjs status`
2. `node scripts/x.mjs doctor`
3. `node scripts/x.mjs runs --limit 8`
4. `node scripts/x.mjs tasks status`

Report concisely:
- Consent state (granted/revoked), emergency stop / pause state, autopublish state (should normally be OFF).
- Installed scheduled tasks and whether any are missing.
- Today's phase checkpoints / runs: which succeeded, failed, timed out or were skipped.
- Anything waiting on a human: `ready` drafts (need approval), `approved` (need schedule), `scheduled` upcoming, `uncertain` (need manual verification on X).
- Any failing doctor checks with the exact next command.

Do NOT approve, schedule, publish, grant consent, change control, or edit any files.
