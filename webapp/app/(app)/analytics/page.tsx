import type { Metadata } from 'next'
import { Info, X } from 'lucide-react'
import { ChartCard } from '@/components/charts/chart-kit'
import {
  CategoryChart,
  DesignTypeChart,
  OriginalityChart,
  PostsOverTimeChart,
  QualityChart,
  SuccessRateChart,
} from '@/components/charts/production-charts'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { average, originalitySeries, productionSeries, topTopics, xAudienceMetrics } from '@/lib/data/index'
import { designTypeDistribution, posts } from '@/lib/data/analytics'
import { CATEGORIES } from '@/lib/types'

export const metadata: Metadata = {
  title: 'Analytics',
  description: 'Production analytics for the content workflow — posts, quality, originality and delivery reliability.',
}

export default function AnalyticsPage() {
  const categoryCounts = CATEGORIES.map((category) => ({
    category,
    posts: posts.filter((post) => post.category === category).length,
  })).sort((a, b) => b.posts - a.posts)

  const qualityPoints = productionSeries.filter((point) => point.posts > 0)
  const wfSuccess = average(productionSeries.map((point) => point.wfSuccess))
  const slackSuccess = average(productionSeries.map((point) => point.slackSuccess))
  const topSimilarity = Math.max(...originalitySeries.map((point) => point.similarity))

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Production"
        title="Analytics"
        description="How much content the studio produces, how good it is, and how reliably it ships. These are production metrics from the workflow — not audience metrics."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Posts generated', value: posts.length, sub: 'last 14 days', hint: `Average quality ${average(posts.map((post) => post.qualityScore ?? 0)).toFixed(1)} / 10` },
          { label: 'Workflow success', value: `${Math.round(wfSuccess)}%`, hint: 'Completed runs across the sample window' },
          { label: 'Slack delivery success', value: `${Math.round(slackSuccess)}%`, hint: 'Two runs missed delivery in the sample window' },
          { label: 'Originality headroom', value: (0.86 - topSimilarity).toFixed(2), hint: `Closest pair ${topSimilarity.toFixed(2)} vs limit 0.86` },
        ]}
      />

      {/* Production vs audience distinction */}
      <section aria-labelledby="audience-heading" className="panel p-4 md:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl space-y-1.5">
            <h2 id="audience-heading" className="text-sm font-semibold">
              Production metrics ≠ audience performance
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Everything else on this page measures what the studio made: posts, designs, quality and
              delivery. X audience performance — impressions, engagement, follower growth — is a
              separate data source, and this app is not connected to an X account. Those figures
              intentionally show no value rather than a fabricated one.
            </p>
          </div>
          <div className="grid shrink-0 grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border lg:w-[420px]">
            {xAudienceMetrics.map((metric) => (
              <div key={metric.label} className="bg-muted/40 px-3 py-2.5">
                <p className="label-mono text-[9.5px]">{metric.label}</p>
                <p className="mt-1 flex items-center gap-1.5 font-mono text-lg font-medium text-muted-foreground">
                  <X className="size-3.5" aria-hidden="true" />
                  {metric.value}
                </p>
                <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{metric.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <ChartCard
          title="Posts generated over time"
          description="Completed posts per operating day, last 14 days."
          footnote="Failed and paused runs show as zero — the sample includes two interrupted days."
        >
          <PostsOverTimeChart data={productionSeries} />
        </ChartCard>

        <ChartCard
          title="Average quality score"
          description="Mean score across the six automated writing checks."
          footnote="Delivery floor is 8.5 / 10 per brand memory."
        >
          <QualityChart data={qualityPoints} />
        </ChartCard>

        <ChartCard
          title="Content categories"
          description="How the completed posts split across the six pillars."
          footnote="Target mix is one post per pillar per day with one free slot."
        >
          <CategoryChart data={categoryCounts} />
        </ChartCard>

        <ChartCard
          title="SVG design types"
          description="Layout families used across the design library."
          footnote="Each design is archived as an original SVG with an 1800 px PNG render."
        >
          <DesignTypeChart data={designTypeDistribution} />
        </ChartCard>

        <ChartCard
          title="Workflow and delivery reliability"
          description="Share of runs that completed and reached Slack, by day."
          action={
            <div className="flex shrink-0 flex-col gap-1 font-mono text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px] bg-chart-1" aria-hidden="true" /> Workflow
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px] bg-chart-3" aria-hidden="true" /> Slack
              </span>
            </div>
          }
          footnote="A workflow can complete while Slack delivery fails — see run-20261222."
        >
          <SuccessRateChart data={productionSeries} />
        </ChartCard>

        <ChartCard
          title="Originality checks"
          description="Highest embedding similarity against any previous post."
          footnote="Posts above the 0.86 threshold are rejected before writing."
        >
          <OriginalityChart data={originalitySeries} />
        </ChartCard>
      </div>

      <section aria-labelledby="topics-heading" className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 id="topics-heading" className="text-sm font-semibold">
              Most-used topics
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Recurring subjects across the last 90 days of production.
            </p>
          </div>
          <span className="hidden shrink-0 items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground sm:inline-flex">
            <Info className="size-3.5" aria-hidden="true" />
            Sample distribution
          </span>
        </div>
        <div className="overflow-hidden panel">
          <ul className="divide-y">
            {topTopics.map((topic, index) => {
              const max = topTopics[0]?.posts ?? 1
              return (
                <li key={topic.topic} className="flex items-center gap-4 px-4 py-3">
                  <span className="tabular w-5 font-mono text-[11px] text-muted-foreground">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="w-44 shrink-0 text-[13px] font-medium sm:w-56">{topic.topic}</span>
                  <div className="hidden h-1.5 flex-1 overflow-hidden rounded-full bg-muted sm:block">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.round((topic.posts / max) * 100)}%` }}
                    />
                  </div>
                  <span className="ml-auto inline-flex h-5 shrink-0 items-center rounded-full border-border/70 bg-muted/50 px-2 text-[10.5px] text-muted-foreground">
                    {topic.pillar}
                  </span>
                  <span className="tabular w-10 shrink-0 text-right font-mono text-[12px]">
                    {topic.posts}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <StatusBadge status="unconfigured" label="Sample data" />
        <p className="font-mono text-[11px] text-muted-foreground">
          Analytics read from the sample repository until Supabase and Kilo AI Gateway are connected.
        </p>
      </div>
    </div>
  )
}
