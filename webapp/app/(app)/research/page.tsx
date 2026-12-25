import type { Metadata } from 'next'
import { ResearchLibrary } from '@/components/research/research-library'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { getPersistentResearchSources } from '@/lib/data/supabase-research'
import { getPersistentContentPosts } from '@/lib/data/supabase-content'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Research Library',
  description: 'Browse saved research sources, verification status and linked posts from your private workspace.',
}

interface ResearchPageProps {
  searchParams: Promise<{ source?: string }>
}

export default async function ResearchPage({ searchParams }: ResearchPageProps) {
  const { source } = await searchParams
  const [researchSources, savedPosts] = await Promise.all([
    getPersistentResearchSources(),
    getPersistentContentPosts(),
  ])
  const postIndex = Object.fromEntries(
    savedPosts.map((post) => [post.id, { id: post.id, title: post.title, category: post.category }]),
  )
  const verified = researchSources.filter((item) => item.verification === 'verified').length
  const needsReview = researchSources.filter((item) => item.verification !== 'verified').length
  const domains = new Set(researchSources.map((item) => item.domain).filter(Boolean)).size

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace · Evidence"
        title="Research Library"
        description="Research items saved to your private workspace, with their recorded verification state and links to the posts that cite them."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Saved sources', value: researchSources.length, hint: 'Rows in your private research library' },
          { label: 'Verified', value: verified, sub: `of ${researchSources.length}`, hint: 'Using the stored verification status' },
          { label: 'Needs review', value: needsReview, hint: 'Unverified or disputed records' },
          { label: 'Source domains', value: researchSources.length ? domains : '—', hint: 'Distinct recorded source domains' },
        ]}
      />

      <ResearchLibrary
        sources={researchSources}
        posts={postIndex}
        initialSourceId={typeof source === 'string' ? source : undefined}
      />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Live Supabase records · research collection workflows are not connected yet.
      </p>
    </div>
  )
}
