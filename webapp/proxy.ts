import { NextRequest, NextResponse } from 'next/server'

const ACCESS_COOKIE = 'content-studio-access'
const REFRESH_COOKIE = 'content-studio-refresh'

type AuthUser = { id: string; email?: string }
type RefreshedSession = { access_token?: string; refresh_token?: string; expires_in?: number }

async function readUser(url: string, anonKey: string, accessToken: string): Promise<AuthUser | null> {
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
  return (await response.json()) as AuthUser
}

function redirectToLogin(request: NextRequest, clearCookies = false) {
  const response = NextResponse.redirect(new URL('/login', request.url))
  if (clearCookies) {
    response.cookies.delete(ACCESS_COOKIE)
    response.cookies.delete(REFRESH_COOKIE)
  }
  return response
}

export async function proxy(request: NextRequest) {
  const ownerEmail = process.env.CONTENT_STUDIO_OWNER_EMAIL?.trim().toLowerCase()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, '')
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()

  if (!ownerEmail || !url || !anonKey) {
    return redirectToLogin(request)
  }

  let accessToken = request.cookies.get(ACCESS_COOKIE)?.value
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value
  if (!accessToken) return redirectToLogin(request)

  let user = await readUser(url, anonKey, accessToken)
  let refreshed: RefreshedSession | null = null

  if (!user && refreshToken) {
    try {
      const response = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      })
      if (response.ok) {
        refreshed = (await response.json()) as RefreshedSession
        if (refreshed?.access_token && refreshed.refresh_token) {
          accessToken = refreshed.access_token
          user = await readUser(url, anonKey, accessToken)
        }
      }
    } catch {
      return redirectToLogin(request, true)
    }
  }

  if (!user?.email || user.email.toLowerCase() !== ownerEmail) {
    return redirectToLogin(request, true)
  }

  if (refreshed?.access_token && refreshed.refresh_token) {
    request.cookies.set(ACCESS_COOKIE, refreshed.access_token)
    request.cookies.set(REFRESH_COOKIE, refreshed.refresh_token)
  }
  const response = NextResponse.next({ request })
  if (refreshed?.access_token && refreshed.refresh_token) {
    const secure = request.nextUrl.protocol === 'https:'
    response.cookies.set(ACCESS_COOKIE, refreshed.access_token, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: Math.max(60, refreshed.expires_in ?? 3600),
    })
    response.cookies.set(REFRESH_COOKIE, refreshed.refresh_token, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    })
  }

  return response
}

export const config = {
  matcher: ['/((?!api/|_next/static|_next/image|favicon.ico|login).*)'],
}
