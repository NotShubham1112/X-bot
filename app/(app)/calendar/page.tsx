import type { Metadata } from 'next'
import { ContentCalendar } from '@/components/calendar/content-calendar'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { DEMO_TODAY, designs } from '@/lib/data/designs'
import { allScheduledPosts, plannedPosts, posts } from '@/lib/data/posts'
import { runs } from '@/lib/data/runs'
import { loadDesignSvgs } from '@/lib/svg'
import type { Design } from '@/lib/types'

export const metadata: Metadata = {
  title: 'Calendar',
  description: 'Monthly and weekly view of generated and planned content, with delivery status per day.',
}

export default async function CalendarPage() {
  const designByPost: Record<string, Design> = {}
  for (const post of posts) {
    const design = designs.find((item) => item.id === post.designId)
    if (design) designByPost[post.id] = design
  }
  const svgs = await loadDesignSvgs(Object.values(designByPost).map((design) => design.slug))
  const runsByDate = Object.fromEntries(
    runs.map((run) => [run.date, { id: run.id, status: run.status, slack: run.slack.status }]),
  )
  const plannedDays = new Set(plannedPosts.map((post) => post.date)).size

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace · Schedule"
        title="Content Calendar"
        description="Generated content and planned topics side by side. Click any day to open its daily content package, or switch to the week view to see how a five-post day is composed."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Completed posts', value: posts.length, hint: 'Dec 21 – Dec 25' },
          { label: 'Planned posts', value: plannedPosts.length, hint: `Across ${plannedDays} upcoming operating days` },
          { label: 'Scheduled slots', value: allScheduledPosts.length, hint: 'Five posts per operating day' },
          { label: 'Delivery days', value: '6', sub: 'of 7', hint: 'One Slack delivery failed in the sample history' },
        ]}
      />

      <ContentCalendar
        posts={allScheduledPosts}
        designs={designByPost}
        svgs={svgs}
        runsByDate={runsByDate}
        today={DEMO_TODAY}
      />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Planned entries are titles only — no copy, sources or graphics are generated until the workflow runs.
        Sample schedule data.
      </p>
    </div>
  )
}
