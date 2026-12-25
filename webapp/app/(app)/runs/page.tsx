import type { Metadata } from 'next'
import { Info } from 'lucide-react'
import { RunsExplorer } from '@/components/runs/runs-explorer'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { average } from '@/lib/data/index'
import { runs } from '@/lib/data/runs'
import { formatDuration, formatUsd } from '@/lib/format'

export const metadata: Metadata = {
  title: 'Workflow Runs',
  description: 'Daily and historical workflow executions with stage-level logs and error messages.',
}

export default function RunsPage() {
  const completed = runs.filter((run) => run.status === 'completed')
  const failed = runs.filter((run) => run.status === 'failed')
  const durations = completed.map((run) => run.durationMs ?? 0)
  const totalCost = runs.reduce((sum, run) => sum + run.costUsd, 0)
  const delivered = runs.filter((run) => run.slack.status === 'delivered').length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Execution"
        title="Workflow Runs"
        description="Every daily run of the seven-stage pipeline — what completed, how long it took, what it cost and where it failed. Select a run to inspect its stages and task logs."
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info/5 px-4 py-3 text-xs leading-relaxed text-info">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">Sample data. </span>
          These runs are recorded examples. Live execution history appears once Vercel Workflows is
          connected to this project.
        </p>
      </div>

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Runs recorded', value: runs.length, hint: 'Dec 19 – Dec 25 · one still running' },
          {
            label: 'Success rate',
            value: `${Math.round((completed.length / (completed.length + failed.length)) * 100)}%`,
            sub: `${completed.length} completed · ${failed.length} failed`,
            hint: '1 running, 1 paused · failure is isolated to one stage',
          },
          {
            label: 'Median duration',
            value: formatDuration(
              durations.sort((a, b) => a - b)[Math.floor(durations.length / 2)] ?? 0,
            ),
            hint: `Longest completed run ${formatDuration(Math.max(...durations))}`,
          },
          {
            label: 'Total model spend',
            value: formatUsd(totalCost),
            hint: `${delivered} of ${runs.length} runs delivered to Slack`,
          },
        ]}
      />

      <RunsExplorer runs={runs} />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Mean run cost {formatUsd(average(runs.map((run) => run.costUsd)))} · cost is attributed through the
        Kilo AI Gateway in production · sample figures until connected.
      </p>
    </div>
  )
}
