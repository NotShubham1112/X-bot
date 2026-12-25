# X agent team for OpenCode

## Setup
1. Needs Node.js and OpenCode. Unzip this folder; do not merge it into your global config.
2. In the Chrome or Edge profile where X is logged in, install "Playwright Extension" by Microsoft from the Chrome Web Store.
3. Edge only: add "--browser", "msedge" to the command list in opencode.json.
4. Run `opencode` in this folder. When the browser asks, pick the X tab and allow the connection.
5. Run `/x-setup`. Then `/x-daily` each day.

## Approvals
Write "approve D1". OpenCode also prompts before each click or type: choose Allow once, NEVER Allow always.
Read the element named in the prompt and reject anything that is not the composer or Post/Reply.

## Limits
- Subagents have no click or type tool. The manager does, behind the prompt; "no follow, DM or profile edit" for the manager rests on its instructions and on you reading the prompt.
- X's automation rules forbid scripting the website and warn of permanent suspension. This includes browsing by agent.
  To lower the risk of automated posting, set both `playwright_browser_click` and `playwright_browser_type` to `deny` in x-manager.md and post through the links the manager gives you.
