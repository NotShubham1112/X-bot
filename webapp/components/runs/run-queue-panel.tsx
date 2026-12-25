'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  queueManualRunAction,
  retryFailedTaskAction,
} from '@/app/actions/runs'
import type { RunQueueSnapshot } from '@/lib/data/run-queue'

type RunRow = RunQueueSnapshot['runs'][number]
type TaskRow = RunRow['tasks'][number]

const runStatusClass: Record<string, string> = {
  queued: 'border-border bg-muted/50 text-muted-foreground',
  running: 'border-blue-500/30 bg-blue-500/5 text-blue-700 dark:text-blue-300',
  completed: 'border-emerald-600/25 bg-emerald-600/5 text-emerald-700 dark:text-emerald-300',
  failed: 'border-destructive/30 bg-destructive/5 text-destructive',
  paused: 'border-amber-600/25 bg-amber-600/5 text-amber-700 dark:text-amber-300',
  cancelled: 'border-border bg-muted/50 text-muted-foreground',
}

const taskStatusClass: Record<string, string> = {
  queued: 'text-muted-foreground',
  running: 'text-blue-700 dark:text-blue-300',
  completed: 'text-emerald-700 dark:text-emerald-300',
  failed: 'text-destructive',
  skipped: 'text-muted-foreground',
}

