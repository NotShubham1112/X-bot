import { NextResponse } from 'next/server'
import { isSupabaseConfigured } from '@/lib/env'
import { checkSupabaseConnection } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        status: 'needs_configuration',
        service: 'content-studio',
        checks: { application: 'ok', supabase: 'not_configured' },
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const connection = await checkSupabaseConnection()
    return NextResponse.json(
      {
        status: connection.ok ? 'ok' : 'degraded',
        service: 'content-studio',
        checks: {
          application: 'ok',
          supabase: connection.ok ? 'connected' : 'unavailable',
        },
      },
      {
        status: connection.ok ? 200 : 503,
        headers: { 'Cache-Control': 'no-store' },
      },
    )
  } catch {
    return NextResponse.json(
      {
        status: 'degraded',
        service: 'content-studio',
        checks: { application: 'ok', supabase: 'unavailable' },
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
