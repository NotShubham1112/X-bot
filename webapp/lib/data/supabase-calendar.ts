import 'server-only'

import { getPersistentContentPosts } from '@/lib/data/supabase-content'
import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'

type ProfileRow = { timezone: string | null }

function todayInTimeZone(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
  }
}

export async function getPersistentCalendarData() {
  const user = await requireCurrentUser()
  const profiles = await supabaseAdminRequest<ProfileRow[]>(
    `/rest/v1/profiles?select=timezone&id=eq.${user.id}&limit=1`,
  )
  const timeZone = profiles[0]?.timezone || 'Asia/Kolkata'
  const posts = await getPersistentContentPosts()

  return {
    today: todayInTimeZone(timeZone),
    timeZone,
    posts,
  }
}
