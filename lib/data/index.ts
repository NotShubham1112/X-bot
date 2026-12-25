import type { Post } from '@/lib/types'
import { posts } from '@/lib/data/posts'
import { designs } from '@/lib/data/designs'
import { researchSources } from '@/lib/data/research'
import { runs } from '@/lib/data/runs'
import { modelUsage } from '@/lib/data/usage'
import { integrations } from '@/lib/data/integrations'

export { DEMO_TODAY } from '@/lib/data/designs'

const completePosts = posts

export function average(values: number[]): number {
  if (!values.length) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function averageQuality(items: Post[] = completePosts): number {
  return average(items.map((p) => p.qualityScore ?? 0).filter((score) => score > 0))
}

export function getOverviewMetrics() {
  const todaysPosts = completePosts.filter((p) => p.date === '2026-12-25')
  const todaysRun = runs[0]
  const researchStage = todaysRun.stages.find((stage) => stage.key === 'research')
  const sourcesToday = researchStage?.completedTasks ?? researchSources.length
  return {
    postsGenerated: todaysPosts.length,
    svgsCreated: todaysPosts.filter((p) => p.assetStatus === 'rendered' || p.assetStatus === 'svg_only').length,
    pngsRendered: todaysPosts.filter((p) => p.assetStatus === 'rendered').length,
    researchSources: sourcesToday,
    slack: todaysRun.slack,
    usageTodayUsd: modelUsage.todayUsd,
    usageBudgetUsd: modelUsage.dailyBudgetUsd,
    avgQuality: averageQuality(todaysPosts),
    connectedIntegrations: integrations.filter((i) => i.status === 'configured').length,
    totalIntegrations: integrations.length,
    designsTotal: designs.length,
  }
}

/** Sample time series for production analytics (last 14 days). */
export const productionSeries = [
  { date: 'Dec 12', posts: 5, quality: 8.6, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 13', posts: 5, quality: 8.8, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 14', posts: 4, quality: 8.7, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 15', posts: 5, quality: 8.9, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 16', posts: 5, quality: 9.0, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 17', posts: 5, quality: 8.8, wfSuccess: 100, slackSuccess: 0 },
  { date: 'Dec 18', posts: 5, quality: 9.1, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 19', posts: 0, quality: 0, wfSuccess: 0, slackSuccess: 0 },
  { date: 'Dec 20', posts: 0, quality: 0, wfSuccess: 0, slackSuccess: 0 },
  { date: 'Dec 21', posts: 1, quality: 9.3, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 22', posts: 1, quality: 9.1, wfSuccess: 0, slackSuccess: 0 },
  { date: 'Dec 23', posts: 1, quality: 9.2, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 24', posts: 4, quality: 9.1, wfSuccess: 100, slackSuccess: 100 },
  { date: 'Dec 25', posts: 5, quality: 9.1, wfSuccess: 100, slackSuccess: 0 },
]

export const originalitySeries = [
  { label: 'Dec 19', similarity: 0.62, threshold: 0.86 },
  { label: 'Dec 20', similarity: 0.64, threshold: 0.86 },
  { label: 'Dec 21', similarity: 0.68, threshold: 0.86 },
  { label: 'Dec 22', similarity: 0.81, threshold: 0.86 },
  { label: 'Dec 23', similarity: 0.79, threshold: 0.86 },
  { label: 'Dec 24', similarity: 0.69, threshold: 0.86 },
  { label: 'Dec 25', similarity: 0.66, threshold: 0.86 },
]

export const topTopics = [
  { topic: 'Agent memory & context', posts: 14, pillar: 'AI Agents' },
  { topic: 'MCP tooling', posts: 11, pillar: 'MCP' },
  { topic: 'Evaluation & tracing', posts: 9, pillar: 'Developer tools' },
  { topic: 'Model routing & cost', posts: 8, pillar: 'LLM infrastructure' },
  { topic: 'Serving & caching', posts: 6, pillar: 'LLM infrastructure' },
  { topic: 'Open-weight models', posts: 5, pillar: 'Open-source AI' },
]

export const xAudienceMetrics: { label: string; value: string; note: string }[] = [
  { label: 'Impressions', value: '—', note: 'X account not connected' },
  { label: 'Engagements', value: '—', note: 'X account not connected' },
  { label: 'Followers gained', value: '—', note: 'X account not connected' },
]
