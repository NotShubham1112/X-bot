import 'server-only'

import { timingSafeEqual } from 'node:crypto'

export function isWorkflowSecretConfigured(): boolean {
  return Boolean(process.env.WORKFLOW_SECRET?.trim())
}

export function isAuthorizedWorkflowRequest(request: Request): boolean {
  const expected = process.env.WORKFLOW_SECRET?.trim()
  const authorization = request.headers.get('authorization')
  if (!expected || !authorization) return false

  const match = /^Bearer\s+(.+)$/i.exec(authorization)
  if (!match?.[1]) return false

  const expectedBuffer = Buffer.from(expected)
  const suppliedBuffer = Buffer.from(match[1].trim())
  return (
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer)
  )
}
