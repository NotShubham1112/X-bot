import 'server-only'

import type { ResearchCategory, ResearchSource, VerificationStatus } from '@/lib/types'
import { getPersistentContentPosts } from '@/lib/data/supabase-content'
import { requireCurrentUser } from '@/lib/supabase/auth'
import { supabaseAdminRequest } from '@/lib/supabase/admin'

const RESEARCH_CATEGORIES = new Set<ResearchCategory>([
  'AI agents',
  'LLMs',
  'Developer tools',
  'Research papers',
  'Open source',
  'MCP',
  'Infrastructure',
])

type ResearchItemRow = {
  id: string
  topic: string
  summary: string | null
  url: string
  domain: string | null
  publication_date: string | null
  discovered_at: string
  category: string
  verification: string
  relevance: number | string | null
  key_points: unknown
}

function textValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback
}

function dateValue(value: string | null): string {
  return value ? value.slice(0, 10) : 'Not recorded'
}

function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function toKeyPoints(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function toResearchSource(
  row: ResearchItemRow,
  relatedPostIds: string[],
): ResearchSource {
  const category = RESEARCH_CATEGORIES.has(row.category as ResearchCategory)
    ? (row.category as ResearchCategory)
    : 'Other'
  const verification: VerificationStatus =
    row.verification === 'verified' || row.verification === 'disputed'
      ? row.verification
      : 'unverified'
  const relevanceValue = row.relevance == null ? null : Number(row.relevance)
  const relevance = relevanceValue != null && Number.isFinite(relevanceValue)
    ? Math.min(10, Math.max(0, relevanceValue))
    : null

  return {
    id: row.id,
    topic: textValue(row.topic, 'Untitled source'),
    summary: textValue(row.summary),
    url: textValue(row.url),
    domain: textValue(row.domain) || domainFromUrl(row.url),
    publicationDate: dateValue(row.publication_date),
    discoveredDate: dateValue(row.discovered_at),
    category,
    verification,
    relevance,
    relatedPostIds,
    keyPoints: toKeyPoints(row.key_points),
  }
}

export async function getPersistentResearchSources(): Promise<ResearchSource[]> {
  const user = await requireCurrentUser()
  const params = new URLSearchParams({
    select: 'id,topic,summary,url,domain,publication_date,discovered_at,category,verification,relevance,key_points',
    user_id: `eq.${user.id}`,
    order: 'discovered_at.desc',
    limit: '500',
  })
  const [rows, posts] = await Promise.all([
    supabaseAdminRequest<ResearchItemRow[]>(
      `/rest/v1/research_items?${params.toString()}`,
    ),
    getPersistentContentPosts(),
  ])

  return rows.map((row) => {
    const relatedPostIds = posts
      .filter((post) => post.sourceIds.includes(row.id))
      .map((post) => post.id)
    return toResearchSource(row, relatedPostIds)
  })
}
