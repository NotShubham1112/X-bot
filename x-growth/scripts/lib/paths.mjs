import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Project root. X_GROWTH_ROOT lets tests and sandboxes run against an isolated copy. */
export const ROOT = process.env.X_GROWTH_ROOT ? path.resolve(process.env.X_GROWTH_ROOT) : DEFAULT_ROOT;

export const P = {
  root: ROOT,
  config: path.join(ROOT, 'config'),
  control: path.join(ROOT, 'config', 'control.json'),
  envFile: path.join(ROOT, '.env'),
  state: path.join(ROOT, 'state'),
  db: path.join(ROOT, 'state', 'x-growth.db'),
  stop: path.join(ROOT, 'state', 'STOP'),
  inbox: path.join(ROOT, 'state', 'inbox'),
  processed: path.join(ROOT, 'state', 'processed'),
  logs: path.join(ROOT, 'state', 'logs'),
  locks: path.join(ROOT, 'state', 'locks'),
  scheduler: path.join(ROOT, 'state', 'scheduler'),
  audited: path.join(ROOT, 'state', 'audit-latest.json'),
  browserScript: path.join(DEFAULT_ROOT, 'scripts', 'py', 'x_browser_ops.py'),
  browserLog: path.join(ROOT, 'state', 'logs', 'browser.log'),
  memory: path.join(ROOT, 'memory'),
  reports: path.join(ROOT, 'reports'),
  scripts: path.join(ROOT, 'scripts'),
  tasks: path.join(ROOT, 'scripts', 'tasks'),
};

export const MEMORY_FILES = {
  account: 'ACCOUNT_CONTEXT.md',
  style: 'WRITING_STYLE.md',
  strategy: 'CONTENT_STRATEGY.md',
  history: 'CONTENT_HISTORY.md',
  research: 'RESEARCH_MEMORY.md',
  networking: 'NETWORKING_MEMORY.md',
  performance: 'PERFORMANCE_LEARNINGS.md',
};

export const PHASES = ['monitor', 'research', 'content', 'engage', 'publish', 'review'];

export function ensureDirs() {
  for (const dir of [P.config, P.state, P.inbox, P.processed, P.logs, P.locks, P.scheduler, P.memory, P.reports, P.tasks]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
