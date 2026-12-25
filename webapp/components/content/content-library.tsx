'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  LayoutGrid,
  Library,
  Rows3,
  Search,
  X,
} from 'lucide-react'
import { DesignArt } from '@/components/shared/design-frame'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { triggerSequentialDownloads } from '@/lib/download'
import { formatShortDate } from '@/lib/format'
import { queryLibrary } from '@/lib/library'
import { CATEGORIES, type Category, type DeliveryStatus, type Post, type PostStatus } from '@/lib/types'
import type { Design } from '@/lib/types'
import { cn } from '@/lib/utils'

interface ContentLibraryProps {
  posts: Post[]
  designs: Record<string, Design>
  svgs: Record<string, string>
  sourceCounts: Record<string, number>
  totalDesignKb: number
}

const PAGE_SIZE = 6

const STATUS_OPTIONS: { value: PostStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'generated', label: 'Generated' },
  { value: 'in_review', label: 'In review' },
  { value: 'needs_attention', label: 'Needs attention' },
]

const DELIVERY_OPTIONS: { value: DeliveryStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'Any delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
]

const QUALITY_OPTIONS = [
  { value: 'any', label: 'Any quality' },
  { value: '9', label: '9.0 and above' },
  { value: '8.5', label: '8.5 and above' },
  { value: '8', label: '8.0 and above' },
]

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'quality', label: 'Highest quality' },
  { value: 'title', label: 'Title A–Z' },
]

