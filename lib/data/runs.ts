import type { RunLog, Stage, StageStatus, WorkflowRun } from '@/lib/types'

export interface StageDef {
  key: string
  name: string
  description: string
  ownerAgentId: string
}

export const STAGE_DEFS: StageDef[] = [
  {
    key: 'research',
    name: 'Research',
    description: 'Collect and verify primary sources for the operating day',
    ownerAgentId: 'tech-researcher',
  },
  {
    key: 'topics',
    name: 'Topic selection',
    description: 'Choose five briefs with distinct angles and pillars',
    ownerAgentId: 'strategist',
  },
  {
    key: 'writing',
    name: 'Writing',
    description: 'Draft five posts from the approved briefs',
    ownerAgentId: 'writer',
  },
  {
    key: 'svg',
    name: 'SVG design',
    description: 'Author one original graphic per post',
    ownerAgentId: 'svg-designer',
  },
  {
    key: 'png',
    name: 'PNG rendering',
    description: 'Render PNG previews and validate dimensions',
    ownerAgentId: 'svg-designer',
  },
  {
    key: 'review',
    name: 'Quality review',
    description: 'Fact-check claims, score copy and approve designs',
    ownerAgentId: 'fact-checker',
  },
  {
    key: 'slack',
    name: 'Slack delivery',
    description: 'Deliver the finished package to the Slack channel',
    ownerAgentId: 'slack-delivery',
  },
]

type StageSpec = Partial<Omit<Stage, 'key' | 'name' | 'description' | 'ownerAgentId'>> & {
  status: StageStatus
}

function buildStages(specs: Record<string, StageSpec>): Stage[] {
  return STAGE_DEFS.map((def) => {
    const spec = specs[def.key] ?? { status: 'queued' as StageStatus }
    return {
      ...def,
      status: spec.status,
      progress: spec.progress ?? (spec.status === 'complete' ? 100 : 0),
      durationMs: spec.durationMs ?? null,
      completedTasks: spec.completedTasks ?? 0,
      totalTasks: spec.totalTasks ?? 0,
      startedAt: spec.startedAt ?? null,
      error: spec.error,
    }
  })
}

function log(
  id: string,
  time: string,
  stage: string,
  level: RunLog['level'],
  agent: string,
  message: string,
): RunLog {
  return { id, time, stage, level, agent, message }
}

const todaysRun: WorkflowRun = {
  id: 'run-20261225',
  date: '2026-12-25',
  startedAt: '2026-12-25T10:00:00Z',
  endedAt: null,
  durationMs: null,
  status: 'running',
  trigger: 'schedule',
  postsCreated: 5,
  svgsGenerated: 5,
  pngsRendered: 5,
  costUsd: 2.41,
  slack: {
    status: 'pending',
    channel: '#content-daily',
    deliveredAt: null,
    message: 'Waiting for quality review to resolve post 04.',
  },
  stages: buildStages({
    research: {
      status: 'complete',
      progress: 100,
      durationMs: 184_000,
      completedTasks: 14,
      totalTasks: 14,
      startedAt: '2026-12-25T10:00:06Z',
    },
    topics: {
      status: 'complete',
      progress: 100,
      durationMs: 52_000,
      completedTasks: 5,
      totalTasks: 5,
      startedAt: '2026-12-25T10:03:08Z',
    },
    writing: {
      status: 'complete',
      progress: 100,
      durationMs: 378_000,
      completedTasks: 5,
      totalTasks: 5,
      startedAt: '2026-12-25T10:03:52Z',
    },
    svg: {
      status: 'complete',
      progress: 100,
      durationMs: 282_000,
      completedTasks: 5,
      totalTasks: 5,
      startedAt: '2026-12-25T10:15:30Z',
    },
    png: {
      status: 'complete',
      progress: 100,
      durationMs: 69_000,
      completedTasks: 5,
      totalTasks: 5,
      startedAt: '2026-12-25T10:27:12Z',
    },
    review: {
      status: 'running',
      progress: 60,
      durationMs: 130_000,
      completedTasks: 3,
      totalTasks: 5,
      startedAt: '2026-12-25T10:33:20Z',
      error: 'Post 04: benchmark claim needs a second source before delivery.',
    },
    slack: {
      status: 'queued',
      progress: 0,
      completedTasks: 0,
      totalTasks: 1,
    },
  }),
  logs: [
    log('l-1225-01', '2026-12-25T10:00:00Z', 'research', 'info', 'Content Manager', 'Daily run opened — 5 posts requested for 2026-12-25.'),
    log('l-1225-02', '2026-12-25T10:00:06Z', 'research', 'info', 'Technical Researcher', 'Query set prepared from the content pillars.'),
    log('l-1225-03', '2026-12-25T10:03:00Z', 'research', 'success', 'Technical Researcher', '14 sources saved, 3 duplicates dropped.'),
    log('l-1225-04', '2026-12-25T10:03:52Z', 'topics', 'success', 'Content Strategist', '5 briefs approved across 4 categories.'),
    log('l-1225-05', '2026-12-25T10:10:10Z', 'writing', 'success', 'Content Writer', 'All 5 drafts written.'),
    log('l-1225-06', '2026-12-25T10:12:40Z', 'writing', 'success', 'Content Editor', 'Editor pass complete — 5 versions saved.'),
    log('l-1225-07', '2026-12-25T10:15:30Z', 'svg', 'info', 'Visual Researcher', 'Design briefs written: 5 distinct layout types.'),
    log('l-1225-08', '2026-12-25T10:27:10Z', 'svg', 'success', 'SVG Designer', '5 / 5 SVG assets written.'),
    log('l-1225-09', '2026-12-25T10:30:02Z', 'png', 'success', 'SVG Designer', '5 / 5 PNG previews rendered at 1800px wide.'),
    log('l-1225-10', '2026-12-25T10:33:20Z', 'review', 'info', 'Creative Director', 'All 5 designs approved for hierarchy and palette.'),
    log('l-1225-11', '2026-12-25T10:34:40Z', 'review', 'warning', 'Fact Checker', 'Post 04: "38% of wall-clock time" rests on a single unverified source.'),
    log('l-1225-12', '2026-12-25T10:35:00Z', 'slack', 'info', 'Content Manager', 'Slack delivery held until review completes.'),
  ],
}

