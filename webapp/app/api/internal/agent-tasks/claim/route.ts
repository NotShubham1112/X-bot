import { NextResponse } from 'next/server'
import { claimNextAgentTask } from '@/lib/workflows/runner'
import {
  isAuthorizedWorkflowRequest,
  isWorkflowSecretConfigured,
} from '@/lib/workflows/worker-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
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

  const body = await request.json().catch(() => null) as
    | { workerId?: unknown; runId?: unknown; leaseSeconds?: unknown }
    | null
  if (!body || typeof body.workerId !== 'string' || !/^[a-zA-Z0-9._:-]{1,128}$/.test(body.workerId)) {
    return NextResponse.json(
      { error: 'A valid workerId is required.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  if (body.runId != null && (typeof body.runId !== 'string' || !UUID_PATTERN.test(body.runId))) {
    return NextResponse.json(
      { error: 'runId must be a UUID when provided.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  if (
    body.leaseSeconds != null &&
    (!Number.isInteger(body.leaseSeconds) || Number(body.leaseSeconds) < 30 || Number(body.leaseSeconds) > 3600)
  ) {
    return NextResponse.json(
      { error: 'leaseSeconds must be an integer between 30 and 3600.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const task = await claimNextAgentTask({
      workerId: body.workerId,
      runId: typeof body.runId === 'string' ? body.runId : null,
      leaseSeconds: typeof body.leaseSeconds === 'number' ? body.leaseSeconds : 900,
    })
    return NextResponse.json(
      { task },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    return NextResponse.json(
      { error: 'The worker could not claim a task.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
