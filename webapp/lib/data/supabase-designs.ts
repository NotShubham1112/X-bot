import 'server-only'

import type { Design, DesignType } from '@/lib/types'
import { requireCurrentUser } from '@/lib/supabase/auth'
import { createSignedStorageUrl, supabaseAdminRequest } from '@/lib/supabase/admin'

const BUCKET = 'content-assets'
const SIGNED_URL_TTL_SECONDS = 60 * 60
const DESIGN_TYPES = new Set<DesignType>([
  'editorial',
  'infographic',
  'architecture',
  'data-viz',
  'spotlight',
  'conceptual',
])

type DesignAssetRow = {
  id: string
  post_id: string | null
  title: string
  asset_type: 'svg' | 'png'
  storage_path: string
  mime_type: string
  width: number | null
  height: number | null
  file_size_bytes: number | string | null
  metadata: Record<string, unknown> | null
  created_at: string
}

type PostTitleRow = { id: string; title: string }

type AssetGroup = {
  key: string
  title: string
  postId: string | null
  svg?: DesignAssetRow
  png?: DesignAssetRow
}

function positiveNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

function numberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function paletteValue(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && /^#[0-9a-f]{3,8}$/i.test(item)).slice(0, 8)
}

function slugify(value: string, suffix: string): string {
  const base = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)
  return base ? `${base}-${suffix.slice(0, 8)}` : `design-${suffix.slice(0, 8)}`
}

function assetSizeKb(row?: DesignAssetRow): number {
  if (!row) return 0
  const bytes = positiveNumber(row.file_size_bytes)
  return bytes == null ? 0 : bytes / 1024
}

function groupRows(rows: DesignAssetRow[]): AssetGroup[] {
  const groups = new Map<string, AssetGroup>()

  for (const row of rows) {
    const metadata = row.metadata ?? {}
    const metadataKey = typeof metadata.design_id === 'string' ? metadata.design_id : null
    const key = row.post_id ?? metadataKey ?? row.title
    const group = groups.get(key) ?? {
      key,
      title: stringValue(metadata.design_title, row.title),
      postId: row.post_id,
    }

    if (row.asset_type === 'svg' && !group.svg) group.svg = row
    if (row.asset_type === 'png' && !group.png) group.png = row
    groups.set(key, group)
  }

  return [...groups.values()]
    .filter((group) => group.svg || group.png)
    .sort((a, b) => {
      const aDate = a.svg?.created_at ?? a.png?.created_at ?? ''
      const bDate = b.svg?.created_at ?? b.png?.created_at ?? ''
      return bDate.localeCompare(aDate)
    })
}

async function toDesign(group: AssetGroup, userId: string): Promise<Design> {
  const source = group.svg ?? group.png
  if (!source) throw new Error('Design asset group has no files')
  const metadata = source.metadata ?? {}
  const width = positiveNumber(source.width) ?? positiveNumber(metadata.width) ?? 0
  const height = positiveNumber(source.height) ?? positiveNumber(metadata.height) ?? 0
  const aspectRatio = stringValue(
    metadata.aspectRatio,
    width > 0 && height > 0 ? `${width}:${height}` : 'Unknown',
  )
  const typeValue = stringValue(metadata.designType ?? metadata.design_type, 'unknown')
  const type = DESIGN_TYPES.has(typeValue as DesignType) ? (typeValue as DesignType) : 'unknown'
  const signOwnedAsset = (row?: DesignAssetRow) => {
    if (!row) return Promise.resolve('')
    const ownerFolder = row.storage_path.split('/')[0]
    if (ownerFolder !== userId) {
      throw new Error('Stored design asset path is not scoped to the signed-in user')
    }
    return createSignedStorageUrl(BUCKET, row.storage_path, SIGNED_URL_TTL_SECONDS)
  }
  const [svgPath, pngPath] = await Promise.all([
    signOwnedAsset(group.svg),
    signOwnedAsset(group.png),
  ])
  const id = typeof metadata.design_id === 'string' ? metadata.design_id : source.id
  const slug = slugify(group.title, id)

  return {
    id,
    slug,
    title: group.title,
    type,
    template: stringValue(metadata.template, 'Not recorded'),
    aspectRatio,
    width,
    height,
    svgPath,
    pngPath,
    svgSizeKb: assetSizeKb(group.svg),
    pngSizeKb: assetSizeKb(group.png),
    postId: group.postId,
    createdAt: source.created_at,
    palette: paletteValue(metadata.palette),
    metadata: {
      font: stringValue(metadata.font, 'Not recorded'),
      elements: numberValue(metadata.elements),
      renderer: stringValue(metadata.renderer, 'Not recorded'),
      renderTimeMs: numberValue(metadata.renderTimeMs ?? metadata.render_time_ms),
    },
  }
}

export async function getPersistentDesigns(): Promise<{
  designs: Design[]
  posts: Record<string, { id: string; title: string }>
}> {
  const user = await requireCurrentUser()
  const params = new URLSearchParams({
    select: 'id,post_id,title,asset_type,storage_path,mime_type,width,height,file_size_bytes,metadata,created_at',
    user_id: `eq.${user.id}`,
    order: 'created_at.desc',
    limit: '500',
  })
  const rows = await supabaseAdminRequest<DesignAssetRow[]>(
    `/rest/v1/design_assets?${params.toString()}`,
  )
  const groups = groupRows(rows)
  const designs = await Promise.all(groups.map((group) => toDesign(group, user.id)))
  const postIds = [...new Set(groups.map((group) => group.postId).filter((id): id is string => Boolean(id)))]

  if (!postIds.length) return { designs, posts: {} }

  const postParams = new URLSearchParams({
    select: 'id,title',
    user_id: `eq.${user.id}`,
    id: `in.(${postIds.join(',')})`,
  })
  const postRows = await supabaseAdminRequest<PostTitleRow[]>(
    `/rest/v1/content_posts?${postParams.toString()}`,
  )
  return {
    designs,
    posts: Object.fromEntries(postRows.map((post) => [post.id, { id: post.id, title: post.title }])),
  }
}

export async function getPersistentDesignById(id: string): Promise<Design | null> {
  const { designs } = await getPersistentDesigns()
  return designs.find((design) => design.id === id) ?? null
}
