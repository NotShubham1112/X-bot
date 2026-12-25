import type { Metadata } from 'next'
import { RunQueuePanel } from '@/components/runs/run-queue-panel'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { getRunQueueSnapshot } from '@/lib/data/run-queue'

export const metadata: Metadata = {
  title: 'Workflow Runs',
  description: 'Persisted workflow runs, ordered task claims, leases and execution events.',
}

export default async function RunsPage() {
  const snapshot = await getRunQueueSnapshot()
  const tasks = snapshot.runs.flatMap((run) => run.tasks)
  const queuedRuns = snapshot.runs.filter((run) => run.status === 'queued').length
  const activeRuns = snapshot.runs.filter((run) => run.status === 'running').length
  const failedRuns = snapshot.runs.filter((run) => run.status === 'failed').length
  const queuedTasks = tasks.filter((task) => task.status === 'queued').length
  const activeTasks = tasks.filter((task) => task.status === 'running').length
  const failedTasks = tasks.filter((task) => task.status === 'failed').length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Execution"
        title="Workflow Runs"
        description="Actual run records from Supabase. Queue a seven-stage run, inspect task state and worker events, and re-queue failed stages without creating a duplicate run."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Runs loaded', value: snapshot.runs.length, hint: 'Latest 50 persisted runs' },
          { label: 'Queued', value: queuedRuns, sub: `· ${queuedTasks} tasks`, hint: 'Waiting for a worker claim' },
          { label: 'Running', value: activeRuns, sub: `· ${activeTasks} tasks`, hint: 'Claimed under an expiring lease' },
          { label: 'Failed', value: failedRuns, sub: `· ${failedTasks} tasks`, hint: 'Failed tasks can be re-queued' },
        ]}
      />

      <RunQueuePanel snapshot={snapshot} />
    </div>
  )
}
