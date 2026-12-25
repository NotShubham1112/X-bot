---
description: Inspect or manage the Windows Task Scheduler jobs (run /x-tasks status | install | remove | disable | enable)
agent: build
---

The human invoked the x-growth schedule command with arguments: `$ARGUMENTS`

Map the argument to the CLI (default to `status` when empty):
- `status` → `node scripts/x.mjs tasks status`
- `install` → `node scripts/x.mjs tasks install`
- `dry-run` → `node scripts/x.mjs tasks install --dry-run`
- `remove` → `node scripts/x.mjs tasks remove`
- `disable` → `node scripts/x.mjs tasks disable`
- `enable` → `node scripts/x.mjs tasks enable`

Run only the single matching command, then report the resulting installed-task list / state (tasks `XGrowth-Monitor`, `XGrowth-Research`, `XGrowth-Content`, `XGrowth-Engage`, `XGrowth-Publish`, `XGrowth-Review`, their daily start times in IST, repetition every 15 minutes for 5 hours, and whether `disabled_by_stop` is set). If the argument is anything else, show `node scripts/x.mjs tasks status` and ask the human which of the six subcommands they meant.

Do NOT grant consent, enable autopublish, approve, schedule posts, publish, or edit config by hand. Remind that installed tasks stay inert until the human records consent.
