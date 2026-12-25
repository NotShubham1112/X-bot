---
description: Run x-growth status, doctor and task checks; show what is installed and inert until consent is granted
agent: build
---

Run the following read-only checks and give a short setup verification report:

1. `node scripts/x.mjs consent show`
2. `node scripts/x.mjs status`
3. `node scripts/x.mjs doctor`
4. `node scripts/x.mjs tasks status`
5. `node scripts/x.mjs tasks install --dry-run`

Report: is the system in the safe default state (consent NOT granted, autopublish OFF, no STOP, not paused)?
Are all 6 scheduled tasks (XGrowth-Monitor/Research/Content/Engage/Publish/Review) installed and enabled?
Do the browser harness, OpenCode CLI, Node version and the 8 agent files pass doctor?
List any failed check with its exact fix command for the human (e.g. `node scripts/x.mjs tasks install`).

Do NOT run tasks install for real, grant consent, change autopublish, or modify any file. $ARGUMENTS
