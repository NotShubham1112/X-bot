import 'server-only'

import { cookies } from 'next/headers'
import { getSupabasePublicEnvironment } from '@/lib/env'

export const ACCESS_COOKIE = 'content-studio-access'
export const REFRESH_COOKIE = 'content-studio-refresh'

export interface SupabaseUser {
  id: string
  email?: string
  role?: string
  app_metadata?: Record<string, unknown>
  user_metadata?: Record<string, unknown>
}

export async function getCurrentUser(): Promise<SupabaseUser | null> {
  const store = await cookies()
  const accessToken = store.get(ACCESS_COOKIE)?.value
  if (!accessToken) return null

  const { url, anonKey } = getSupabasePublicEnvironment()
  let response: Response
  try {
    response = await fetch(`${url}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
    })
  } catch {
    return null
  }

  if (!response.ok) return null
  return (await response.json()) as SupabaseUser
}

export async function requireCurrentUser(): Promise<SupabaseUser> {
  const user = await getCurrentUser()
  const ownerEmail = process.env.CONTENT_STUDIO_OWNER_EMAIL?.trim().toLowerCase()

  if (!user?.email || !ownerEmail || user.email.toLowerCase() !== ownerEmail) {
    throw new Error('Authentication required')
  }

  return user
}
