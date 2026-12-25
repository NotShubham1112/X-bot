---
description: EMERGENCY STOP — stop all scheduled phases and browser actions immediately
agent: build
---

The human invoked the emergency stop. Run exactly:

`node scripts/x.mjs stop --reason "$ARGUMENTS"`

(If no reason was given, use `--reason "manual emergency stop"`.)

Then confirm from the output: the `state/STOP` file now exists, control is paused, installed XGrowth scheduled tasks were disabled, and autopublish is off. Run `node scripts/x.mjs status` and report the stop/pause/consent/autopublish lines.

Do NOT resume, publish, approve, or modify anything else. Remind the operator that `node scripts/x.mjs resume` is needed to clear the stop.
