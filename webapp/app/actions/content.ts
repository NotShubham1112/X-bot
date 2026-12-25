'use server'

import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'
import { CATEGORIES, type Category } from '@/lib/types'

export async function saveContentPostAction(input: {
  id: string
  title: string
  body: string
  category: Category
}): Promise<{ success: boolean; error?: string }> {
  if (
    !input ||
    !/^[0-9a-f-]{36}$/i.test(input.id) ||
    typeof input.title !== 'string' ||
    input.title.trim().length < 1 ||
    input.title.length > 300 ||
    typeof input.body !== 'string' ||
    input.body.length > 10000 ||
    !CATEGORIES.includes(input.category)
  ) {
    return { success: false, error: 'The post contains invalid content.' }
  }

  try {
    const user = await requireCurrentUser()
    const filter = `id=eq.${input.id}&user_id=eq.${user.id}`
    const existing = await supabaseAdminRequest<Array<{ id: string; title: string; body: string }>>(
      `/rest/v1/content_posts?select=id,title,body&${filter}&limit=1`,
    )
    if (!existing[0]) return { success: false, error: 'This post is not in your private database.' }

    const updated = await supabaseAdminRequest<Array<{ id: string }>>(
      `/rest/v1/content_posts?${filter}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          title: input.title.trim(),
          body: input.body,
          category: input.category,
        }),
      },
    )
    if (!updated.length) return { success: false, error: 'The post could not be updated.' }

    const previous = await supabaseAdminRequest<Array<{ version_number: number }>>(
      `/rest/v1/content_versions?select=version_number&post_id=eq.${input.id}&user_id=eq.${user.id}&order=version_number.desc&limit=1`,
    )
    const versionNumber = (previous[0]?.version_number ?? 0) + 1

    await supabaseAdminRequest<unknown>('/rest/v1/content_versions', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        user_id: user.id,
        post_id: input.id,
        version_number: versionNumber,
        title: input.title.trim(),
        body: input.body,
        change_note: 'Saved from Content Studio editor.',
      }),
    })

    return { success: true }
  } catch {
    return { success: false, error: 'Could not save this post. Check Supabase configuration and migration status.' }
  }
}
