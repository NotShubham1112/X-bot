'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { DesignArt } from '@/components/shared/design-frame'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatLongDate, formatShortDate } from '@/lib/format'
import type { DeliveryStatus, Design, Post, RunStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

interface CalendarProps {
  posts: Post[]
  designs: Record<string, Design>
  svgs: Record<string, string>
  runsByDate: Record<string, { id: string; status: RunStatus; slack: DeliveryStatus }>
  today: string
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

function toISO(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function fromISO(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000)
}

function mondayOf(date: Date): Date {
  const offset = (date.getUTCDay() + 6) % 7
  return addDays(date, -offset)
}

function buildMonth(year: number, monthIndex: number): Date[] {
  const first = new Date(Date.UTC(year, monthIndex, 1))
  const start = mondayOf(first)
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  const totalCells = Math.ceil(((first.getUTCDay() + 6) % 7 + daysInMonth) / 7) * 7
  return Array.from({ length: totalCells }, (_, index) => addDays(start, index))
}

const STATUS_ACCENT: Record<string, string> = {
  delivered: 'border-l-primary',
  generated: 'border-l-primary',
  in_review: 'border-l-primary/50',
  needs_attention: 'border-l-warning',
  planned: 'border-l-border',
}

export function ContentCalendar({ posts, designs, svgs, runsByDate, today }: CalendarProps) {
  const todayDate = fromISO(today)
  const [view, setView] = useState<'month' | 'week'>('month')
  const [cursor, setCursor] = useState(todayDate)
  const [weekStart, setWeekStart] = useState(mondayOf(todayDate))
  const [openDate, setOpenDate] = useState<string | null>(null)

  const byDate = useMemo(() => {
    const map = new Map<string, Post[]>()
    for (const post of posts) {
      const list = map.get(post.date) ?? []
      list.push(post)
      map.set(post.date, list)
    }
    for (const list of map.values()) list.sort((a, b) => a.number - b.number)
    return map
  }, [posts])

  const monthCells = useMemo(
    () => buildMonth(cursor.getUTCFullYear(), cursor.getUTCMonth()),
    [cursor],
  )

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart],
  )

  const openPosts = openDate ? (byDate.get(openDate) ?? []) : []
  const openRun = openDate ? runsByDate[openDate] : undefined

  const shiftMonth = (delta: number) => {
    setCursor((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + delta, 1)))
  }

  const shiftWeek = (delta: number) => {
    setWeekStart((current) => addDays(current, delta * 7))
  }

  const goToday = () => {
    setCursor(todayDate)
    setWeekStart(mondayOf(todayDate))
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="panel flex flex-wrap items-center gap-2 p-3">
        <div
          role="group"
          aria-label="Calendar range"
          className="inline-flex h-9 items-center rounded-[10px] bg-secondary/80 p-[2px]"
        >
          {(['month', 'week'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={cn(
                'h-8 rounded-[8px] px-3.5 text-[13px] font-medium capitalize transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25',
                view === option
                  ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {option}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={view === 'month' ? 'Previous month' : 'Previous week'}
            onClick={() => (view === 'month' ? shiftMonth(-1) : shiftWeek(-1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={view === 'month' ? 'Next month' : 'Next week'}
            onClick={() => (view === 'month' ? shiftMonth(1) : shiftWeek(1))}
          >
            <ChevronRight />
          </Button>
        </div>

        <h2 className="ml-1 text-[15px] font-semibold tracking-tight">
          {view === 'month'
            ? `${MONTHS[cursor.getUTCMonth()]} ${cursor.getUTCFullYear()}`
            : `Week of ${formatShortDate(toISO(weekStart))} – ${formatShortDate(toISO(addDays(weekStart, 6)))}`}
        </h2>

        <Button variant="ghost" size="sm" className="ml-auto" onClick={goToday}>
          <CalendarDays data-icon="inline-start" />
          Today
        </Button>

        <ul className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-t pt-2.5 font-mono text-[10.5px] text-muted-foreground">
          <li className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 rounded bg-primary" aria-hidden="true" /> Generated
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 rounded bg-primary/50" aria-hidden="true" /> In review
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 rounded bg-warning" aria-hidden="true" /> Needs attention
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 rounded border border-dashed border-muted-foreground/60" aria-hidden="true" /> Planned
          </li>
          <li className="ml-auto">Dates show only records saved to Supabase</li>
        </ul>
      </div>

      {view === 'month' ? (
        <div className="overflow-hidden panel">
          <div className="grid grid-cols-7 border-b bg-muted/40">
            {WEEKDAYS.map((day) => (
              <div key={day} className="label-mono px-2 py-2 text-center text-[10px]">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthCells.map((date, index) => {
              const iso = toISO(date)
              const inMonth = date.getUTCMonth() === cursor.getUTCMonth()
              const items = byDate.get(iso) ?? []
              const isToday = iso === today
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setOpenDate(iso)}
                  aria-label={`${formatLongDate(iso)} — ${items.length} ${items.length === 1 ? 'item' : 'items'}`}
                  className={cn(
                    'flex min-h-[122px] flex-col gap-1 border-r border-b p-1.5 text-left align-top transition-colors outline-none last:border-r-0 hover:bg-muted/40 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset',
                    index % 7 === 6 && 'border-r-0',
                    !inMonth && 'bg-muted/25',
                  )}
                >
                  <span className="flex items-center justify-between px-0.5">
                    <span
                      className={cn(
                        'tabular text-xs font-medium',
                        !inMonth && 'text-muted-foreground/60',
                        isToday &&
                          'inline-flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground',
                      )}
                    >
                      {date.getUTCDate()}
                    </span>
                    {items.length > 0 ? (
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {items.length}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    {items.slice(0, 5).map((post) => (
                      <span
                        key={post.id}
                        className={cn(
                          'flex items-center gap-1 border-l-2 pl-1.5',
                          STATUS_ACCENT[post.status] ?? 'border-l-border',
                          post.status === 'planned' && 'opacity-70',
                        )}
                      >
                        <span className="tabular font-mono text-[9.5px] text-muted-foreground">
                          {String(post.number).padStart(2, '0')}
                        </span>
                        <span className="truncate text-[10.5px] leading-4">{post.title}</span>
                      </span>
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="grid min-w-[860px] grid-cols-7 overflow-hidden panel">
            {weekDays.map((date) => {
              const iso = toISO(date)
              const items = byDate.get(iso) ?? []
              const isToday = iso === today
              return (
                <div
                  key={iso}
                  className={cn(
                    'min-h-[420px] border-r last:border-r-0',
                    !isToday && 'bg-card',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setOpenDate(iso)}
                    aria-label={`${formatLongDate(iso)} — ${items.length} ${items.length === 1 ? 'item' : 'items'}`}
                    className={cn(
                      'flex w-full items-baseline justify-between border-b px-3 py-2.5 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset',
                      isToday && 'bg-accent',
                    )}
                  >
                    <span className="flex items-baseline gap-2">
                      <span className="label-mono text-[10px]">
                        {WEEKDAYS[(date.getUTCDay() + 6) % 7]}
                      </span>
                      <span className="tabular text-sm font-semibold">
                        {date.getUTCDate()}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {items.length ? `${items.length} items` : 'empty'}
                    </span>
                  </button>
                  <ul className="space-y-1.5 p-2">
                    {items.map((post) => (
                      <li key={post.id}>
                        {post.status === 'planned' ? (
                          <div className="border-l-2 border-dashed border-muted-foreground/40 py-1 pl-2">
                            <p className="text-[11.5px] leading-snug text-muted-foreground">
                              {post.title}
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] text-muted-foreground/70">
                              {post.category} · planned
                            </p>
                          </div>
                        ) : (
                          <Link
                            href={`/content/${post.id}`}
                            className={cn(
                              'block border-l-2 py-1 pl-2 transition-colors hover:bg-muted/50',
                              STATUS_ACCENT[post.status] ?? 'border-l-border',
                            )}
                          >
                            <p className="text-[11.5px] leading-snug font-medium">{post.title}</p>
                            <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                              {post.category} · Q {post.qualityScore?.toFixed(1)}
                            </p>
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Day package dialog */}
      <Dialog open={openDate != null} onOpenChange={(open) => !open && setOpenDate(null)}>
        <DialogContent
          showCloseButton={false}
          className="flex max-h-[88svh] w-[96vw] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        >
          <div className="border-b px-5 py-4">
            <DialogHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <DialogTitle>{openDate ? formatLongDate(openDate) : ''}</DialogTitle>
                {openRun ? (
                  <StatusBadge status={openRun.status} />
                ) : openPosts.length > 0 ? (
                  <StatusBadge status="generated" label="Saved posts" />
                ) : (
                  <StatusBadge status="pending" label="No run record" />
                )}
              </div>
              <DialogDescription>
                {openPosts.length > 0
                  ? `${openPosts.filter((post) => post.status === 'planned').length > 0 ? `${openPosts.filter((post) => post.status !== 'planned').length} generated, ${openPosts.filter((post) => post.status === 'planned').length} planned` : 'Daily content package'}`
                  : 'No content records are saved for this date.'}
                {openRun?.slack === 'delivered' ? ' · Delivered to Slack.' : ''}
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4">
            {openPosts.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No content records are saved for this date.
              </p>
            ) : (
              openPosts.map((post) => {
                const design = designs[post.id]
                const isPlanned = post.status === 'planned'
                return (
                  <div
                    key={post.id}
                    className={cn(
                      'flex items-start gap-3 rounded-lg border p-3',
                      isPlanned && 'border-dashed bg-muted/20',
                    )}
                  >
                    {design ? (
                      <div className="aspect-[4/3] w-20 shrink-0 overflow-hidden rounded-md border">
                        <DesignArt svg={svgs[design.slug]} className="h-full w-full" />
                      </div>
                    ) : (
                      <div className="grid aspect-[4/3] w-20 shrink-0 place-items-center rounded-md border border-dashed bg-muted/40 font-mono text-[10px] text-muted-foreground">
                        {String(post.number).padStart(2, '0')}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="tabular font-mono text-[10px] text-muted-foreground">
                          {String(post.number).padStart(2, '0')}
                        </span>
                        <StatusBadge status={post.status} />
                        {post.qualityScore != null ? (
                          <span className="font-mono text-[10.5px] text-muted-foreground">
                            Q {post.qualityScore.toFixed(1)}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[13px] leading-snug font-medium">{post.title}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                        {post.category}
                        {!isPlanned ? ` · ${post.wordCount} words · ${post.deliveryStatus}` : ' · no copy or assets yet'}
                      </p>
                      {!isPlanned ? (
                        <Link
                          href={`/content/${post.id}`}
                          className="mt-1.5 inline-flex items-center gap-1 font-mono text-[10.5px] text-primary underline-offset-4 hover:underline"
                        >
                          Open post
                          <ArrowUpRight className="size-3" />
                        </Link>
                      ) : null}
                    </div>
                  </div>
                )
              })
            )}
          </div>
          <DialogFooter className="flex-wrap items-center gap-2">
            {openRun ? (
              <span className="mr-auto font-mono text-[11px] text-muted-foreground">
                {openRun.id}
                {openRun.slack === 'delivered' ? ' · delivered' : ''}
              </span>
            ) : null}
            {openRun?.status === 'running' || openRun?.status === 'completed' ? (
              <Button
                size="sm"
                variant="outline"
                render={<Link href={openDate === today ? '/studio' : `/studio?date=${openDate}`} />}
              >
                Open in Daily Studio
              </Button>
            ) : null}
            <DialogClose render={<Button size="sm" variant="outline" />}>Close</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

