import type { DailyUsage, ModelUsageSummary, UsageByAgent, UsageByModel } from '@/lib/types'
import { agents } from '@/lib/data/agents'

/**
 * Sample usage data. Replace with the Kilo AI Gateway usage endpoint once the
 * integration is connected — shapes in lib/types.ts are the contract.
 */

const byAgent: UsageByAgent[] = agents
  .map((agent) => ({
    agentId: agent.id,
    agentName: agent.name,
    model: agent.model,
    requests: Math.round(agent.tasksCompleted * (agent.role === 'Writing' ? 3.2 : 2.4)),
    inputTokens: agent.tokensIn,
    outputTokens: agent.tokensOut,
    costUsd: agent.monthlyCostUsd,
  }))
  .sort((a, b) => b.costUsd - a.costUsd)

const byModel: UsageByModel[] = [
  {
    model: 'Claude Opus 4.5',
    provider: 'Anthropic via Kilo',
    requests: 412,
    inputTokens: 612_400,
    outputTokens: 142_800,
    costUsd: 32.24,
    avgLatencyMs: 2_140,
    share: 45.1,
  },
  {
    model: 'Claude Sonnet 4.5',
    provider: 'Anthropic via Kilo',
    requests: 964,
    inputTokens: 498_300,
    outputTokens: 168_100,
    costUsd: 33.24,
    avgLatencyMs: 1_280,
    share: 46.6,
  },
  {
    model: 'GPT-5.1',
    provider: 'OpenAI via Kilo',
    requests: 588,
    inputTokens: 512_300,
    outputTokens: 65_700,
    costUsd: 31.77,
    avgLatencyMs: 1_620,
    share: 44.5,
  },
  {
    model: 'GPT-5.1 mini',
    provider: 'OpenAI via Kilo',
    requests: 74,
    inputTokens: 21_300,
    outputTokens: 6_100,
    costUsd: 0.48,
    avgLatencyMs: 640,
    share: 0.7,
  },
  {
    model: 'Gemini 3 Pro',
    provider: 'Google via Kilo',
    requests: 148,
    inputTokens: 146_500,
    outputTokens: 14_200,
    costUsd: 6.35,
    avgLatencyMs: 1_710,
    share: 8.9,
  },
]

function buildDaily(): DailyUsage[] {
  const spendCurve = [
    2.42, 2.18, 2.31, 1.96, 2.64, 2.12, 0.71, 2.05, 2.58, 2.24, 1.88, 2.46, 2.19, 2.72, 0.94,
    2.38, 2.11, 2.66, 1.92, 2.31, 2.48, 0.63, 2.27, 2.05, 2.61, 2.14, 2.43, 2.09, 2.35, 2.41,
  ]
  return spendCurve.map((costUsd, i) => {
    const date = new Date(Date.UTC(2026, 10, 26 + i)).toISOString().slice(0, 10)
    const factor = costUsd / 2.3
    return {
      date,
      requests: Math.round(76 * factor),
      inputTokens: Math.round(61_800 * factor),
      outputTokens: Math.round(14_200 * factor),
      costUsd,
    }
  })
}

export const modelUsage: ModelUsageSummary = {
  monthLabel: 'December 2026',
  dailyBudgetUsd: 4,
  monthlyBudgetUsd: 120,
  monthToDateUsd: 71.4,
  todayUsd: 2.41,
  projectedMonthUsd: 91.2,
  byAgent,
  byModel,
  daily: buildDaily(),
  limits: [
    { label: 'Monthly budget', used: 71.4, limit: 120, unit: 'USD' },
    { label: 'Daily budget', used: 2.41, limit: 4, unit: 'USD' },
    { label: 'Requests today', used: 82, limit: 400, unit: 'req' },
    { label: 'Gateway rate limit', used: 3, limit: 60, unit: 'rpm' },
  ],
}

export function getUsageByAgentId(agentId: string): UsageByAgent | undefined {
  return modelUsage.byAgent.find((a) => a.agentId === agentId)
}
