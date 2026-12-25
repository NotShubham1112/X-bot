import type { Metadata } from 'next'
import { ContentCalendar } from '@/components/calendar/content-calendar'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { getPersistentCalendarData } from '@/lib/data/supabase-calendar'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Calendar',
  description: 'Monthly and weekly view of content records saved to your private workspace.',
}

export default async function CalendarPage() {
  const { posts, today } = await getPersistentCalendarData()
  const plannedPosts = posts.filter((post) => post.status === 'planned')
  const activeDays = new Set(posts.map((post) => post.date)).size
  const deliveredPosts = posts.filter((post) => post.deliveryStatus === 'delivered').length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace · Schedule"
        title="Content Calendar"
        description="Browse saved content by day or week. Select a date to inspect the records stored in your private workspace."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Saved posts', value: posts.length, hint: 'Persisted content records' },
          { label: 'Planned posts', value: plannedPosts.length, hint: 'Records saved with planned status' },
          { label: 'Days with content', value: activeDays, hint: 'Distinct dates represented in saved posts' },
          { label: 'Delivered posts', value: deliveredPosts, hint: 'Records marked delivered in Supabase' },
        ]}
      />

      <ContentCalendar
        posts={posts}
        designs={{}}
        svgs={{}}
        runsByDate={{}}
        today={today}
      />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Live Supabase content records · run history and unsaved topic planning are not shown here.
      </p>
    </div>
  )
}
