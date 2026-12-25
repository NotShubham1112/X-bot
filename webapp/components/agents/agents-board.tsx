'use client'

import { useState } from 'react'
import {
  Activity,
  Cpu,
  History,
  ListChecks,
  MessageSquareText,
  Settings2,
  Timer,
} from 'lucide-react'
import { StatusBadge } from '@/components/shared/status-badge'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { formatCompact, formatDateTime, formatDuration, formatNumber, formatUsd } from '@/lib/format'
import type { Agent, AgentLog } from '@/lib/types'
import { cn } from '@/lib/utils'

const logTone: Record<AgentLog['level'], string> = {
  info: 'text-muted-foreground',
  success: 'text-primary',
  warning: 'text-warning',
  error: 'text-destructive',
}

function initials(name: string) {
  return name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export function AgentsBoard({ agents }: { agents: Agent[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = agents.find((agent) => agent.id === selectedId) ?? null

  return (
    <>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((agent) => (
          <li key={agent.id}>
            <button
              type="button"
              onClick={() => setSelectedId(agent.id)}
              className="flex h-full w-full flex-col gap-3 panel p-4 text-left transition-colors outline-none hover:border-input focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-lg border border-primary/20 bg-accent font-mono text-[11px] font-semibold text-accent-foreground"
                >
                  {initials(agent.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] leading-snug font-semibold">{agent.name}</p>
                  <p className="mt-0.5 font-mono text-[10.5px] tracking-wide text-muted-foreground uppercase">
                    {agent.role}
                  </p>
                </div>
                <StatusBadge status={agent.status} />
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">{agent.responsibility}</p>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex h-5 items-center gap-1 rounded-full border-border/70 bg-muted/50 px-2 font-mono text-[10.5px]">
                  <Cpu className="size-3 text-muted-foreground" aria-hidden="true" />
                  {agent.model}
                </span>
                <span className="inline-flex h-5 items-center rounded-full border-border/70 bg-muted/50 px-2 font-mono text-[10.5px] text-muted-foreground">
                  reasoning {agent.reasoning}
                </span>
              </div>

              <dl className="mt-auto grid grid-cols-3 gap-x-3 border-t pt-3">
                <div>
                  <dt className="label-mono text-[9.5px]">Tasks</dt>
                  <dd className="tabular mt-0.5 font-mono text-[13px] font-medium">
                    {formatNumber(agent.tasksCompleted)}
                  </dd>
                </div>
                <div>
                  <dt className="label-mono text-[9.5px]">Success</dt>
                  <dd className="tabular mt-0.5 font-mono text-[13px] font-medium">
                    {agent.successRate.toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="label-mono text-[9.5px]">Last run</dt>
                  <dd className="tabular mt-0.5 font-mono text-[13px] font-medium">
                    {formatDateTime(agent.lastRunAt).split(', ')[1]}
                  </dd>
                </div>
              </dl>

              <p className="line-clamp-1 border-t pt-2.5 text-[11px] text-muted-foreground">
                <span className="font-mono text-[10px] tracking-wide uppercase">Latest log · </span>
                {agent.logs[agent.logs.length - 1]?.message}
              </p>
            </button>
          </li>
        ))}
      </ul>

      <Sheet open={selected != null} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto p-0 sm:max-w-[540px]"
        >
          {selected ? (
            <>
              <div className="border-b px-5 py-4">
                <p className="label-mono text-[10px]">Agent detail</p>
                <div className="mt-1.5 flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-lg border border-primary/20 bg-accent font-mono text-[12px] font-semibold text-accent-foreground"
                  >
                    {initials(selected.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <SheetTitle className="text-lg leading-snug font-semibold tracking-tight">
                      {selected.name}
                    </SheetTitle>
                    <SheetDescription className="mt-0.5 font-mono text-[11px] tracking-wide uppercase">
                      {selected.role} · {selected.model}
                    </SheetDescription>
                  </div>
                  <StatusBadge status={selected.status} />
                </div>
                <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                  {selected.description}
                </p>
              </div>

              <div className="space-y-5 p-5">
                <section aria-labelledby="detail-tasks">
                  <h3 id="detail-tasks" className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <ListChecks className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    Assigned tasks
                  </h3>
                  <ul className="mt-2 space-y-1.5">
                    {selected.assignedTasks.map((task) => (
                      <li key={task} className="flex items-start gap-2 text-[13px] leading-relaxed">
                        <span className="mt-2 size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                        {task}
                      </li>
                    ))}
                  </ul>
                </section>

                <section aria-labelledby="detail-config">
                  <h3 id="detail-config" className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <Settings2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    Model configuration
                  </h3>
                  <dl className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border">
                    {[
                      ['Model', selected.model],
                      ['Provider', selected.provider],
                      ['Reasoning effort', selected.reasoning],
                      ['Temperature', selected.temperature.toFixed(1)],
                      ['Max output tokens', formatNumber(selected.maxTokens)],
                      ['Avg duration', formatDuration(selected.avgDurationSec * 1000)],
                    ].map(([label, value]) => (
                      <div key={label} className="bg-card px-3 py-2">
                        <dt className="label-mono text-[9.5px]">{label}</dt>
                        <dd className="mt-0.5 truncate font-mono text-[11.5px]">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selected.tools.map((tool) => (
                      <code
                        key={tool}
                        className="rounded border bg-muted/60 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground"
                      >
                        {tool}()
                      </code>
                    ))}
                  </div>
                </section>

                <section aria-labelledby="detail-usage">
                  <h3 id="detail-usage" className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <Activity className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    Token usage
                  </h3>
                  <dl className="mt-2 grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border">
                    {[
                      ['Input tokens', formatCompact(selected.tokensIn)],
                      ['Output tokens', formatCompact(selected.tokensOut)],
                      ['Month cost', formatUsd(selected.monthlyCostUsd)],
                    ].map(([label, value]) => (
                      <div key={label} className="bg-card px-3 py-2">
                        <dt className="label-mono text-[9.5px]">{label}</dt>
                        <dd className="tabular mt-0.5 font-mono text-[13px] font-medium">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-1.5 font-mono text-[10.5px] text-muted-foreground">
                    Sampled from the Model Usage screen · not live gateway telemetry
                  </p>
                </section>

                <section aria-labelledby="detail-history">
                  <h3 id="detail-history" className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <History className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    Execution history
                  </h3>
                  <div className="mt-2 flex items-center gap-4 rounded-lg border px-3 py-2.5 font-mono text-[11px]">
                    <span className="inline-flex items-center gap-1.5">
                      <Timer className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      avg {formatDuration(selected.avgDurationSec * 1000)}
                    </span>
                    <span className="tabular">
                      {formatNumber(selected.tasksCompleted)} tasks
                    </span>
                    <span className="tabular text-primary">{selected.successRate.toFixed(1)}% success</span>
                  </div>
                  <p className="mt-1.5 font-mono text-[10.5px] text-muted-foreground">
                    Last execution {formatDateTime(selected.lastRunAt)}
                  </p>
                </section>

                <section aria-labelledby="detail-logs">
                  <h3 id="detail-logs" className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <MessageSquareText className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    Recent execution logs
                  </h3>
                  <ol className="mt-2 overflow-hidden rounded-lg border bg-[#16181a] font-mono text-[11px] leading-relaxed">
                    {[...selected.logs].reverse().map((entry, index) => (
                      <li
                        key={entry.id}
                        className={cn(
                          'flex gap-2.5 px-3 py-2 text-[#c9cdc8]',
                          index > 0 && 'border-t border-white/5',
                        )}
                      >
                        <span className="shrink-0 text-[#7e858c]">
                          {entry.time.slice(11, 19)}
                        </span>
                        <span className={cn('shrink-0 uppercase', logTone[entry.level])}>
                          {entry.level}
                        </span>
                        <span className="min-w-0">{entry.message}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}
