import 'server-only'

type SupabaseEnvironment = {
  url: string
  anonKey: string
  serviceRoleKey: string
}

function readRequired(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

export function getSupabasePublicEnvironment(): { url: string; anonKey: string } {
  const url = readRequired('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, '')
  const anonKey = readRequired('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must be a valid URL')
  }
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error('Supabase URL must use HTTPS outside localhost')
  }
  return { url, anonKey }
}

export function getSupabaseEnvironment(): SupabaseEnvironment {
  const url = readRequired('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, '')
  const anonKey = readRequired('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  const serviceRoleKey = readRequired('SUPABASE_SERVICE_ROLE_KEY')

  if (serviceRoleKey === anonKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY must not equal the public anon key')
  }

  return { url, anonKey, serviceRoleKey }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() &&
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() &&
    process.env.CONTENT_STUDIO_OWNER_EMAIL?.trim(),
  )
}
