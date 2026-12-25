import 'server-only'

import type { KiloCompletion } from '@/lib/kilo/gateway'
import { supabaseAdminRequest } from '@/lib/supabase/admin'

export async function recordKiloUsage(input: {
  userId: string
  completion: KiloCompletion
  purpose: 'connection_test' | 'agent_task'
  runId?: string | null
  taskId?: string | null
}): Promise<void> {
  const { completion } = input
  await supabaseAdminRequest<unknown>('/rest/v1/model_usage', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      user_id: input.userId,
      run_id: input.runId ?? null,
      task_id: input.taskId ?? null,
      provider: completion.provider,
      model: completion.model,
      input_tokens: completion.inputTokens,
      output_tokens: completion.outputTokens,
      cost_usd: completion.costUsd,
      latency_ms: completion.latencyMs,
      gateway_request_id: completion.requestId,
      metadata: {
        gateway: 'kilo',
        purpose: input.purpose,
        finishReason: completion.finishReason,
        totalTokens: completion.totalTokens,
        costMicrodollars: completion.costMicrodollars,
        costReported: completion.costUsd != null,
        cacheWriteTokens: completion.cacheWriteTokens,
        cacheHitTokens: completion.cacheHitTokens,
        isByok: completion.isByok,
      },
    }),
  })
}
