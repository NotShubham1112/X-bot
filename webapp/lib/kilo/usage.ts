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


export type KiloConnectionHealth = {
  lastSuccessAt: string
  model: string
  provider: string
  latencyMs: number | null
  inputTokens: number
  outputTokens: number
}

type KiloConnectionHealthRow = {
  created_at: string
  model: string
  provider: string
  latency_ms: number | null
  input_tokens: number
  output_tokens: number
}

/**
 * Reads the latest successful connection test for the authenticated owner.
 * Connection tests are already recorded as model_usage rows with purpose=connection_test.
 */
export async function getLatestKiloConnectionSuccess(
  userId: string,
): Promise<KiloConnectionHealth | null> {
  const query = new URLSearchParams({
    select: 'created_at,model,provider,latency_ms,input_tokens,output_tokens',
    user_id: `eq.${userId}`,
    'metadata->>purpose': 'eq.connection_test',
    order: 'created_at.desc',
    limit: '1',
  })
  const rows = await supabaseAdminRequest<KiloConnectionHealthRow[]>(
    `/rest/v1/model_usage?${query.toString()}`,
  )
  const latest = rows[0]
  if (!latest) return null

  return {
    lastSuccessAt: latest.created_at,
    model: latest.model,
    provider: latest.provider,
    latencyMs: latest.latency_ms,
    inputTokens: latest.input_tokens,
    outputTokens: latest.output_tokens,
  }
}
