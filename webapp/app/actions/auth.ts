'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getSupabasePublicEnvironment } from '@/lib/env'
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/supabase/auth'

export interface LoginState {
  error: string | null
}

export async function loginAction(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')
  const ownerEmail = process.env.CONTENT_STUDIO_OWNER_EMAIL?.trim().toLowerCase()

  if (!email || !password) return { error: 'Enter your email and password.' }
  if (!ownerEmail) return { error: 'Workspace owner is not configured. Set CONTENT_STUDIO_OWNER_EMAIL.' }
  if (email !== ownerEmail) return { error: 'Email or password is incorrect.' }

  try {
    const { url, anonKey } = getSupabasePublicEnvironment()
    const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    })

    if (!response.ok) return { error: 'Email or password is incorrect.' }

    const session = (await response.json()) as {
      access_token?: string
      refresh_token?: string
      expires_in?: number
      user?: { email?: string }
    }

    if (
      !session.access_token ||
      !session.refresh_token ||
      session.user?.email?.toLowerCase() !== ownerEmail
    ) {
      return { error: 'The returned account is not authorised for this workspace.' }
    }

    const store = await cookies()
    const secure = process.env.NODE_ENV === 'production'
    store.set(ACCESS_COOKIE, session.access_token, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: Math.max(60, session.expires_in ?? 3600),
    })
    store.set(REFRESH_COOKIE, session.refresh_token, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    })
  } catch {
    return { error: 'Unable to reach Supabase. Check the project URL and try again.' }
  }

  redirect('/dashboard')
}

export async function signOutAction(): Promise<void> {
  const store = await cookies()
  const accessToken = store.get(ACCESS_COOKIE)?.value
  if (accessToken) {
    try {
      const { url, anonKey } = getSupabasePublicEnvironment()
      await fetch(`${url}/auth/v1/logout`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(3000),
      })
    } catch {
      // Local cookies are cleared even if the remote logout endpoint is unavailable.
    }
  }
  store.delete(ACCESS_COOKIE)
  store.delete(REFRESH_COOKIE)
  redirect('/login')
}
