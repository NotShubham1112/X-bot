import type { Metadata } from 'next'
import { Info } from 'lucide-react'
import { AgentsBoard } from '@/components/agents/agents-board'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { agents } from '@/lib/data/agents'
import { average } from '@/lib/data/index'
import { formatNumber } from '@/lib/format'

export const metadata: Metadata = {
  title: 'AI Agents',
  description: 'The eleven agents that research, write, design, review and deliver the daily package.',
}

export default function AgentsPage() {
  const totalTokens = agents.reduce((sum, agent) => sum + agent.tokensIn + agent.tokensOut, 0)
  const working = agents.filter((agent) => agent.status === 'working').length
  const attention = agents.filter((agent) => agent.status === 'attention').length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Team"
        title="AI Agents"
        description="Eleven specialists cover the daily run end to end: research, strategy, writing, visual design, review and delivery. Open any agent to inspect its model configuration, assigned tasks, token usage and recent logs."
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info/5 px-4 py-3 text-xs leading-relaxed text-info">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">Sample data. </span>
          Agent presence, logs, token counts and costs on this screen are illustrative. Live status
          requires the Kilo AI Gateway integration and a durable workflow runtime.
        </p>
      </div>

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Agents', value: agents.length, hint: 'Across 7 pipeline stages' },
          { label: 'Working now', value: working, sub: `· ${attention} need attention`, hint: `Sample run ${'run-20261225'}` },
          {
            label: 'Tasks completed',
            value: formatNumber(agents.reduce((sum, agent) => sum + agent.tasksCompleted, 0)),
            hint: 'Sample history across all agents',
          },
          {
            label: 'Tokens this month',
            value: `${(totalTokens / 1_000_000).toFixed(2)}M`,
            sub: `· ${average(agents.map((agent) => agent.successRate)).toFixed(1)}% success`,
            hint: 'Sample gateway usage',
          },
        ]}
      />

      <AgentsBoard agents={agents} />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Model names are placeholder routing targets · no requests are sent from this front end.
      </p>
    </div>
  )
}
