import Link from 'next/link'
import { ArrowRight, FileText, Search, Workflow } from 'lucide-react'
import { MetricStrip } from '@/components/shared/metric-strip'
import { SectionHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import { getDashboardSnapshot } from '@/lib/data/supabase-dashboard'

export const dynamic = 'force-dynamic'

function dateLabel(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone,
  }).format(new Date(`${value}T12:00:00Z`))
}

export default async function DashboardPage() {
  const data = await getDashboardSnapshot()
  const run = data.latestRun
  const delivery = data.latestDelivery

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="label-mono">{dateLabel(data.today, data.timeZone)} · {data.timeZone}</p>
          <h1 className="text-3xl font-semibold tracking-tight">Workspace</h1>
          <p className="text-sm text-muted-foreground">Live production data from your Content Studio database.</p>
        </div>
        <Button render={<Link href="/studio" />}>
          Open Daily Studio <ArrowRight data-icon="inline-end" />
        </Button>
      </header>

      <section aria-label="Today at a glance">
        <MetricStrip
          columns={6}
          metrics={[
            { label: 'Posts today', value: data.posts.length, sub: '/ 5', hint: 'Saved in Supabase for today' },
            { label: 'Research sources', value: data.researchCount, hint: `${data.verifiedResearchCount} verified sources` },
            { label: 'SVG assets', value: data.svgCount, hint: 'Stored design assets' },
            { label: 'PNG previews', value: data.pngCount, hint: 'Rendered design assets' },
            { label: 'AI usage today', value: data.usageTodayUsd == null ? '—' : `$${data.usageTodayUsd.toFixed(4)}`, sub: `${data.usageRequests} requests`, hint: data.usageTodayUsd == null ? 'At least one request has no reported cost' : 'Recorded model usage' },
          ]}
        />
      </section>

      <section className="space-y-3">
        <SectionHeader title="Today’s content" description="Posts persisted for your workspace date. No sample content is displayed here." />
        {data.posts.length ? (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {data.posts.map((post) => (
              <li key={post.id}>
                <Link href={`/content/${post.id}`} className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-muted/40">
                  <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground">{String(post.slot_number).padStart(2, '0')}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{post.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{post.category} · {post.body.trim().split(/\\s+/).filter(Boolean).length} words</p>
                  </div>
                  <div className="hidden items-center gap-3 sm:flex">
                    <span className="font-mono text-xs text-muted-foreground">{post.quality_score == null ? 'Not scored' : `${Number(post.quality_score).toFixed(1)} / 10`}</span>
                    <StatusBadge status={post.status as 'delivered' | 'generated' | 'in_review' | 'needs_attention' | 'planned'} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-xl border border-dashed px-6 py-12 text-center">
            <FileText className="mx-auto size-6 text-muted-foreground" />
            <h2 className="mt-3 text-sm font-semibold">No posts generated today</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Your library is connected, but there are no real posts saved for this date yet. Generated content will appear here after the production pipeline runs.</p>
            <Button className="mt-4" render={<Link href="/studio" />}>Open Daily Studio <ArrowRight data-icon="inline-end" /></Button>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <SectionHeader title="Latest workflow run" description="Run status is read from agent_runs." />
          <div className="rounded-xl border bg-card p-5">
            {run ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-xs text-muted-foreground">{run.id}</p>
                  <StatusBadge status={run.status as 'completed' | 'running' | 'failed' | 'paused'} />
                </div>
                <p className="text-sm">{run.posts_created} posts created · ${Number(run.total_cost_usd).toFixed(4)} recorded cost</p>
                {run.error_message ? <p className="text-sm text-destructive">{run.error_message}</p> : null}
                <p className="text-xs text-muted-foreground">Started {run.started_at ? new Date(run.started_at).toLocaleString() : 'Not started'} · {run.trigger} trigger</p>
                <Link href="/runs" className="inline-flex items-center gap-1 text-sm underline underline-offset-4">View runs <ArrowRight className="size-3.5" /></Link>
              </div>
            ) : (
              <div className="py-5 text-center">
                <Workflow className="mx-auto size-6 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium">No workflow runs yet</p>
                <p className="mt-1 text-xs text-muted-foreground">A run will appear here after the first production attempt.</p>
              </div>
            )}
          </div>
        </section>

        <section className="space-y-3">
          <SectionHeader title="Slack delivery" description="Delivery state is read from slack_deliveries." />
          <div className="rounded-xl border bg-card p-5">
            {delivery ? (
              <div className="space-y-2">
                <StatusBadge status={delivery.status as 'delivered' | 'pending' | 'failed'} />
                <p className="text-sm">{delivery.delivered_at ? `Delivered ${new Date(delivery.delivered_at).toLocaleString()}` : 'Delivery has not completed.'}</p>
                {delivery.error_message ? <p className="text-sm text-destructive">{delivery.error_message}</p> : null}
              </div>
            ) : (
              <div className="py-5 text-center">
                <Search className="mx-auto size-6 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium">No Slack deliveries recorded</p>
                <p className="mt-1 text-xs text-muted-foreground">Slack delivery will appear here once the integration is implemented and used.</p>
                <Button className="mt-4" variant="outline" size="sm" render={<Link href="/integrations" />}>Review integrations</Button>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="space-y-3">
        <SectionHeader title="Recent activity" description="Latest persisted workflow events." />
        {data.activity.length ? (
          <ol className="divide-y rounded-xl border bg-card">
            {data.activity.map((event) => (
              <li key={event.id} className="flex gap-3 px-4 py-3">
                <span className="mt-1 size-1.5 shrink-0 rounded-full bg-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{event.message}</p>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">{event.event_type} · {new Date(event.created_at).toLocaleString()}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-xl border border-dashed px-5 py-8 text-center text-sm text-muted-foreground">No workflow activity has been recorded yet.</p>
        )}
      </section>

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">Live database view · Empty states indicate no records exist yet. No demo metrics or fabricated run status.</p>
    </div>
  )
}
