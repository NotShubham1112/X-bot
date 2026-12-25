import type { Metadata } from 'next'
import { ResearchLibrary } from '@/components/research/research-library'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { posts } from '@/lib/data/posts'
import { researchSources } from '@/lib/data/research'

export const metadata: Metadata = {
  title: 'Research Library',
  description: 'Every source collected by the research agents, with verification status and linked posts.',
}

interface ResearchPageProps {
  searchParams: Promise<{ source?: string }>
}

export default async function ResearchPage({ searchParams }: ResearchPageProps) {
  const { source } = await searchParams
  const postIndex = Object.fromEntries(
    posts.map((post) => [post.id, { id: post.id, title: post.title, category: post.category }]),
  )
  const verified = researchSources.filter((item) => item.verification === 'verified').length
  const unverified = researchSources.filter((item) => item.verification === 'unverified').length
  const domains = new Set(researchSources.map((item) => item.domain)).size

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace · Evidence"
        title="Research Library"
        description="Primary sources collected by the Technical Researcher and Trend Researcher, mapped to the posts that cite them. Open any source to inspect its summary, key points and verification status."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Sources collected', value: researchSources.length, hint: 'AI agents · MCP · LLMs · infrastructure' },
          { label: 'Verified', value: verified, sub: `of ${researchSources.length}`, hint: 'Primary source or reproducible data' },
          { label: 'Awaiting verification', value: unverified, hint: 'Flagged claims will not ship without a second source' },
          { label: 'Unique domains', value: domains, hint: 'Docs, papers, repositories, vendor engineering blogs' },
        ]}
      />

      <ResearchLibrary
        sources={researchSources}
        posts={postIndex}
        initialSourceId={typeof source === 'string' ? source : undefined}
      />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Sample research data · collection runs would read from the configured search providers through the workflow runtime.
      </p>
    </div>
  )
}
