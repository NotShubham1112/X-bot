'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CornerDownLeft, Search } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export interface SearchItem {
  group: string
  label: string
  sublabel: string
  href: string
}

export function CommandMenu({
  open,
  onOpenChange,
  items,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: SearchItem[]
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    if (!open) {
      setQuery('')
      setActiveIndex(0)
    }
  }, [open])

  const grouped = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = needle
      ? items.filter((item) =>
          `${item.label} ${item.sublabel} ${item.group}`.toLowerCase().includes(needle),
        )
      : items.filter((item) => item.group === 'Pages')
    const groups = new Map<string, SearchItem[]>()
    for (const item of filtered.slice(0, 40)) {
      const list = groups.get(item.group) ?? []
      if (list.length < 5) list.push(item)
      groups.set(item.group, list)
    }
    return Array.from(groups.entries())
  }, [items, query])

  const flat = useMemo(() => grouped.flatMap(([, groupItems]) => groupItems), [grouped])

  const go = (href: string) => {
    onOpenChange(false)
    router.push(href)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Search Content Studio</DialogTitle>
        <div className="flex items-center gap-3 border-b border-border/60 px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActiveIndex((index) => Math.min(flat.length - 1, index + 1))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActiveIndex((index) => Math.max(0, index - 1))
              } else if (event.key === 'Enter') {
                event.preventDefault()
                const item = flat[activeIndex]
                if (item) go(item.href)
              }
            }}
            placeholder="Search pages, posts, designs and research sources…"
            aria-label="Search pages, posts, designs and research sources"
            className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/80"
          />
          <kbd className="rounded-md bg-secondary px-1.5 py-1 font-sans text-[11px] font-medium text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2">
          {flat.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <p className="text-sm font-medium">No matches for “{query}”</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Try a post title, a category, a design type or a domain.
              </p>
            </div>
          ) : (
            grouped.map(([group, groupItems]) => (
              <div key={group} className="pb-1.5 last:pb-0">
                <p className="label-mono px-2.5 py-1.5 text-[10px]">{group}</p>
                <ul>
                  {groupItems.map((item) => {
                    const index = flat.indexOf(item)
                    const active = index === activeIndex
                    return (
                      <li key={`${item.group}-${item.href}-${item.label}`}>
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIndex(index)}
                          onClick={() => go(item.href)}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left outline-none transition-colors',
                            active ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/60',
                          )}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium">
                              {item.label}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {item.sublabel}
                            </span>
                          </span>
                          {active ? (
                            <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />
                          ) : null}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border/60 bg-muted/40 px-4 py-2.5 text-[11px] text-muted-foreground">
          <span>↑↓ to navigate · ⏎ to open</span>
          <span className="hidden sm:inline">Sample index · backend search not connected</span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
