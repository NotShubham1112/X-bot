import 'server-only'

import { CATEGORIES, type Category, type Post, type PostVersion } from '@/lib/types'
import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'

type ContentPostRow = {
  id: string
  content_date: string
  slot_number: number
  title: string
  category: string
  content_type: string
  body: string
  notes: string
  status: string
  quality_score: number | null
  source_ids: string[] | null
  metadata: Record<string, unknown> | null
  created_at: string
  updated_at: string
}

type VersionRow = {
  id: string
  version_number: number
  title: string
  body: string
  change_note: string | null
  created_at: string
}

const countWords = (value: string) => value.trim().split(/\s+/).filter(Boolean).length

function toVersion(row: VersionRow): PostVersion {
  return {
    id: row.id,
    label: row.version_number === 1 ? 'First saved version' : `Version ${row.version_number}`,
    createdAt: row.created_at,
    author: 'Workspace owner',
    wordCount: countWords(row.body),
    note: row.change_note ?? 'Saved content revision.',
  }
}

function toPost(row: ContentPostRow, versions: PostVersion[] = []): Post {
  const metadata = row.metadata ?? {}
  const body = row.body ?? ''
  const category = CATEGORIES.includes(row.category as Category) ? (row.category as Category) : 'AI Agents'
  const status = ['delivered', 'generated', 'in_review', 'needs_attention', 'planned'].includes(row.status)
    ? (row.status as Post['status'])
    : 'generated'
  const assetStatus = ['rendered', 'svg_only', 'pending', 'failed'].includes(String(metadata.assetStatus))
    ? (metadata.assetStatus as Post['assetStatus'])
    : 'pending'
  const deliveryStatus = ['delivered', 'pending', 'failed', 'not_scheduled'].includes(String(metadata.deliveryStatus))
    ? (metadata.deliveryStatus as Post['deliveryStatus'])
    : 'not_scheduled'

  return {
    id: row.id,
    number: row.slot_number,
    date: row.content_date,
    title: row.title,
    category,
    contentType: row.content_type,
    status,
    excerpt: typeof metadata.excerpt === 'string' ? metadata.excerpt : body.split('\n')[0]?.slice(0, 140) ?? '',
    body,
    notes: row.notes ?? '',
    sourceIds: row.source_ids ?? [],
    designId: typeof metadata.designId === 'string' ? metadata.designId : null,
    qualityScore: row.quality_score == null ? null : Number(row.quality_score),
    wordCount: countWords(body),
    charCount: body.length,
    assetStatus,
    deliveryStatus,
    checks: Array.isArray(metadata.checks) ? (metadata.checks as Post['checks']) : [],
    versions,
  }
}

async function getVersions(userId: string, postIds: string[]): Promise<Map<string, PostVersion[]>> {
  if (!postIds.length) return new Map()
  const params = new URLSearchParams({
    select: 'id,post_id,version_number,title,body,change_note,created_at',
    user_id: `eq.${userId}`,
    order: 'version_number.asc',
    post_id: `in.(${postIds.join(',')})`,
  })
  const rows = await supabaseAdminRequest<(VersionRow & { post_id: string })[]>(
    `/rest/v1/content_versions?${params.toString()}`,
  )
  const grouped = new Map<string, PostVersion[]>()
  for (const row of rows) {
    if (!postIds.includes(row.post_id)) continue
    const current = grouped.get(row.post_id) ?? []
    current.push(toVersion(row))
    grouped.set(row.post_id, current)
  }
  return grouped
}

export async function getPersistentContentPosts(): Promise<Post[]> {
  const user = await requireCurrentUser()
  const params = new URLSearchParams({
    select: 'id,content_date,slot_number,title,category,content_type,body,notes,status,quality_score,source_ids,metadata,created_at,updated_at',
    user_id: `eq.${user.id}`,
    order: 'content_date.desc,slot_number.asc',
  })
  const rows = await supabaseAdminRequest<ContentPostRow[]>(`/rest/v1/content_posts?${params.toString()}`)
  const versions = await getVersions(user.id, rows.map((row) => row.id))
  return rows.map((row) => toPost(row, versions.get(row.id) ?? []))
}

export async function getPersistentContentPost(id: string): Promise<Post | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const user = await requireCurrentUser()
  const params = new URLSearchParams({
    select: 'id,content_date,slot_number,title,category,content_type,body,notes,status,quality_score,source_ids,metadata,created_at,updated_at',
    id: `eq.${id}`,
    user_id: `eq.${user.id}`,
    limit: '1',
  })
  const rows = await supabaseAdminRequest<ContentPostRow[]>(`/rest/v1/content_posts?${params.toString()}`)
  if (!rows[0]) return null
  const versions = await getVersions(user.id, [id])
  return toPost(rows[0], versions.get(id) ?? [])
}
