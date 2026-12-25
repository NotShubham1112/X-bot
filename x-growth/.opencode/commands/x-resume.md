---
description: Resume after an emergency stop or pause (clears STOP/pause; re-enables tasks only if stop disabled them)
agent: build
---

The human asked to resume x-growth. Run `node scripts/x.mjs resume`, then `node scripts/x.mjs status`.

Report: whether the `state/STOP` file is cleared, whether pause is cleared, whether scheduled tasks were re-enabled (only those disabled by the stop), and the current consent + autopublish state. Note that if consent was revoked, phases and browser operations will still refuse to run until the human explicitly runs `node scripts/x.mjs consent grant --by "<name>" --yes`.

Do NOT grant consent, enable autopublish, approve, schedule, or publish anything.