const historicalRuns: WorkflowRun[] = [
  {
    id: 'run-20261224',
    date: '2026-12-24',
    startedAt: '2026-12-24T10:00:00Z',
    endedAt: '2026-12-24T10:13:42Z',
    durationMs: 822_000,
    status: 'completed',
    trigger: 'schedule',
    postsCreated: 4,
    svgsGenerated: 4,
    pngsRendered: 4,
    costUsd: 2.18,
    slack: {
      status: 'delivered',
      channel: '#content-daily',
      deliveredAt: '2026-12-24T10:31:00Z',
      message: '4 posts and 4 graphics delivered.',
    },
    stages: buildStages({
      research: { status: 'complete', durationMs: 201_000, completedTasks: 12, totalTasks: 12, startedAt: '2026-12-24T10:00:05Z' },
      topics: { status: 'complete', durationMs: 48_000, completedTasks: 4, totalTasks: 5, startedAt: '2026-12-24T10:03:26Z' },
      writing: { status: 'complete', durationMs: 296_000, completedTasks: 4, totalTasks: 4, startedAt: '2026-12-24T10:04:14Z' },
      svg: { status: 'complete', durationMs: 214_000, completedTasks: 4, totalTasks: 4, startedAt: '2026-12-24T10:09:10Z' },
      png: { status: 'complete', durationMs: 52_000, completedTasks: 4, totalTasks: 4, startedAt: '2026-12-24T10:12:44Z' },
      review: { status: 'complete', durationMs: 11_000, completedTasks: 4, totalTasks: 4, startedAt: '2026-12-24T10:13:36Z' },
      slack: { status: 'complete', durationMs: 8_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-24T10:30:52Z' },
    }),
    logs: [
      log('l-1224-01', '2026-12-24T10:00:00Z', 'research', 'info', 'Content Manager', 'Daily run opened — 5 posts requested.'),
      log('l-1224-02', '2026-12-24T10:03:26Z', 'research', 'success', 'Technical Researcher', '12 sources saved.'),
      log('l-1224-03', '2026-12-24T10:04:14Z', 'topics', 'warning', 'Content Strategist', '4 of 5 briefs approved — fifth angle duplicated a Dec 18 topic.'),
      log('l-1224-04', '2026-12-24T10:09:10Z', 'writing', 'success', 'Content Writer', '4 drafts written.'),
      log('l-1224-05', '2026-12-24T10:12:44Z', 'svg', 'success', 'SVG Designer', '4 SVG assets written.'),
      log('l-1224-06', '2026-12-24T10:13:36Z', 'png', 'success', 'SVG Designer', '4 PNG previews rendered.'),
      log('l-1224-07', '2026-12-24T10:13:42Z', 'review', 'success', 'Fact Checker', 'All claims verified. Quality score mean 9.1.'),
      log('l-1224-08', '2026-12-24T10:31:00Z', 'slack', 'success', 'Slack Delivery', 'Package delivered to #content-daily.'),
    ],
  },
  {
    id: 'run-20261223',
    date: '2026-12-23',
    startedAt: '2026-12-23T10:00:00Z',
    endedAt: '2026-12-23T10:07:51Z',
    durationMs: 471_000,
    status: 'completed',
    trigger: 'manual',
    postsCreated: 1,
    svgsGenerated: 1,
    pngsRendered: 1,
    costUsd: 0.71,
    slack: {
      status: 'delivered',
      channel: '#content-daily',
      deliveredAt: '2026-12-23T10:24:00Z',
      message: '1 post and 1 graphic delivered.',
    },
    stages: buildStages({
      research: { status: 'complete', durationMs: 96_000, completedTasks: 8, totalTasks: 8, startedAt: '2026-12-23T10:00:04Z' },
      topics: { status: 'complete', durationMs: 41_000, completedTasks: 1, totalTasks: 5, startedAt: '2026-12-23T10:01:40Z' },
      writing: { status: 'complete', durationMs: 142_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-23T10:02:21Z' },
      svg: { status: 'complete', durationMs: 108_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-23T10:04:43Z' },
      png: { status: 'complete', durationMs: 38_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-23T10:06:31Z' },
      review: { status: 'complete', durationMs: 42_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-23T10:07:09Z' },
      slack: { status: 'complete', durationMs: 8_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-23T10:23:52Z' },
    }),
    logs: [
      log('l-1223-01', '2026-12-23T10:00:00Z', 'research', 'info', 'Content Manager', 'Manual single-post run started by Avery Kim.'),
      log('l-1223-02', '2026-12-23T10:01:40Z', 'topics', 'warning', 'Content Strategist', '4 of 5 drafts rejected by the originality gate (≥0.86 similarity).'),
      log('l-1223-03', '2026-12-23T10:07:09Z', 'review', 'success', 'Fact Checker', '1 post approved with 3 attached sources.'),
      log('l-1223-04', '2026-12-23T10:24:00Z', 'slack', 'success', 'Slack Delivery', 'Package delivered to #content-daily.'),
    ],
  },
  {
    id: 'run-20261222',
    date: '2026-12-22',
    startedAt: '2026-12-22T10:00:00Z',
    endedAt: '2026-12-22T10:17:20Z',
    durationMs: 1_040_000,
    status: 'failed',
    trigger: 'schedule',
    postsCreated: 1,
    svgsGenerated: 1,
    pngsRendered: 1,
    costUsd: 0.94,
    slack: {
      status: 'failed',
      channel: '#content-daily',
      deliveredAt: null,
      message: 'Slack API returned 403 for the configured channel.',
    },
    stages: buildStages({
      research: { status: 'complete', durationMs: 164_000, completedTasks: 9, totalTasks: 9, startedAt: '2026-12-22T10:00:06Z' },
      topics: { status: 'complete', durationMs: 44_000, completedTasks: 1, totalTasks: 5, startedAt: '2026-12-22T10:02:50Z' },
      writing: { status: 'complete', durationMs: 188_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-22T10:03:34Z' },
      svg: { status: 'complete', durationMs: 126_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-22T10:06:42Z' },
      png: { status: 'complete', durationMs: 44_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-22T10:08:48Z' },
      review: { status: 'complete', durationMs: 51_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-22T10:09:32Z' },
      slack: {
        status: 'failed',
        progress: 100,
        durationMs: 6_000,
        completedTasks: 0,
        totalTasks: 1,
        startedAt: '2026-12-22T10:17:14Z',
        error: 'Slack API returned 403 — the connected app is missing chat:write for #content-daily.',
      },
    }),
    logs: [
      log('l-1222-01', '2026-12-22T10:00:00Z', 'research', 'info', 'Content Manager', 'Daily run opened — 5 posts requested.'),
      log('l-1222-02', '2026-12-22T10:02:50Z', 'topics', 'warning', 'Content Strategist', 'Originality gate rejected 4 of 5 drafts.'),
      log('l-1222-03', '2026-12-22T10:09:32Z', 'review', 'success', 'Fact Checker', 'Post approved: "Sandboxes you can trust".'),
      log('l-1222-04', '2026-12-22T10:17:14Z', 'slack', 'error', 'Slack Delivery', 'Slack API returned 403 — missing chat:write scope.'),
      log('l-1222-05', '2026-12-22T10:17:20Z', 'slack', 'error', 'Content Manager', 'Run ended with failure at Slack delivery. Package saved locally.'),
    ],
  },
  {
    id: 'run-20261221',
    date: '2026-12-21',
    startedAt: '2026-12-21T10:00:00Z',
    endedAt: '2026-12-21T10:06:40Z',
    durationMs: 400_000,
    status: 'completed',
    trigger: 'manual',
    postsCreated: 1,
    svgsGenerated: 1,
    pngsRendered: 1,
    costUsd: 0.63,
    slack: {
      status: 'delivered',
      channel: '#content-daily',
      deliveredAt: '2026-12-21T10:19:00Z',
      message: '1 post and 1 graphic delivered.',
    },
    stages: buildStages({
      research: { status: 'complete', durationMs: 88_000, completedTasks: 7, totalTasks: 7, startedAt: '2026-12-21T10:00:04Z' },
      topics: { status: 'complete', durationMs: 36_000, completedTasks: 1, totalTasks: 5, startedAt: '2026-12-21T10:01:32Z' },
      writing: { status: 'complete', durationMs: 121_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-21T10:02:08Z' },
      svg: { status: 'complete', durationMs: 98_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-21T10:04:09Z' },
      png: { status: 'complete', durationMs: 36_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-21T10:05:47Z' },
      review: { status: 'complete', durationMs: 17_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-21T10:06:23Z' },
      slack: { status: 'complete', durationMs: 8_000, completedTasks: 1, totalTasks: 1, startedAt: '2026-12-21T10:18:52Z' },
    }),
    logs: [
      log('l-1221-01', '2026-12-21T10:00:00Z', 'research', 'info', 'Content Manager', 'Manual single-post run started by Avery Kim.'),
      log('l-1221-02', '2026-12-21T10:06:23Z', 'review', 'success', 'Creative Director', 'Design approved: fan-out map, 5.1 KB SVG.'),
      log('l-1221-03', '2026-12-21T10:19:00Z', 'slack', 'success', 'Slack Delivery', 'Package delivered to #content-daily.'),
    ],
  },
  {
    id: 'run-20261220',
    date: '2026-12-20',
    startedAt: '2026-12-20T10:00:00Z',
    endedAt: '2026-12-20T10:00:14Z',
    durationMs: 14_000,
    status: 'failed',
    trigger: 'schedule',
    postsCreated: 0,
    svgsGenerated: 0,
    pngsRendered: 0,
    costUsd: 0,
    slack: {
      status: 'not_scheduled',
      channel: '#content-daily',
      deliveredAt: null,
      message: null,
    },
    stages: buildStages({
      research: {
        status: 'failed',
        progress: 0,
        durationMs: 14_000,
        completedTasks: 0,
        totalTasks: 10,
        startedAt: '2026-12-20T10:00:00Z',
        error: 'Kilo AI Gateway returned 401 — gateway credentials are not configured for this project.',
      },
    }),
    logs: [
      log('l-1220-01', '2026-12-20T10:00:00Z', 'research', 'info', 'Content Manager', 'Daily run opened — 5 posts requested.'),
      log('l-1220-02', '2026-12-20T10:00:14Z', 'research', 'error', 'Technical Researcher', 'Kilo AI Gateway returned 401 — no credentials configured.'),
      log('l-1220-03', '2026-12-20T10:00:14Z', 'research', 'error', 'Content Manager', 'Run halted before research produced any sources.'),
    ],
  },
  {
    id: 'run-20261219',
    date: '2026-12-19',
    startedAt: '2026-12-19T10:00:00Z',
    endedAt: '2026-12-19T10:05:21Z',
    durationMs: 321_000,
    status: 'paused',
    trigger: 'schedule',
    postsCreated: 0,
    svgsGenerated: 0,
    pngsRendered: 0,
    costUsd: 0.12,
    slack: {
      status: 'not_scheduled',
      channel: '#content-daily',
      deliveredAt: null,
      message: null,
    },
    stages: buildStages({
      research: { status: 'complete', durationMs: 171_000, completedTasks: 10, totalTasks: 10, startedAt: '2026-12-19T10:00:05Z' },
      topics: { status: 'complete', durationMs: 52_000, completedTasks: 5, totalTasks: 5, startedAt: '2026-12-19T10:02:56Z' },
      writing: {
        status: 'paused',
        progress: 40,
        durationMs: 98_000,
        completedTasks: 2,
        totalTasks: 5,
        startedAt: '2026-12-19T10:03:48Z',
        error: 'Paused by Avery Kim during writing.',
      },
    }),
    logs: [
      log('l-1219-01', '2026-12-19T10:00:00Z', 'research', 'info', 'Content Manager', 'Daily run opened — 5 posts requested.'),
      log('l-1219-02', '2026-12-19T10:03:48Z', 'writing', 'info', 'Content Writer', 'Drafting 5 posts from briefs.'),
      log('l-1219-03', '2026-12-19T10:05:21Z', 'writing', 'warning', 'Content Manager', 'Run paused by operator. Two drafts saved.'),
    ],
  },
]

export const runs: WorkflowRun[] = [todaysRun, ...historicalRuns]

export function getRunById(id: string): WorkflowRun | undefined {
  return runs.find((r) => r.id === id)
}

export function getRunByDate(date: string): WorkflowRun | undefined {
  return runs.find((r) => r.date === date)
}

export function getTodaysRun(): WorkflowRun {
  return todaysRun
}
