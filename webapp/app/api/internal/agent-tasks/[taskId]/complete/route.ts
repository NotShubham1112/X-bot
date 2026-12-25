import { NextResponse } from 'next/server'
import { completeAgentTask } from '@/lib/workflows/runner'
import {
  isAuthorizedWorkflowRequest,
  isWorkflowSecretConfigured,
} from '@/lib/workflows/worker-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TERMINAL_STATUSES = new Set(['completed', 'failed', 'skipped'])

export async function POST(
  request: Request,
  context: { params: Promise<{ taskId: string }> },
) {
  if (!isWorkflowSecretConfigured()) {
    return NextResponse.json(
      { error: 'Worker access is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  if (!isAuthorizedWorkflowRequest(request)) {
    return NextResponse.json(
      { error: 'Unauthorized.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const { taskId } = await context.params
  if (!UUID_PATTERN.test(taskId)) {
    return NextResponse.json(
      { error: 'Invalid task ID.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const body = await request.json().catch(() => null) as
    | {
        claimToken?: unknown
        status?: unknown
        output?: unknown
        errorMessage?: unknown
      }
    | null

  if (
    !body ||
    typeof body.claimToken !== 'string' ||
    !UUID_PATTERN.test(body.claimToken) ||
    typeof body.status !== 'string' ||
    !TERMINAL_STATUSES.has(body.status)
  ) {
    return NextResponse.json(
      { error: 'A valid claimToken and terminal task status are required.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  if (body.output != null) {
    if (
      typeof body.output !== 'object' ||
      Array.isArray(body.output) ||
      JSON.stringify(body.output).length > 100_000
    ) {
      return NextResponse.json(
        { error: 'output must be a JSON object no larger than 100 KB.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  }
  if (body.errorMessage != null && (
    typeof body.errorMessage !== 'string' || body.errorMessage.length > 1000
  )) {
    return NextResponse.json(
      { error: 'errorMessage must be a string of at most 1000 characters.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const result = await completeAgentTask({
      taskId,
      claimToken: body.claimToken,
      status: body.status as 'completed' | 'failed' | 'skipped',
      output: body.output as Record<string, unknown> | null | undefined,
      errorMessage: body.errorMessage as string | null | undefined,
    })
    return NextResponse.json(
      { result },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    return NextResponse.json(
      { error: 'The task claim is invalid, expired, or could not be completed.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
