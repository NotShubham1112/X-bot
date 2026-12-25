'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, FileSearch, Globe, Link2, Search, X } from 'lucide-react'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatShortDate } from '@/lib/format'
import { RESEARCH_CATEGORIES, type ResearchCategory, type ResearchSource } from '@/lib/types'
import { cn } from '@/lib/utils'

interface ResearchLibraryProps {
  sources: ResearchSource[]
  posts: Record<string, { id: string; title: string; category: string }>
  initialSourceId?: string
}

export function ResearchLibrary({ sources, posts, initialSourceId }: ResearchLibraryProps) {
  const initial = sources.find((source) => source.id === initialSourceId) ?? sources[0]
  const [selectedId, setSelectedId] = useState(initial?.id ?? '')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<ResearchCategory | 'all'>('all')

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return sources.filter((source) => {
      if (category !== 'all' && source.category !== category) return false
      if (!needle) return true
      return `${source.topic} ${source.summary} ${source.domain} ${source.category}`
        .toLowerCase()
        .includes(needle)
    })
  }, [sources, search, category])

  const selected = sources.find((source) => source.id === selectedId) ?? visible[0]

  const clearFilters = () => {
    setSearch('')
    setCategory('all')
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search topics, summaries and domains…"
              aria-label="Search research sources"
              className="h-9 pl-9 text-[13.5px]"
            />
            {search ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
          <span className="font-mono text-[11px] text-muted-foreground">
            <span className="tabular text-foreground">{visible.length}</span> of {sources.length} sources
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by research category">
          {(['all', ...RESEARCH_CATEGORIES] as const).map((item) => {
            const active = category === item
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(item)}
                className={cn(
                  'inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25',
                  active
                    ? 'bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(0,122,255,0.3)]'
                    : 'bg-secondary/70 text-secondary-foreground hover:bg-secondary',
                )}
              >
                {item === 'all' ? 'All categories' : item}
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div>
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/80 bg-card/70 px-6 py-14 text-center">
              <div className="mx-auto grid size-10 place-items-center rounded-full border bg-muted">
                <FileSearch className="size-4 text-muted-foreground" />
              </div>
              <p className="mt-3 text-sm font-medium">{sources.length === 0 ? 'No research sources saved yet' : 'No sources match this search'}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {sources.length === 0\n                  ? 'Research sources will appear here after a collection workflow saves them to your workspace.'\n                  : 'Try a broader query or a different research category.'}
              </p>
              {sources.length > 0 ? (
                <Button className="mt-4" variant="outline" size="sm" onClick={clearFilters}>
                  Reset filters
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="divide-y overflow-hidden panel">
              {visible.map((source) => {
                const active = source.id === selected?.id
                return (
                  <li key={source.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(source.id)}
                      aria-pressed={active}
                      className={cn(
                        'w-full px-4 py-3.5 text-left transition-colors outline-none focus-visible:bg-muted/60',
                        active ? 'bg-accent/50' : 'hover:bg-muted/40',
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="label-mono text-[10px]">{source.category}</span>
                        <StatusBadge status={source.verification} />
                        <span className="ml-auto font-mono text-[10.5px] text-muted-foreground">
                          discovered {source.discoveredDate === 'Not recorded' ? 'Not recorded' : formatShortDate(source.discoveredDate)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13.5px] leading-snug font-medium">{source.topic}</p>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {source.summary}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Globe className="size-3" aria-hidden="true" />
                          {source.domain}
                        </span>
                        <span>published {source.publicationDate}</span>
                        <span className="tabular">
                          relevance {source.relevance == null ? 'not scored' : `${source.relevance.toFixed(1)}/10`}
                        </span>
                        <span className="tabular">
                          {source.relatedPostIds.length} linked post
                          {source.relatedPostIds.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* Source inspection view */}
        <aside className="xl:sticky xl:top-20 xl:self-start" aria-labelledby="source-inspection-heading">
          {selected ? (
            <div className="overflow-hidden panel">
              <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                <h2 id="source-inspection-heading" className="text-[13.5px] font-semibold">
                  Source inspection
                </h2>
                <span className="font-mono text-[10.5px] text-muted-foreground">{selected.id}</span>
              </div>
              <div className="space-y-4 p-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={selected.verification} />
                    <span className="inline-flex h-5 items-center rounded-full border-border/70 bg-muted/50 px-2 font-mono text-[10.5px] text-muted-foreground">
                      {selected.category}
                    </span>
                  </div>
                  <h3 className="text-[15px] leading-snug font-semibold text-balance">
                    {selected.topic}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">{selected.summary}</p>
                </div>

                <div>
                  <p className="label-mono text-[10px]">Key points</p>
                  {selected.keyPoints.length ? (
                    <ul className="mt-2 space-y-1.5">
                      {selected.keyPoints.map((point) => (
                        <li key={point} className="flex items-start gap-2 text-xs leading-relaxed">
                          <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">No key points have been recorded.</p>
                  )}
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-y py-3 font-mono text-[11px]">
                  <div className="col-span-2">
                    <dt className="text-muted-foreground">Source URL</dt>
                    <dd className="mt-0.5 break-all">
                      <a
                        href={selected.url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex items-start gap-1 text-foreground/85 underline-offset-2 hover:underline"
                      >
                        <Link2 className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                        {selected.url.replace(/^https?:\/\//, '')}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Domain</dt>
                    <dd className="mt-0.5 text-foreground/85">{selected.domain}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Relevance</dt>
                    <dd className="mt-0.5 text-foreground/85">{selected.relevance == null ? 'Not scored' : `${selected.relevance.toFixed(1)} / 10`}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Published</dt>
                    <dd className="mt-0.5 text-foreground/85">{selected.publicationDate}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Discovered</dt>
                    <dd className="mt-0.5 text-foreground/85">{selected.discoveredDate}</dd>
                  </div>
                </dl>

                <div>
                  <p className="label-mono text-[10px]">Related content</p>
                  <ul className="mt-2 space-y-1.5">
                    {selected.relatedPostIds.map((postId) => {
                      const post = posts[postId]
                      if (!post) return null
                      return (
                        <li key={postId}>
                          <Link
                            href={`/content/${post.id}`}
                            className="flex items-start gap-2 rounded-md border px-2.5 py-2 text-xs leading-snug transition-colors hover:bg-muted/50"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium">{post.title}</span>
                              <span className="mt-0.5 block font-mono text-[10.5px] text-muted-foreground">
                                {post.category}
                              </span>
                            </span>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </div>

                <a
                  href={selected.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Open source in a new tab
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  )
}
