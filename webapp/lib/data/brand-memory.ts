import 'server-only'

import { brandMemory as defaults } from '@/lib/data/memory'
import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'
import type { BrandMemorySection } from '@/lib/types'

type BrandMemoryRow = {
  memory_key: string
  group_name: 'textual' | 'visual'
  title: string
  content: string
  metadata: { description?: string; tokens?: { label: string; value: string }[] } | null
}

export async function getBrandMemorySections(): Promise<{
  sections: BrandMemorySection[]
  persisted: boolean
}> {
  const user = await requireCurrentUser()
  const rows = await supabaseAdminRequest<BrandMemoryRow[]>(
    `/rest/v1/brand_memory?select=memory_key,group_name,title,content,metadata&user_id=eq.${user.id}&order=created_at.asc`,
  )

  if (!rows.length) return { sections: defaults, persisted: false }

  return {
    persisted: true,
    sections: rows.map((row) => ({
      id: row.memory_key,
      group: row.group_name,
      title: row.title,
      content: row.content,
      description: row.metadata?.description ?? '',
      tokens: row.metadata?.tokens ?? [],
    })),
  }
}
