import Link from 'next/link'
import {
  ArrowRight,
  Bot,
  ChevronRight,
  FileSearch,
  FileText,
  Frame,
  MessageCircle,
  Workflow,
} from 'lucide-react'
import { DesignArt } from '@/components/shared/design-frame'
import { MetricStrip } from '@/components/shared/metric-strip'
import { SectionHeader } from '@/components/shared/page-header'
import { StageRail } from '@/components/shared/stage-pipeline'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import { activityEvents } from '@/lib/data/activity'
import { getOverviewMetrics } from '@/lib/data/index'
import { DEMO_TODAY, getDesignById } from '@/lib/data/designs'
import { getTodaysPosts } from '@/lib/data/posts'
import { getTodaysRun } from '@/lib/data/runs'
import { formatDateTime, formatLongDate, formatNumber, formatTime } from '@/lib/format'
import { loadDesignSvgs } from '@/lib/svg'
import type { ActivityEvent } from '@/lib/types'
import { cn } from '@/lib/utils'

const activityIcon: Record<ActivityEvent['kind'], React.ComponentType<{ className?: string }>> = {
  agent: Bot,
  workflow: Workflow,
  asset: Frame,
  slack: MessageCircle,
  research: FileSearch,
  content: FileText,
}

export default async function DashboardPage() {
  const metrics = getOverviewMetrics()
  const run = getTodaysRun()
  const todaysPosts = getTodaysPosts()
  const designs = todaysPosts
    .map((post) => getDesignById(post.designId))
    .filter((design): design is NonNullable<typeof design> => Boolean(design))
  const svgs = await loadDesignSvgs(designs.map((design) => design.slug))

  const activeStage = run.stages.find((stage) => stage.status === 'running')

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <p className="label-mono">{formatLongDate(DEMO_TODAY)} · {formatTime('2026-12-25T10:42:00Z')} UTC</p>
          <h1 className="text-3xl font-semibold tracking-tight">Good morning</h1>
          <p className="text-sm text-muted-foreground">Your content production workspace.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--card-border)] bg-card px-3.5 text-[13px] shadow-control">
            <span className="relative flex size-2" aria-hidden="true">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/50" />
              <span className="relative inline-flex size-2 rounded-full bg-primary" />
            </span>
            <span className="text-muted-foreground">Daily workflow</span>
            <span className="font-medium">
              {activeStage ? `${activeStage.name} · ${activeStage.progress}%` : 'Idle'}
            </span>
          </span>
          <Button render={<Link href="/studio" />}>
            Open Daily Studio
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </header>

      <section aria-label="Today at a glance">
        <MetricStrip
          columns={6}
          metrics={[
            {
              label: 'Posts generated',
              value: metrics.postsGenerated,
              sub: '/ 5',
              hint: 'Five briefs approved at 10:03 UTC',
            },
            {
              label: 'SVG graphics',
              value: metrics.svgsCreated,
              sub: 'original',
              hint: 'Five layout types, one per post',
            },
            {
              label: 'PNG assets rendered',
              value: metrics.pngsRendered,
              sub: '×1800 px',
              hint: 'All previews ready for delivery',
            },
            {
              label: 'Research sources',
              value: metrics.researchSources,
              sub: 'collected',
              hint: 'Collected at 10:03 UTC · 12 verified',
            },
            {
              label: 'Slack delivery',
              value: <span className="text-lg font-semibold">Pending</span>,
              hint: 'Held until quality review resolves',
            },
            {
              label: 'AI usage today',
              value: `$${metrics.usageTodayUsd.toFixed(2)}`,
              sub: `of $${metrics.usageBudgetUsd.toFixed(2)}`,
              hint: '60% of the daily budget',
            },
          ]}
        />
      </section>

      <section aria-labelledby="production-heading" className="space-y-3">
        <SectionHeader
          title="Daily production progress"
          description="Seven stages, from source collection to Slack delivery. One task can fail without restarting the run."
          action={
            <Button variant="outline" size="sm" render={<Link href="/studio" />}>
              Inspect pipeline
              <ChevronRight data-icon="inline-end" />
            </Button>
          }
        />
        <div className="panel p-5 md:p-6">
          <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 id="production-heading" className="text-sm font-semibold">
              run-20261225
            </h2>
            <StatusBadge status="running" />
            <span className="font-mono text-[11px] text-muted-foreground">
              Started 10:00 UTC · 5 of 7 stages complete · $2.41 spent
            </span>
            <Link
              href="/runs"
              className="ml-auto font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              All runs
            </Link>
          </div>
          <StageRail stages={run.stages} />
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section aria-labelledby="todays-content-heading" className="space-y-3">
          <SectionHeader
            title="Today’s content"
            description="Five original posts, each with its own researched angle and original graphic."
            action={
              <Button variant="ghost" size="sm" render={<Link href="/content" />}>
                Content Library
                <ChevronRight data-icon="inline-end" />
              </Button>
            }
          />
          <h2 id="todays-content-heading" className="sr-only">
            Today’s content
          </h2>
          <ul className="divide-y overflow-hidden panel">
            {todaysPosts.map((post) => {
              const design = getDesignById(post.designId)
              const svg = design ? svgs[design.slug] : ''
              return (
                <li key={post.id}>
                  <Link
                    href={`/content/${post.id}`}
                    className="group flex items-center gap-4 px-4 py-3.5 transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/60"
                  >
                    <span className="tabular w-5 shrink-0 font-mono text-[11px] text-muted-foreground">
                      {String(post.number).padStart(2, '0')}
                    </span>
                    {design ? (
                      <div className="aspect-[4/3] w-20 shrink-0 overflow-hidden rounded-md border bg-muted">
                        <DesignArt svg={svg} className="h-full w-full" />
                      </div>
                    ) : (
                      <div className="aspect-[4/3] w-20 shrink-0 rounded-md border bg-muted" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium group-hover:underline group-hover:underline-offset-4">
                        {post.title}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-muted-foreground">
                        <span>{post.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular">{formatNumber(post.wordCount)} words</span>
                        <span aria-hidden="true">·</span>
                        <span>PNG {post.assetStatus === 'rendered' ? 'ready' : 'pending'}</span>
                      </p>
                    </div>
                    <div className="hidden shrink-0 items-center gap-4 sm:flex">
                      <div className="text-right">
                        <p className="label-mono text-[9.5px]">Quality</p>
                        <p className="tabular font-mono text-[13px] font-medium">
                          {post.qualityScore?.toFixed(1) ?? '—'}
                        </p>
                      </div>
                      <StatusBadge status={post.status} />
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>

        <div className="space-y-8">
          <section aria-labelledby="upcoming-heading" className="space-y-3">
            <SectionHeader title="Upcoming automation" />
            <div className="panel p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="label-mono text-[10px]">Next scheduled run</p>
                  <p className="mt-1 text-[15px] font-semibold tracking-tight">Tomorrow, 10:00 UTC</p>
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                    Operating window 10:00–11:00 UTC · in 23h 18m
                  </p>
                </div>
                <StatusBadge status="planned" label="Scheduled" />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border">
                {[
                  { label: 'Posts', value: '5' },
                  { label: 'Designs', value: '5' },
                  { label: 'Daily cap', value: '$4.00' },
                ].map((item) => (
                  <div key={item.label} className="bg-card px-3 py-2.5">
                    <dt className="label-mono text-[9.5px]">{item.label}</dt>
                    <dd className="tabular mt-0.5 font-mono text-sm font-medium">{item.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                Scheduled triggers run through Vercel Workflows. The runtime and Kilo AI Gateway are
                not connected yet, so the next run will not fire until they are.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                render={<Link href="/integrations" />}
              >
                Review integrations
              </Button>
            </div>
          </section>

          <section id="activity" aria-labelledby="activity-heading" className="space-y-3 scroll-mt-20">
            <SectionHeader title="Recent activity" />
            <h2 id="activity-heading" className="sr-only">
              Recent activity
            </h2>
            <ol className="panel">
              {activityEvents.slice(0, 7).map((event, index) => {
                const Icon = activityIcon[event.kind]
                return (
                  <li
                    key={event.id}
                    className={cn(
                      'flex gap-3 px-4 py-3',
                      index > 0 && 'border-t',
                    )}
                  >
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border bg-muted/60">
                      <Icon className="size-3.5 text-muted-foreground" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] leading-snug font-medium">{event.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {event.detail}
                      </p>
                      <p className="mt-1 font-mono text-[10.5px] text-muted-foreground/80">
                        {event.actor} · {formatDateTime(event.time)}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>
        </div>
      </div>

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Sample workspace data · Kilo AI Gateway, Supabase, Slack and Vercel Workflows are not
        connected yet.
      </p>
    </div>
  )
}