function FilterSelect({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  className?: string
}) {
  const current = options.find((option) => option.value === value)?.label ?? label
  return (
    <Select value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger size="sm" aria-label={label} className={cn('h-8 w-auto min-w-[136px] bg-card', className)}>
        <SelectValue>{(selected: string) => options.find((o) => o.value === selected)?.label ?? current}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function ContentLibrary({
  posts,
  designs,
  svgs,
  sourceCounts,
  totalDesignKb,
}: ContentLibraryProps) {
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [status, setStatus] = useState<PostStatus | 'all'>('all')
  const [delivery, setDelivery] = useState<DeliveryStatus | 'all'>('all')
  const [minQuality, setMinQuality] = useState('any')
  const [sort, setSort] = useState<'newest' | 'oldest' | 'quality' | 'title'>('newest')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string[]>([])

  const result = useMemo(
    () =>
      queryLibrary(posts, {
        search,
        category,
        status,
        delivery,
        minQuality: minQuality === 'any' ? undefined : Number(minQuality),
        sort,
        page,
        pageSize: PAGE_SIZE,
      }),
    [posts, search, category, status, delivery, minQuality, sort, page],
  )

  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE))
  const filtersActive =
    search.trim() !== '' || category !== 'all' || status !== 'all' || delivery !== 'all' || minQuality !== 'any'

  const clearFilters = () => {
    setSearch('')
    setCategory('all')
    setStatus('all')
    setDelivery('all')
    setMinQuality('any')
    setPage(1)
  }

  const toggleSelected = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  const pageIds = result.items.map((post) => post.id)
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id))

  const toggleAllOnPage = () => {
    setSelected((current) =>
      allOnPageSelected
        ? current.filter((id) => !pageIds.includes(id))
        : Array.from(new Set([...current, ...pageIds])),
    )
  }

  const downloadSelected = () => {
    const files = selected.flatMap((id) => {
      const design = designs[id]
      if (!design) return []
      return [
        { url: design.pngPath, fileName: `${design.slug}.png` },
        { url: design.svgPath, fileName: `${design.slug}.svg` },
      ]
    })
    triggerSequentialDownloads(files)
  }

  const setFilter = (updater: () => void) => {
    updater()
    setPage(1)
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(event) => setFilter(() => setSearch(event.target.value))}
              placeholder="Search titles, copy and categories…"
              aria-label="Search content"
              className="h-9 pl-9 text-[13.5px]"
            />
            {search ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setFilter(() => setSearch(''))}
                className="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="View mode"
            className="inline-flex h-9 items-center rounded-[10px] bg-secondary/80 p-[2px]"
          >
            {(
              [
                { value: 'list', label: 'List view', Icon: Rows3 },
                { value: 'grid', label: 'Grid view', Icon: LayoutGrid },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={view === option.value}
                aria-label={option.label}
                title={option.label}
                onClick={() => setView(option.value)}
                className={cn(
                  'grid size-8 place-items-center rounded-[8px] transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25',
                  view === option.value
                    ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <option.Icon className="size-3.5" />
              </button>
            ))}
          </div>

          <FilterSelect
            label="Sort by"
            value={sort}
            options={SORT_OPTIONS}
            onChange={(next) => setFilter(() => setSort(next as typeof sort))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            label="Category"
            value={category}
            options={[{ value: 'all', label: 'All categories' }, ...CATEGORIES.map((item) => ({ value: item, label: item }))]}
            onChange={(next) => setFilter(() => setCategory(next as Category | 'all'))}
          />
          <FilterSelect
            label="Generation status"
            value={status}
            options={STATUS_OPTIONS}
            onChange={(next) => setFilter(() => setStatus(next as PostStatus | 'all'))}
          />
          <FilterSelect
            label="Delivery status"
            value={delivery}
            options={DELIVERY_OPTIONS}
            onChange={(next) => setFilter(() => setDelivery(next as DeliveryStatus | 'all'))}
          />
          <FilterSelect
            label="Quality score"
            value={minQuality}
            options={QUALITY_OPTIONS}
            onChange={(next) => setFilter(() => setMinQuality(next))}
          />
          {filtersActive ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X data-icon="inline-start" />
              Clear filters
            </Button>
          ) : null}
          <span className="ml-auto font-mono text-[11px] text-muted-foreground">
            <span className="tabular text-foreground">{result.total}</span> of {posts.length} posts ·{' '}
            {(totalDesignKb / 1024).toFixed(1)} MB of graphics
          </span>
        </div>
      </div>

      {/* Bulk bar */}
      {selected.length > 0 ? (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-accent px-3.5 py-2.5 shadow-card">
          <span className="text-[13px] font-medium">
            {selected.length} selected
          </span>
          <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
            Each post downloads its PNG preview and original SVG.
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setSelected([])}>
              Clear
            </Button>
            <Button size="sm" onClick={downloadSelected}>
              <Download data-icon="inline-start" />
              Download {selected.length * 2} assets
            </Button>
          </div>
        </div>
      ) : null}

      {/* Empty state */}
      {result.total === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/80 bg-card/70 px-6 py-14 text-center">
          <div className="mx-auto grid size-10 place-items-center rounded-full border bg-muted">
            <Library className="size-4 text-muted-foreground" />
          </div>
          <p className="mt-3 text-sm font-medium">{posts.length === 0 ? 'No saved posts yet' : 'No posts match these filters'}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            {posts.length === 0
              ? 'Generated posts will appear here after they are saved to your workspace.'
              : 'Try a broader search term, a different category, or reset the status and quality filters.'}
          </p>
          {posts.length > 0 ? (
            <Button className="mt-4" variant="outline" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : view === 'list' ? (
        <div className="overflow-hidden panel">
          <div className="hidden grid-cols-[28px_108px_minmax(0,1fr)_150px_120px] items-center gap-4 border-b bg-muted/40 px-4 py-2.5 md:grid">
            <input
              type="checkbox"
              aria-label="Select all posts on this page"
              checked={allOnPageSelected}
              onChange={toggleAllOnPage}
              className="size-3.5 accent-[var(--primary)]"
            />
            <span className="label-mono text-[10px]">Graphic</span>
            <span className="label-mono text-[10px]">Post</span>
            <span className="label-mono text-[10px]">Status</span>
            <span className="label-mono text-right text-[10px]">Quality / date</span>
          </div>
          <ul className="divide-y">
            {result.items.map((post) => {
              const design = designs[post.id]
              return (
                <li
                  key={post.id}
                  className="grid grid-cols-[28px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-4 py-3.5 transition-colors hover:bg-muted/30 md:grid-cols-[28px_108px_minmax(0,1fr)_150px_120px] md:items-center md:gap-4"
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${post.title}`}
                    checked={selected.includes(post.id)}
                    onChange={() => toggleSelected(post.id)}
                    className="mt-1 size-3.5 accent-[var(--primary)] md:mt-0"
                  />
                  <Link
                    href={`/content/${post.id}`}
                    className="hidden aspect-[4/3] w-[108px] overflow-hidden rounded-md border bg-card md:block"
                    aria-label={`Open ${post.title}`}
                  >
                    {design ? <DesignArt svg={svgs[design.slug]} className="h-full w-full" /> : null}
                  </Link>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 md:hidden">
                      {design ? (
                        <div className="aspect-[4/3] w-16 shrink-0 overflow-hidden rounded border bg-card">
                          <DesignArt svg={svgs[design.slug]} className="h-full w-full" />
                        </div>
                      ) : null}
                      <div className="min-w-0">
                        <Link href={`/content/${post.id}`} className="block text-[13.5px] font-medium hover:underline">
                          {post.title}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                          {post.category} · {formatShortDate(post.date)} · Q {post.qualityScore?.toFixed(1)}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={`/content/${post.id}`}
                      className="hidden text-[13.5px] font-medium underline-offset-4 hover:underline md:block"
                    >
                      {post.title}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {post.excerpt}
                    </p>
                    <p className="mt-1.5 hidden flex-wrap items-center gap-x-2 font-mono text-[10.5px] text-muted-foreground md:flex">
                      <span>{post.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{sourceCounts[post.id] ?? 0} sources</span>
                      <span aria-hidden="true">·</span>
                      <span>{post.assetStatus === 'rendered' ? 'PNG + SVG' : 'SVG only'}</span>
                    </p>
                  </div>
                  <div className="col-start-2 flex flex-wrap items-center gap-1.5 md:col-start-auto md:flex-col md:items-start">
                    <StatusBadge status={post.status} />
                    <StatusBadge status={post.deliveryStatus} />
                  </div>
                  <div className="col-start-2 flex items-center justify-between gap-3 md:col-start-auto md:flex-col md:items-end md:gap-0.5">
                    <span className="tabular font-mono text-[13px] font-medium">
                      {post.qualityScore?.toFixed(1)}
                    </span>
                    <span className="font-mono text-[10.5px] text-muted-foreground">
                      {formatShortDate(post.date)} · {post.charCount} ch
                    </span>
                    <Link
                      href={`/content/${post.id}`}
                      aria-label={`Open ${post.title}`}
                      className="text-muted-foreground hover:text-foreground md:hidden"
                    >
                      <ArrowUpRight className="size-4" />
                    </Link>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {result.items.map((post) => {
            const design = designs[post.id]
            return (
              <li
                key={post.id}
                className={cn(
                  'group flex flex-col overflow-hidden panel',
                  selected.includes(post.id) && 'border-primary/40 ring-2 ring-primary/10',
                )}
              >
                <div className="relative">
                  <Link href={`/content/${post.id}`} aria-label={`Open ${post.title}`}>
                    <div className="aspect-[16/10] overflow-hidden border-b bg-muted">
                      {design ? <DesignArt svg={svgs[design.slug]} className="h-full w-full" /> : null}
                    </div>
                  </Link>
                  <label className="absolute top-2 left-2 flex cursor-pointer items-center gap-1.5 rounded-md border bg-card/95 px-2 py-1 text-[10.5px] font-medium shadow-sm">
                    <input
                      type="checkbox"
                      aria-label={`Select ${post.title}`}
                      checked={selected.includes(post.id)}
                      onChange={() => toggleSelected(post.id)}
                      className="size-3.5 accent-[var(--primary)]"
                    />
                    Select
                  </label>
                </div>
                <div className="flex flex-1 flex-col gap-1.5 p-4">
                  <div className="flex items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
                    <span>{formatShortDate(post.date)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{post.category}</span>
                    <span className="ml-auto tabular font-medium text-foreground">
                      Q {post.qualityScore?.toFixed(1)}
                    </span>
                  </div>
                  <Link
                    href={`/content/${post.id}`}
                    className="text-[14px] leading-snug font-medium underline-offset-4 hover:underline"
                  >
                    {post.title}
                  </Link>
                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {post.excerpt}
                  </p>
                  <div className="mt-auto flex items-center gap-1.5 pt-3">
                    <StatusBadge status={post.status} />
                    <StatusBadge status={post.deliveryStatus} />
                    <span className="ml-auto font-mono text-[10.5px] text-muted-foreground">
                      {sourceCounts[post.id] ?? 0} src
                    </span>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* Pagination */}
      {result.total > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="font-mono text-[11px] text-muted-foreground">
            Showing{' '}
            <span className="tabular text-foreground">
              {(result.page - 1) * PAGE_SIZE + 1}–
              {Math.min(result.page * PAGE_SIZE, result.total)}
            </span>{' '}
            of <span className="tabular text-foreground">{result.total}</span>
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={result.page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              <ChevronLeft data-icon="inline-start" />
              Previous
            </Button>
            {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
              <Button
                key={pageNumber}
                variant={pageNumber === result.page ? 'default' : 'outline'}
                size="icon-sm"
                aria-label={`Page ${pageNumber}`}
                aria-current={pageNumber === result.page ? 'page' : undefined}
                onClick={() => setPage(pageNumber)}
              >
                <span className="font-mono text-[11px]">{pageNumber}</span>
              </Button>
            ))}
            <Button
              variant="outline"
              size="sm"
              disabled={result.page >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Next
              <ChevronRight data-icon="inline-end" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
