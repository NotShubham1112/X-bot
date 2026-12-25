'use server'

import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'
import type { BrandMemorySection } from '@/lib/types'

export async function saveBrandMemoryAction(
  sections: BrandMemorySection[],
): Promise<{ success: boolean; error?: string }> {
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > 40) {
    return { success: false, error: 'Invalid brand memory payload.' }
  }

  for (const section of sections) {
    if (
      typeof section.id !== 'string' ||
      !/^[a-z0-9-]{1,80}$/.test(section.id) ||
      (section.group !== 'textual' && section.group !== 'visual') ||
      typeof section.title !== 'string' ||
      section.title.length > 160 ||
      typeof section.content !== 'string' ||
      section.content.length > 30000 ||
      typeof section.description !== 'string' ||
      section.description.length > 1000 ||
      !Array.isArray(section.tokens) ||
      section.tokens.length > 20 ||
      section.tokens.some((token) =>
        !token || typeof token.label !== 'string' || token.label.length > 80 ||
        typeof token.value !== 'string' || token.value.length > 120
      )
    ) {
      return { success: false, error: 'A brand memory section contains invalid data.' }
    }
  }

  try {
    const user = await requireCurrentUser()
    const rows = sections.map((section) => ({
      user_id: user.id,
      memory_key: section.id,
      group_name: section.group,
      title: section.title,
      content: section.content,
      metadata: {
        description: section.description.slice(0, 1000),
        tokens: section.tokens.slice(0, 20).map((token) => ({
          label: token.label.slice(0, 80),
          value: token.value.slice(0, 120),
        })),
      },
    }))

    await supabaseAdminRequest<unknown>(
      '/rest/v1/brand_memory?on_conflict=user_id,memory_key',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(rows),
      },
    )

    return { success: true }
  } catch {
    return { success: false, error: 'Could not save brand memory. Check Supabase configuration and migration status.' }
  }
}
