export type Category =
  | 'AI Agents'
  | 'MCP'
  | 'LLM Infrastructure'
  | 'Open-Source AI'
  | 'Developer Tools'
  | 'Research'

export const CATEGORIES: Category[] = [
  'AI Agents',
  'MCP',
  'LLM Infrastructure',
  'Open-Source AI',
  'Developer Tools',
  'Research',
]

export type DesignType =
  | 'editorial'
  | 'infographic'
  | 'architecture'
  | 'data-viz'
  | 'spotlight'
  | 'conceptual'

export const DESIGN_TYPES: { value: DesignType; label: string; plural: string }[] = [
  { value: 'editorial', label: 'Editorial poster', plural: 'Editorial posters' },
  { value: 'infographic', label: 'Infographic', plural: 'Infographics' },
  { value: 'architecture', label: 'Architecture diagram', plural: 'Architecture diagrams' },
  { value: 'data-viz', label: 'Data visualization', plural: 'Data visualizations' },
  { value: 'spotlight', label: 'Tool spotlight', plural: 'Tool spotlights' },
  { value: 'conceptual', label: 'Conceptual illustration', plural: 'Conceptual illustrations' },
]

export type PostStatus =
  | 'delivered'
  | 'generated'
  | 'in_review'
  | 'needs_attention'
  | 'planned'

export type DeliveryStatus = 'delivered' | 'pending' | 'failed' | 'not_scheduled'
export type AssetStatus = 'rendered' | 'svg_only' | 'pending' | 'failed'
export type StageStatus = 'complete' | 'running' | 'queued' | 'failed' | 'paused'
export type RunStatus = 'completed' | 'running' | 'failed' | 'paused'
export type QualityCheckStatus = 'pass' | 'warn' | 'fail'

export type ResearchCategory =
  | 'AI agents'
  | 'LLMs'
  | 'Developer tools'
  | 'Research papers'
  | 'Open source'
  | 'MCP'
  | 'Infrastructure'
  | 'Other'

export const RESEARCH_CATEGORIES: ResearchCategory[] = [
  'AI agents',
  'LLMs',
  'Developer tools',
  'Research papers',
  'Open source',
  'MCP',
  'Infrastructure',
  'Other',
]

export type VerificationStatus = 'verified' | 'unverified' | 'disputed'

export interface Design {
  id: string
  slug: string
  title: string
  type: DesignType | 'unknown'
  template: string
  aspectRatio: string
  width: number
  height: number
  svgPath: string
  pngPath: string
  svgSizeKb: number
  pngSizeKb: number
  postId: string | null
  createdAt: string
  palette: string[]
  metadata: {
    font: string
    elements: number
    renderer: string
    renderTimeMs: number
  }
}

export interface QualityCheck {
  id: string
  label: string
  status: QualityCheckStatus
  detail: string
}

export interface PostVersion {
  id: string
  label: string
  createdAt: string
  author: string
  wordCount: number
  note: string
}

export interface Post {
  id: string
  number: number
  date: string
  title: string
  category: Category
  contentType: string
  status: PostStatus
  excerpt: string
  body: string
  notes: string
  sourceIds: string[]
  designId: string | null
  qualityScore: number | null
  wordCount: number
  charCount: number
  assetStatus: AssetStatus
  deliveryStatus: DeliveryStatus
  checks: QualityCheck[]
  versions: PostVersion[]
}

export interface ResearchSource {
  id: string
  topic: string
  summary: string
  url: string
  domain: string
  publicationDate: string
  discoveredDate: string
  category: ResearchCategory
  verification: VerificationStatus
  relevance: number | null
  relatedPostIds: string[]
  keyPoints: string[]
}

export type AgentStatus = 'working' | 'idle' | 'attention'

export interface AgentLog {
  id: string
  time: string
  level: 'info' | 'success' | 'warning' | 'error'
  message: string
}

export interface Agent {
  id: string
  name: string
  role: string
  responsibility: string
  description: string
  model: string
  provider: string
  reasoning: string
  status: AgentStatus
  lastRunAt: string
  tasksCompleted: number
  successRate: number
  avgDurationSec: number
  tokensIn: number
  tokensOut: number
  monthlyCostUsd: number
  temperature: number
  maxTokens: number
  tools: string[]
  assignedTasks: string[]
  logs: AgentLog[]
}

export interface Stage {
  key: string
  name: string
  description: string
  status: StageStatus
  progress: number
  durationMs: number | null
  completedTasks: number
  totalTasks: number
  ownerAgentId: string
  startedAt: string | null
  error?: string
}

export interface RunLog {
  id: string
  time: string
  stage: string
  level: 'info' | 'success' | 'warning' | 'error'
  agent: string
  message: string
}

export interface WorkflowRun {
  id: string
  date: string
  startedAt: string
  endedAt: string | null
  durationMs: number | null
  status: RunStatus
  trigger: 'schedule' | 'manual' | 'retry'
  postsCreated: number
  svgsGenerated: number
  pngsRendered: number
  costUsd: number
  slack: {
    status: DeliveryStatus
    channel: string
    deliveredAt: string | null
    message: string | null
  }
  stages: Stage[]
  logs: RunLog[]
}

export interface ActivityEvent {
  id: string
  time: string
  kind: 'agent' | 'workflow' | 'asset' | 'slack' | 'research' | 'content'
  title: string
  detail: string
  actor: string
}

export interface UsageByAgent {
  agentId: string
  agentName: string
  model: string
  requests: number
  inputTokens: number
  outputTokens: number
  costUsd: number
}

export interface UsageByModel {
  model: string
  provider: string
  requests: number
  inputTokens: number
  outputTokens: number
  costUsd: number
  avgLatencyMs: number
  share: number
}

export interface DailyUsage {
  date: string
  requests: number
  inputTokens: number
  outputTokens: number
  costUsd: number
}

export interface ModelUsageSummary {
  monthLabel: string
  dailyBudgetUsd: number
  monthlyBudgetUsd: number
  monthToDateUsd: number
  todayUsd: number
  projectedMonthUsd: number
  byAgent: UsageByAgent[]
  byModel: UsageByModel[]
  daily: DailyUsage[]
  limits: { label: string; used: number; limit: number; unit: string }[]
}

export type IntegrationKey = 'kilo' | 'supabase' | 'slack' | 'workflows'

export interface Integration {
  id: IntegrationKey
  name: string
  category: string
  description: string
  status: 'unconfigured' | 'partial' | 'configured'
  lastCheckedAt: string | null
  lastSuccessAt: string | null
  requiredEnv: { name: string; description: string; required: boolean }[]
  missingConfig: string[]
  docsUrl: string
  usedBy: string[]
  notes: string
}

export interface BrandMemorySection {
  id: string
  group: 'textual' | 'visual'
  title: string
  description: string
  content: string
  tokens: { label: string; value: string }[]
}

export interface LibraryQuery {
  search?: string
  category?: Category | 'all'
  status?: PostStatus | 'all'
  delivery?: DeliveryStatus | 'all'
  minQuality?: number
  sort?: 'newest' | 'oldest' | 'quality' | 'title'
  page?: number
  pageSize?: number
}

export interface LibraryResult {
  items: Post[]
  total: number
  page: number
  pageSize: number
}
