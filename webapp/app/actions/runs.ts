'use server'

import {
  queueManualAgentRun,
  retryFailedAgentTask,
} from '@/lib/workflows/runner'

export type RunActionResult =
  | { success: true; runId?: string; taskCount?: number; created?: boolean }
  | { success: false; message: string }

export async function queueManualRunAction(idempotencyKey: string): Promise<RunActionResult> {
  try {
    const result = await queueManualAgentRun(idempotencyKey)
    return {
      success: true,
      runId: result.run_id,
      taskCount: result.task_count,
      created: result.created,
    }
  } catch {
    return {
      success: false,
      message: 'The run could not be queued. Check the database migration and workspace configuration.',
    }
  }
}

export async function retryFailedTaskAction(taskId: string): Promise<RunActionResult> {
  try {
    await retryFailedAgentTask(taskId)
    return { success: true }
  } catch {
    return {
      success: false,
      message: 'The task could not be re-queued. It may no longer be failed or may not belong to this workspace.',
    }
  }
}
