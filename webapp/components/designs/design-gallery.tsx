'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Image as ImageIcon, Shapes } from 'lucide-react'
import { formatShortDate } from '@/lib/format'
import { DESIGN_TYPES, type Design, type DesignType } from '@/lib/types'
import { cn } from '@/lib/utils'

interface DesignGalleryProps {
  designs: Design[]
  posts: Record<string, { id: string; title: string }>
}

export function DesignGallery({ designs, posts }: DesignGalleryProps) {
  const [filter, setFilter] = useState<DesignType | 'unknown' | 'all'>('all')

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    map.set('all', designs.length)
    for (const design of designs) map.set(design.type, (map.get(design.type) ?? 0) + 1)
    return map
  }, [designs])

  const visible = filter === 'all' ? designs : designs.filter((design) => design.type === filter)
  const filters: { value: DesignType | 'unknown' | 'all'; label: string }[] = [
    { value: 'all', label: 'All designs' },
    ...DESIGN_TYPES.map((type) => ({ value: type.value, label: type.plural })),
    { value: 'unknown', label: 'Unclassified' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter designs by type">
        {filters.map((item) => {
          const active = filter === item.value
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.value)}
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25',
                active
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-secondary/70 text-secondary-foreground hover:bg-secondary',
              )}
            >
              {item.label}
              <span className={cn('tabular font-mono text-[10px]', active ? 'text-primary-foreground/75' : 'text-muted-foreground/75')}>
                {counts.get(item.value) ?? 0}
              </span>
            </button>
          )
        })}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/80 bg-card/70 px-6 py-14 text-center">
          <div className="mx-auto grid size-10 place-items-center rounded-full border bg-muted">
            <Shapes className="size-4 text-muted-foreground" />
          </div>
          <p className="mt-3 text-sm font-medium">
            {designs.length === 0 ? 'No saved design assets yet' : 'No designs in this category'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            {designs.length === 0
              ? 'SVG originals and PNG previews will appear after the renderer stores them in your workspace.'
              : 'Choose another design family to view its saved assets.'}
          </p>
        </div>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((design) => {
            const post = design.postId ? posts[design.postId] : undefined
            const previewUrl = design.pngPath || design.svgPath
            const hasDimensions = design.width > 0 && design.height > 0
            const hasAnyFile = Boolean(design.svgPath || design.pngPath)
            return (
              <li key={design.id}>
                <Link
                  href={`/designs/${design.id}`}
                  className="group flex h-full flex-col overflow-hidden panel transition-colors outline-none hover:border-input focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <div className="relative flex h-[252px] items-center justify-center border-b bg-muted/60 p-3.5">
                    {previewUrl ? (
                      // SVG/PNG is loaded as an image resource, never injected as HTML.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewUrl}
                        alt={design.title}
                        className="max-h-full max-w-full rounded-md object-contain shadow-[0_1px_2px_rgba(20,22,24,0.06),0_10px_28px_-14px_rgba(20,22,24,0.25)] ring-1 ring-foreground/10"
                        style={{ aspectRatio: hasDimensions ? `${design.width} / ${design.height}` : undefined }}
                        loading="lazy"
                      />
                    ) : (
                      <div className="grid size-12 place-items-center rounded-full border bg-card">
                        <ImageIcon className="size-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="absolute top-4 left-4 flex gap-1">
                      {design.svgPath ? (
                        <span className="rounded border border-foreground/10 bg-card/95 px-1.5 py-0.5 font-mono text-[9.5px] font-medium tracking-wide text-foreground/80">SVG</span>
                      ) : null}
                      {design.pngPath ? (
                        <span className="rounded border border-foreground/10 bg-card/95 px-1.5 py-0.5 font-mono text-[9.5px] font-medium tracking-wide text-foreground/80">PNG</span>
                      ) : null}
                    </div>
                    <span className="absolute top-4 right-4 rounded border border-foreground/10 bg-card/95 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-foreground/80">
                      {design.aspectRatio}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-[14px] leading-snug font-medium group-hover:underline group-hover:underline-offset-4">
                        {design.title}
                      </h3>
                      <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </div>

                    <p className="line-clamp-1 text-xs text-muted-foreground">
                      {post ? `Post: ${post.title}` : design.type === 'unknown' ? 'Design type not recorded' : design.type}
                    </p>

                    <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-1.5 border-t pt-3 font-mono text-[10.5px]">
                      <div>
                        <dt className="text-muted-foreground">Template</dt>
                        <dd className="truncate text-foreground/85">{design.template}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Created</dt>
                        <dd className="tabular text-foreground/85">{formatShortDate(design.createdAt.slice(0, 10))}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Dimensions</dt>
                        <dd className="tabular text-foreground/85">
                          {hasDimensions ? `${design.width} × ${design.height}` : 'Not recorded'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">File sizes</dt>
                        <dd className="tabular text-foreground/85">
                          {design.svgSizeKb > 0 ? `${design.svgSizeKb.toFixed(1)} KB SVG` : '—'}
                          {design.pngSizeKb > 0 ? ` · ${design.pngSizeKb.toFixed(0)} KB PNG` : ''}
                        </dd>
                      </div>
                    </dl>
                    {!hasAnyFile ? <p className="text-[11px] text-muted-foreground">File metadata exists, but no downloadable file is attached.</p> : null}
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <p className="flex items-center gap-1.5 border-t pt-4 font-mono text-[11px] text-muted-foreground">
        <ImageIcon className="size-3.5" aria-hidden="true" />
        {designs.length} saved design groups · private Storage assets
      </p>
    </div>
  )
}
