'use client'

import { useMemo, useState } from 'react'
import { Link as LinkIcon, Terminal } from 'lucide-react'
import { StatusBadge } from '@/components/shared/status-badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { getAgentName } from '@/lib/data/agents'
import { STAGE_DEFS } from '@/lib/data/runs'
import { formatDateTime, formatDuration, formatShortDate, formatTime } from '@/lib/format'
import type { RunLog, WorkflowRun } from '@/lib/types'
import { cn } from '@/lib/utils'

const logTone: Record<RunLog['level'], string> = {
  info: 'text-[#9ea4ab]',
  success: 'text-[oklch(0.78_0.09_152)]',
  warning: 'text-[oklch(0.8_0.11_75)]',
  error: 'text-[oklch(0.72_0.16_28)]',
}

const LEVEL_OPTIONS = [
  { value: 'all', label: 'All levels' },
  { value: 'info', label: 'Info' },
  { value: 'success', label: 'Success' },
  { value: 'warning', label: 'Warning' },
  { value: 'error', label: 'Error' },
]

export function RunsExplorer({ runs }: { runs: WorkflowRun[] }) {
  const [selectedId, setSelectedId] = useState(runs[0]?.id ?? '')
  const [stageFilter, setStageFilter] = useState('all')
  const [levelFilter, setLevelFilter] = useState('all')

  const selected = runs.find((run) => run.id === selectedId) ?? runs[0]

  const stageOptions = useMemo(
    () => [
      { value: 'all', label: 'All stages' },
      ...STAGE_DEFS.map((stage) => ({ value: stage.key, label: stage.name })),
    ],
    [],
  )

  const visibleLogs = useMemo(() => {
    if (!selected) return []
    return selected.logs.filter((entry) => {
      if (stageFilter !== 'all' && entry.stage !== stageFilter) return false
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false
      return true
    })
  }, [selected, stageFilter, levelFilter])

  if (!selected) return null

  return (
    <div className="space-y-6">
      {/* Runs table */}
      <div className="overflow-x-auto panel">
        <table className="w-full min-w-[860px] border-collapse text-left">
          <thead>
            <tr className="border-b bg-muted/40">
              {[
                'Run',
                'Start',
                'End',
                'Duration',
                'Status',
                'Posts',
                'SVG',
                'PNG',
                'Slack',
              ].map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="label-mono px-4 py-2.5 text-[10px] font-medium whitespace-nowrap"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => {
              const active = run.id === selected.id
              return (
                <tr
                  key={run.id}
                  className={cn(
                    'border-b last:border-b-0',
                    active ? 'bg-accent/60' : 'hover:bg-muted/30',
                  )}
                >
                  <td className="px-0 py-0">
                    <button
                      type="button"
                      onClick={() => setSelectedId(run.id)}
                      aria-pressed={active}
                      className="flex w-full flex-col items-start px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
                    >
                      <span className="font-mono text-[12px] font-medium">{run.id}</span>
                      <span className="font-mono text-[10.5px] text-muted-foreground">
                        {run.trigger} · {formatShortDate(run.date)}
                      </span>
                    </button>
                  </td>
                  <td className="tabular px-4 py-3 font-mono text-[11.5px] whitespace-nowrap">
                    {formatTime(run.startedAt)}
                  </td>
                  <td className="tabular px-4 py-3 font-mono text-[11.5px] whitespace-nowrap">
                    {run.endedAt ? formatTime(run.endedAt) : '—'}
                  </td>
                  <td className="tabular px-4 py-3 font-mono text-[11.5px] whitespace-nowrap">
                    {formatDuration(run.durationMs)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={run.status} />
                  </td>
                  <td className="tabular px-4 py-3 font-mono text-[12px]">{run.postsCreated}</td>
                  <td className="tabular px-4 py-3 font-mono text-[12px]">{run.svgsGenerated}</td>
                  <td className="tabular px-4 py-3 font-mono text-[12px]">{run.pngsRendered}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={run.slack.status} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Run inspector */}
      <section aria-labelledby="inspector-heading" className="panel">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3.5">
          <div>
            <h2 id="inspector-heading" className="font-mono text-[13px] font-semibold">
              {selected.id}
            </h2>
            <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
              {formatDateTime(selected.startedAt)}
              {selected.endedAt ? ` → ${formatTime(selected.endedAt)} UTC` : ' → running'}
            </p>
          </div>
          <StatusBadge status={selected.status} />
          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
            <span>trigger {selected.trigger}</span>
            <span>{formatDuration(selected.durationMs)}</span>
            <span>${selected.costUsd.toFixed(2)}</span>
            <span>
              {selected.postsCreated} posts · {selected.svgsGenerated} SVG · {selected.pngsRendered} PNG
            </span>
          </div>
        </div>

        {selected.slack.message ? (
          <div
            className={cn(
              'border-b px-4 py-2.5 text-xs leading-relaxed',
              selected.slack.status === 'failed'
                ? 'bg-destructive/5 text-destructive'
                : selected.slack.status === 'delivered'
                  ? 'bg-accent/60 text-accent-foreground'
                  : 'bg-muted/40 text-muted-foreground',
            )}
          >
            <span className="font-medium">Slack · {selected.slack.channel}: </span>
            {selected.slack.message}
            {selected.slack.deliveredAt ? (
              <span className="font-mono text-[11px]">
                {' '}
                ({formatDateTime(selected.slack.deliveredAt)})
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-0 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          {/* Stages */}
          <div className="border-b p-4 lg:border-r lg:border-b-0">
            <h3 className="label-mono text-[10px]">Stages</h3>
            <ol className="mt-3 space-y-1.5">
              {selected.stages.map((stage, index) => (
                <li
                  key={stage.key}
                  className={cn(
                    'rounded-lg border px-3 py-2.5',
                    stage.status === 'failed' && 'border-destructive/30 bg-destructive/5',
                    stage.status === 'running' && 'border-primary/35 bg-accent/40',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="tabular font-mono text-[10px] text-muted-foreground">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[13px] font-medium">{stage.name}</span>
                    <StatusBadge status={stage.status} className="ml-auto" />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-muted-foreground">
                    <span>{getAgentName(stage.ownerAgentId)}</span>
                    <span className="tabular">{formatDuration(stage.durationMs)}</span>
                    <span className="tabular">
                      {stage.completedTasks}/{stage.totalTasks} tasks
                    </span>
                    {stage.startedAt ? (
                      <span className="tabular">start {formatTime(stage.startedAt)}</span>
                    ) : null}
                  </div>
                  {stage.error ? (
                    <p className="mt-2 rounded border border-warning/25 bg-warning/5 px-2 py-1.5 text-[11.5px] leading-relaxed text-warning">
                      {stage.error}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>

          {/* Logs */}
          <div className="flex min-w-0 flex-col p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="label-mono mr-auto flex items-center gap-1.5 text-[10px]">
                <Terminal className="size-3" aria-hidden="true" />
                Task logs
              </h3>
              <Select value={stageFilter} onValueChange={(value) => value && setStageFilter(value)}>
                <SelectTrigger size="sm" aria-label="Filter logs by stage" className="h-8 w-[136px]">
                  <SelectValue>
                    {(value: string) =>
                      stageOptions.find((option) => option.value === value)?.label ?? 'All stages'
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {stageOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={levelFilter} onValueChange={(value) => value && setLevelFilter(value)}>
                <SelectTrigger size="sm" aria-label="Filter logs by level" className="h-8 w-[112px]">
                  <SelectValue>
                    {(value: string) =>
                      LEVEL_OPTIONS.find((option) => option.value === value)?.label ?? 'All levels'
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {LEVEL_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <ol className="mt-3 max-h-[440px] min-h-[220px] overflow-y-auto rounded-lg bg-[#16181a] p-1 font-mono text-[11px] leading-relaxed">
              {visibleLogs.length === 0 ? (
                <li className="px-2.5 py-6 text-center text-[#9ea4ab]">
                  No log lines match these filters.
                </li>
              ) : (
                visibleLogs.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-col gap-0.5 rounded px-2.5 py-1.5 sm:flex-row sm:gap-2.5"
                  >
                    <span className="shrink-0 text-[#767c84]">{entry.time.slice(11, 19)}</span>
                    <span className={cn('w-14 shrink-0 uppercase', logTone[entry.level])}>
                      {entry.level}
                    </span>
                    <span className="shrink-0 text-[#c9cdc8]">{entry.agent}</span>
                    <span className="min-w-0 text-[#9ea4ab]">{entry.message}</span>
                  </li>
                ))
              )}
            </ol>
            <p className="mt-2 flex items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
              <LinkIcon className="size-3" aria-hidden="true" />
              {visibleLogs.length} of {selected.logs.length} log lines · sample run log
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
