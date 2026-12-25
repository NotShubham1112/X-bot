import { Check, CircleAlert, Clock, LoaderCircle, Pause, X } from 'lucide-react'
import { StatusBadge } from '@/components/shared/status-badge'
import { getAgentName } from '@/lib/data/agents'
import { formatDuration } from '@/lib/format'
import type { Stage } from '@/lib/types'
import { cn } from '@/lib/utils'

function StageNode({ stage, index }: { stage: Stage; index: number }) {
  const base =
    'relative z-10 grid size-6 shrink-0 place-items-center rounded-full border font-mono text-[10px] font-medium'
  if (stage.status === 'complete') {
    return (
      <span className={cn(base, 'border-primary bg-primary text-primary-foreground')}>
        <Check className="size-3.5" aria-hidden="true" />
        <span className="sr-only">Step {index + 1} complete</span>
      </span>
    )
  }
  if (stage.status === 'running') {
    return (
      <span className={cn(base, 'border-primary bg-card text-primary ring-3 ring-primary/15')}>
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
        <span className="sr-only">Step {index + 1} running</span>
      </span>
    )
  }
  if (stage.status === 'failed') {
    return (
      <span className={cn(base, 'border-destructive bg-destructive text-primary-foreground')}>
        <X className="size-3.5" aria-hidden="true" />
        <span className="sr-only">Step {index + 1} failed</span>
      </span>
    )
  }
  if (stage.status === 'paused') {
    return (
      <span className={cn(base, 'border-warning bg-warning/10 text-warning')}>
        <Pause className="size-3" aria-hidden="true" />
        <span className="sr-only">Step {index + 1} paused</span>
      </span>
    )
  }
  return (
    <span className={cn(base, 'border-border bg-card text-muted-foreground')}>
      <Clock className="size-3" aria-hidden="true" />
      <span className="sr-only">Step {index + 1} queued</span>
    </span>
  )
}

function StageBar({ stage }: { stage: Stage }) {
  const barColor =
    stage.status === 'failed'
      ? 'bg-destructive'
      : stage.status === 'paused'
        ? 'bg-warning'
        : stage.status === 'complete'
          ? 'bg-primary'
          : 'bg-primary'

  const rounded = Math.min(100, Math.max(0, stage.progress))

  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-label={`${stage.name} progress`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={rounded}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-500', barColor, stage.status === 'queued' && 'bg-muted-foreground/40')}
        style={{ width: `${rounded}%` }}
      />
    </div>
  )
}

/** Compact horizontal rail for the Overview dashboard. */
export function StageRail({ stages }: { stages: Stage[] }) {
  return (
    <ol className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 xl:grid-cols-7">
      {stages.map((stage, index) => (
        <li key={stage.key} className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center gap-2">
            <StageNode stage={stage} index={index} />
            <span className="label-mono tabular shrink-0 text-[10px]">
              {String(index + 1).padStart(2, '0')}
            </span>
            {index < stages.length - 1 ? (
              <span
                className={cn(
                  '-mr-2 hidden h-px flex-1 xl:block',
                  stage.status === 'complete' ? 'bg-primary/35' : 'bg-border',
                )}
                aria-hidden="true"
              />
            ) : null}
          </div>
          <div className="min-w-0 space-y-1.5">
            <p className="truncate text-[13px] leading-tight font-medium">{stage.name}</p>
            <StageBar stage={stage} />
            <p className="tabular font-mono text-[10.5px] leading-snug text-muted-foreground">
              {statusText(stage)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

function statusText(stage: Stage): string {
  if (stage.status === 'failed') return stage.error ? 'Failed' : 'Failed'
  if (stage.status === 'queued') return 'Queued'
  const parts: string[] = []
  if (stage.durationMs != null) parts.push(formatDuration(stage.durationMs))
  if (stage.totalTasks > 0) parts.push(`${stage.completedTasks}/${stage.totalTasks} tasks`)
  if (stage.status === 'running') parts.push(`${stage.progress}%`)
  return parts.join(' · ') || '—'
}

/** Detailed vertical pipeline used on the Daily Studio screen. */
export function StagePipeline({ stages }: { stages: Stage[] }) {
  return (
    <ol className="space-y-0">
      {stages.map((stage, index) => {
        const isLast = index === stages.length - 1
        return (
          <li key={stage.key} className="relative flex gap-3.5 pb-3 last:pb-0">
            <div className="flex flex-col items-center">
              <StageNode stage={stage} index={index} />
              {!isLast ? (
                <span
                  className={cn(
                    'mt-1 w-px flex-1',
                    stage.status === 'complete' ? 'bg-primary/35' : 'bg-border',
                  )}
                  aria-hidden="true"
                />
              ) : null}
            </div>
            <div
              className={cn(
                'min-w-0 flex-1 rounded-xl border border-[var(--card-border)] bg-card px-4 py-3.5 shadow-control',
                stage.status === 'running' && 'border-primary/35 ring-2 ring-primary/10',
                stage.status === 'failed' && 'border-destructive/30',
              )}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="label-mono tabular text-[10px]">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className="text-[13.5px] font-medium">{stage.name}</h3>
                <StatusBadge status={stage.status} />
                <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                  {getAgentName(stage.ownerAgentId)}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {stage.description}
              </p>

              <div className="mt-2.5 flex items-center gap-3">
                <div className="flex-1">
                  <StageBar stage={stage} />
                </div>
                <span className="tabular w-9 text-right font-mono text-[11px] text-muted-foreground">
                  {stage.progress}%
                </span>
              </div>

              <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-muted-foreground">
                <div className="flex gap-1.5">
                  <dt>Duration</dt>
                  <dd className="tabular text-foreground/80">
                    {stage.durationMs != null ? formatDuration(stage.durationMs) : '—'}
                  </dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Tasks</dt>
                  <dd className="tabular text-foreground/80">
                    {stage.completedTasks} / {stage.totalTasks}
                  </dd>
                </div>
                {stage.startedAt ? (
                  <div className="flex gap-1.5">
                    <dt>Started</dt>
                    <dd className="tabular text-foreground/80">
                      {new Date(stage.startedAt).toISOString().slice(11, 16)} UTC
                    </dd>
                  </div>
                ) : null}
              </dl>

              {stage.error ? (
                <p
                  className={cn(
                    'mt-2.5 flex items-start gap-2 rounded-md border px-2.5 py-2 text-xs leading-relaxed',
                    stage.status === 'failed'
                      ? 'border-destructive/25 bg-destructive/5 text-destructive'
                      : 'border-warning/25 bg-warning/5 text-warning',
                  )}
                >
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    <span className="font-medium">
                      {stage.status === 'failed' ? 'Error: ' : 'Needs attention: '}
                    </span>
                    {stage.error}
                  </span>
                </p>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