function timestamp(value: string | null, timeZone: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function duration(start: string | null, end: string | null) {
  if (!start) return 'Not started'
  const milliseconds = Math.max(0, new Date(end ?? Date.now()).getTime() - new Date(start).getTime())
  const seconds = Math.floor(milliseconds / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return remainder ? `${minutes}m ${remainder}s` : `${minutes}m`
}

function Status({ value }: { value: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.04em] ${runStatusClass[value] ?? 'border-border bg-muted/40 text-muted-foreground'}`}>
      {value}
    </span>
  )
}

function RetryTask({
  task,
  onMessage,
}: {
  task: TaskRow
  onMessage: (message: string) => void
}) {
  const [pending, setPending] = useState(false)
  const router = useRouter()

  async function retry() {
    if (pending) return
    setPending(true)
    const result = await retryFailedTaskAction(task.id)
    setPending(false)
    if (result.success) {
      onMessage(`Task ${task.task_key} returned to the queue.`)
      router.refresh()
    } else {
      onMessage(result.message)
    }
  }

  return (
    <button
      type="button"
      onClick={retry}
      disabled={pending}
      className="rounded-md border px-2 py-1 font-mono text-[10px] text-muted-foreground transition hover:bg-muted disabled:cursor-wait disabled:opacity-50"
    >
      {pending ? 'Re-queueing…' : 'Re-queue'}
    </button>
  )
}

export function RunQueuePanel({ snapshot }: { snapshot: RunQueueSnapshot }) {
  const router = useRouter()
  const idempotencyKey = useRef<string | null>(null)
  const [queuePending, setQueuePending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const allTasks = snapshot.runs.flatMap((run) => run.tasks)
  const queuedTasks = allTasks.filter((task) => task.status === 'queued').length
  const runningTasks = allTasks.filter((task) => task.status === 'running').length
  const failedTasks = allTasks.filter((task) => task.status === 'failed').length

  async function queueRun() {
    if (queuePending) return
    if (!idempotencyKey.current) idempotencyKey.current = globalThis.crypto.randomUUID()
    setQueuePending(true)
    setMessage(null)
    const result = await queueManualRunAction(idempotencyKey.current)
    setQueuePending(false)

    if (!result.success) {
      setMessage(result.message)
      return
    }

    idempotencyKey.current = null
    setMessage(
      result.created
        ? `Run ${result.runId} queued with ${result.taskCount} sequential tasks. No model request was sent.`
        : `The existing run ${result.runId} was returned; no duplicate was created.`,
    )
    router.refresh()
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div>
          <h2 className="text-sm font-semibold">Persisted run history</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Live records from Supabase. Tasks are queued and claimed in stage order.
          </p>
        </div>
        <button
          type="button"
          onClick={queueRun}
          disabled={queuePending}
          className="inline-flex h-9 items-center justify-center rounded-lg bg-foreground px-3.5 text-xs font-medium text-background transition hover:opacity-90 disabled:cursor-wait disabled:opacity-50"
        >
          {queuePending ? 'Queueing…' : 'Queue a 7-stage run'}
        </button>
      </div>

      {message ? (
        <p aria-live="polite" className="rounded-lg border px-3 py-2 text-xs text-muted-foreground">
          {message}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-[10.5px] text-muted-foreground">
        <span>{snapshot.runs.length} runs loaded</span>
        <span>{queuedTasks} queued tasks</span>
        <span>{runningTasks} running tasks</span>
        <span>{failedTasks} failed tasks</span>
      </div>

      {snapshot.runs.length === 0 ? (
        <div className="rounded-xl border border-dashed px-5 py-14 text-center">
          <p className="text-sm font-medium">No runs recorded yet</p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted-foreground">
            Queue a run to create its persistent record, seven ordered stage tasks and initial workflow event.
            This does not call Kilo or start generation.
          </p>
        </div>
      ) : (
        <div className="divide-y rounded-xl border">
          {snapshot.runs.map((run, index) => (
            <details key={run.id} open={index === 0} className="group">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 outline-none hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring/50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-[11px] font-medium">{run.id}</span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {run.trigger} · created {timestamp(run.created_at, snapshot.timeZone)}
                  </span>
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {run.tasks.length} tasks
                </span>
                <Status value={run.status} />
                <span className="font-mono text-[10px] text-muted-foreground">
                  {duration(run.started_at, run.completed_at)}
                </span>
              </summary>

              <div className="space-y-4 border-t bg-muted/10 px-4 py-4">
                {run.error_message ? (
                  <p className="rounded-md border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                    {run.error_message}
                  </p>
                ) : null}

                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="label-mono text-[10px]">Pipeline tasks</h3>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {run.tasks.filter((task) => ['completed', 'skipped'].includes(task.status)).length}/{run.tasks.length} terminal
                    </span>
                  </div>
                  {run.tasks.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No tasks are attached to this run.</p>
                  ) : (
                    <ol className="divide-y rounded-lg border bg-background">
                      {run.tasks.map((task) => (
                        <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                          <span className="w-5 font-mono text-[10px] text-muted-foreground">
                            {String(task.sequence_number + 1).padStart(2, '0')}
                          </span>
                          <span className="min-w-[130px] flex-1">
                            <span className="block text-xs font-medium">{task.task_key}</span>
                            <span className="mt-0.5 block font-mono text-[10px] text-muted-foreground">
                              {task.agent_key}
                              {task.attempts > 0 ? ` · attempt ${task.attempts}` : ''}
                              {task.claimed_by ? ` · ${task.claimed_by}` : ''}
                            </span>
                          </span>
                          <span className={`font-mono text-[10px] uppercase ${taskStatusClass[task.status] ?? 'text-muted-foreground'}`}>
                            {task.status}
                          </span>
                          {task.lease_expires_at ? (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              lease until {timestamp(task.lease_expires_at, snapshot.timeZone)}
                            </span>
                          ) : null}
                          {task.status === 'failed' ? (
                            <RetryTask task={task} onMessage={setMessage} />
                          ) : null}
                          {task.error_message ? (
                            <p className="basis-full pl-8 text-xs text-destructive">{task.error_message}</p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 label-mono text-[10px]">Workflow events</h3>
                  {run.events.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No events recorded.</p>
                  ) : (
                    <ol className="space-y-2 border-l pl-3">
                      {run.events.slice(0, 12).map((event) => (
                        <li key={event.id} className="relative">
                          <span className="absolute top-1.5 -left-[17px] size-1.5 rounded-full bg-muted-foreground/50" />
                          <p className="text-xs leading-relaxed">{event.message}</p>
                          <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                            {event.event_type} · {timestamp(event.created_at, snapshot.timeZone)}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            </details>
          ))}
        </div>
      )}

      <p className="border-t pt-3 text-[11px] leading-relaxed text-muted-foreground">
        Queueing creates database records only. A worker must be configured with WORKFLOW_SECRET to claim
        tasks; claimed tasks carry expiring leases and must report completion or failure. No content is
        generated, no Kilo request is sent, and no Slack message is delivered by this screen.
      </p>
    </section>
  )
}
