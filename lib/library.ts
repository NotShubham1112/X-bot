import type { LibraryQuery, LibraryResult, Post } from '@/lib/types'

export function filterPosts(items: Post[], query: LibraryQuery): Post[] {
  const search = query.search?.trim().toLowerCase()
  return items.filter((post) => {
    if (search) {
      const haystack = `${post.title} ${post.excerpt} ${post.body} ${post.category}`.toLowerCase()
      if (!haystack.includes(search)) return false
    }
    if (query.category && query.category !== 'all' && post.category !== query.category) {
      return false
    }
    if (query.status && query.status !== 'all' && post.status !== query.status) return false
    if (query.delivery && query.delivery !== 'all' && post.deliveryStatus !== query.delivery) {
      return false
    }
    if (query.minQuality != null && (post.qualityScore ?? 0) < query.minQuality) return false
    return true
  })
}

export function sortPosts(items: Post[], sort: LibraryQuery['sort'] = 'newest'): Post[] {
  const sorted = [...items]
  switch (sort) {
    case 'oldest':
      return sorted.sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number)
    case 'quality':
      return sorted.sort((a, b) => (b.qualityScore ?? 0) - (a.qualityScore ?? 0))
    case 'title':
      return sorted.sort((a, b) => a.title.localeCompare(b.title))
    default:
      return sorted.sort((a, b) => b.date.localeCompare(a.date) || a.number - b.number)
  }
}

export function queryLibrary(items: Post[], query: LibraryQuery = {}): LibraryResult {
  const pageSize = query.pageSize ?? 6
  const filtered = sortPosts(filterPosts(items, query), query.sort)
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const page = Math.min(Math.max(1, query.page ?? 1), totalPages)
  const start = (page - 1) * pageSize
  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page,
    pageSize,
  }
}
