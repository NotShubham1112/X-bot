import 'server-only'

import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'
import { STAGE_DEFS } from '@/lib/data/runs'

export type QueuedRunResult = {
  run_id: string
  created: boolean
  task_count: number
}

export type ClaimedAgentTask = {
  task_id: string
  user_id: string
  run_id: string
  agent_key: string
  task_key: string
  sequence_number: number
  input: Record<string, unknown>
  attempts: number
  claim_token: string
  lease_expires_at: string
}

export type CompletedAgentTaskResult = {
  task_id: string
  task_status: 'completed' | 'failed' | 'skipped'
  run_id: string
  run_status: 'queued' | 'running' | 'completed' | 'failed' | 'paused' | 'cancelled'
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function queueManualAgentRun(idempotencyKey: string): Promise<QueuedRunResult> {
  const user = await requireCurrentUser()
  if (!UUID_PATTERN.test(idempotencyKey)) throw new Error('A valid idempotency key is required')

  const tasks = STAGE_DEFS.map((stage) => ({
    agentKey: stage.ownerAgentId,
    taskKey: stage.key,
    input: {
      stageName: stage.name,
      description: stage.description,
      requestedPosts: 5,
    },
  }))

  return supabaseAdminRequest<QueuedRunResult>('/rest/v1/rpc/queue_agent_run', {
    method: 'POST',
    body: JSON.stringify({
      p_user_id: user.id,
      p_trigger: 'manual',
      p_idempotency_key: idempotencyKey,
      p_tasks: tasks,
    }),
  })
}

/**
 * Internal worker operation. Call only from a server route protected by WORKFLOW_SECRET.
 * Tasks are claimed in sequence; only the earliest non-terminal stage in each run is eligible.
 */
export async function claimNextAgentTask(input: {
  workerId: string
  runId?: string | null
  leaseSeconds?: number
}): Promise<ClaimedAgentTask | null> {
  if (!/^[a-zA-Z0-9._:-]{1,128}$/.test(input.workerId)) {
    throw new Error('Invalid worker ID')
  }
  if (input.runId && !UUID_PATTERN.test(input.runId)) {
    throw new Error('Invalid run ID')
  }

  return supabaseAdminRequest<ClaimedAgentTask | null>('/rest/v1/rpc/claim_next_agent_task', {
    method: 'POST',
    body: JSON.stringify({
      p_worker_id: input.workerId,
      p_run_id: input.runId ?? null,
      p_lease_seconds: input.leaseSeconds ?? 900,
    }),
  })
}

/**
 * Internal worker operation. The short-lived claim token prevents stale workers from
 * completing a task after its lease has expired or another worker has reclaimed it.
 */
export async function completeAgentTask(input: {
  taskId: string
  claimToken: string
  status: 'completed' | 'failed' | 'skipped'
  output?: Record<string, unknown> | null
  errorMessage?: string | null
}): Promise<CompletedAgentTaskResult> {
  if (!UUID_PATTERN.test(input.taskId) || !UUID_PATTERN.test(input.claimToken)) {
    throw new Error('Invalid task ID or claim token')
  }

  return supabaseAdminRequest<CompletedAgentTaskResult>('/rest/v1/rpc/complete_agent_task', {
    method: 'POST',
    body: JSON.stringify({
      p_task_id: input.taskId,
      p_claim_token: input.claimToken,
      p_status: input.status,
      p_output: input.output ?? null,
      p_error_message: input.errorMessage ?? null,
    }),
  })
}

export async function retryFailedAgentTask(taskId: string): Promise<void> {
  const user = await requireCurrentUser()
  if (!UUID_PATTERN.test(taskId)) throw new Error('Invalid task ID')

  await supabaseAdminRequest('/rest/v1/rpc/retry_failed_agent_task', {
    method: 'POST',
    body: JSON.stringify({
      p_user_id: user.id,
      p_task_id: taskId,
    }),
  })
}
