import type { Integration } from '@/lib/types'

/**
 * Static integration metadata only. The Integrations page overlays live server-side
 * configuration state; this module never reads or stores credential values.
 */
export const integrations: Integration[] = [
  {
    id: 'kilo',
    name: 'Kilo AI Gateway',
    category: 'Model routing & billing',
    description:
      'Routes server-side inference requests, records actual token and reported cost usage, and applies a hard per-request output-token ceiling.',
    status: 'unconfigured',
    lastCheckedAt: null,
    lastSuccessAt: null,
    requiredEnv: [
      { name: 'KILO_API_KEY', description: 'Server-side gateway key with inference access. Never exposed to the browser.', required: true },
      { name: 'KILO_DEFAULT_MODEL', description: 'Default provider/model ID. Defaults to the configured server-side model when omitted.', required: false },
      { name: 'KILO_MAX_OUTPUT_TOKENS', description: 'Hard per-request completion-token ceiling. Defaults to 2,048.', required: false },
    ],
    missingConfig: ['KILO_API_KEY'],
    docsUrl: 'https://kilo.ai/docs/gateway',
    usedBy: ['All 11 agents', 'Model Usage', 'Workflow Runs'],
    notes: 'Inference requests use the fixed Kilo Gateway HTTPS endpoint. API keys stay server-side; the test sends one fixed prompt capped at 16 output tokens, may incur a small model charge, and writes returned usage to Supabase.',
  },
  {
    id: 'supabase',
    name: 'Supabase',
    category: 'Database & storage',
    description:
      'Stores posts, research sources, designs, runs and brand memory. Asset files will live in Supabase Storage; the UI already reads through a typed data layer.',
    status: 'unconfigured',
    lastCheckedAt: null,
    lastSuccessAt: null,
    requiredEnv: [
      { name: 'NEXT_PUBLIC_SUPABASE_URL', description: 'Project URL used by the server and the browser client.', required: true },
      { name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', description: 'Public anon key. Row Level Security must be enabled on every table.', required: true },
      { name: 'SUPABASE_SERVICE_ROLE_KEY', description: 'Server-only key for workflow writes. Never sent to the client.', required: true },
    ],
    missingConfig: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'],
    docsUrl: 'https://supabase.com/docs',
    usedBy: ['Content Library', 'Research Library', 'Design Library', 'Brand Memory', 'Workflow Runs'],
    notes: 'Service-role key is server-side only. Until connected, every screen reads from the sample repository in lib/data.',
  },
  {
    id: 'slack',
    name: 'Slack',
    category: 'Delivery',
    description:
      'Receives the daily content package — five posts with PNG previews — in one message per run and records the delivery timestamp.',
    status: 'unconfigured',
    lastCheckedAt: null,
    lastSuccessAt: null,
    requiredEnv: [
      { name: 'SLACK_BOT_TOKEN', description: 'Bot token with chat:write and files:write scopes.', required: true },
      { name: 'SLACK_CHANNEL_ID', description: 'Channel that receives the daily package.', required: true },
    ],
    missingConfig: ['SLACK_BOT_TOKEN', 'SLACK_CHANNEL_ID'],
    docsUrl: 'https://api.slack.com/messaging',
    usedBy: ['Slack delivery stage', 'Daily Studio', 'Overview'],
    notes: 'Delivery history shown in Workflow Runs is sample data. The last real attempt failed with a 403 in the sample log.',
  },
  {
    id: 'workflows',
    name: 'Vercel Workflows',
    category: 'Execution',
    description:
      'Runs the seven-stage daily pipeline durably, so a failed stage can be retried without repeating completed work.',
    status: 'unconfigured',
    lastCheckedAt: null,
    lastSuccessAt: null,
    requiredEnv: [
      { name: 'WORKFLOW_SECRET', description: 'Signing secret used to trigger and resume runs.', required: true },
    ],
    missingConfig: ['WORKFLOW_SECRET'],
    docsUrl: 'https://useworkflow.dev/docs',
    usedBy: ['Daily Studio', 'Workflow Runs', 'Overview'],
    notes: 'Start, pause and retry controls are front-end placeholders until the workflow runtime is connected.',
  },
]

export function getIntegration(id: string): Integration | undefined {
  return integrations.find((i) => i.id === id)
}

export const connectedCount = integrations.filter((i) => i.status === 'configured').length
