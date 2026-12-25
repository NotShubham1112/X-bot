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
    await supabaseAdminRequest<unknown>(
      '/rest/v1/rpc/save_content_post_with_version',
      {
        method: 'POST',
        body: JSON.stringify({
          p_user_id: user.id,
          p_post_id: input.id,
          p_title: input.title.trim(),
          p_body: input.body,
          p_category: input.category,
        }),
      },
    )

    return { success: true }
  } catch {
    return { success: false, error: 'Could not save this post. Check Supabase configuration and migration status.' }
  }
}
