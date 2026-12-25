'use server'

import { requireCurrentUser } from '@/lib/supabase/auth'
import { createKiloChatCompletion, isKiloConfigured, KiloGatewayError } from '@/lib/kilo/gateway'
import { recordKiloUsage } from '@/lib/kilo/usage'

export type KiloTestResult =
  | {
      success: true
      model: string
      latencyMs: number
      inputTokens: number
      outputTokens: number
      costUsd: number | null
      checkedAt: string
    }
  | {
      success: false
      message: string
      gatewayResponded?: boolean
    }

export async function testKiloGatewayAction(): Promise<KiloTestResult> {
  try {
    const user = await requireCurrentUser()
    if (!isKiloConfigured()) {
      return {
        success: false,
        message: 'KILO_API_KEY is missing from the Vercel server environment. No request was sent.',
      }
    }

    const completion = await createKiloChatCompletion({
      messages: [
        {
          role: 'system',
          content: 'You are performing a connectivity check. Reply with exactly KILO_OK and nothing else.',
        },
        { role: 'user', content: 'Reply with the connection check token.' },
      ],
      maxTokens: 16,
      temperature: 0,
    })

    try {
      await recordKiloUsage({
        userId: user.id,
        completion,
        purpose: 'connection_test',
      })
    } catch {
      return {
        success: false,
        gatewayResponded: true,
        message: 'Kilo responded, but the usage record could not be saved to Supabase. Check the model_usage table and server logs.',
      }
    }

    return {
      success: true,
      model: completion.model,
      checkedAt: new Date().toISOString(),
      latencyMs: completion.latencyMs,
      inputTokens: completion.inputTokens,
      outputTokens: completion.outputTokens,
      costUsd: completion.costUsd,
    }
  } catch (error) {
    if (error instanceof KiloGatewayError) {
      const diagnostic = [error.status == null ? null : `HTTP ${error.status}`, error.code]
        .filter(Boolean)
        .join(' · ')
      return {
        success: false,
        message: diagnostic ? `${error.message} (${diagnostic})` : error.message,
      }
    }
    return {
      success: false,
      message: 'The Kilo connection test failed before it could be recorded. Check authentication and server configuration.',
    }
  }
}
