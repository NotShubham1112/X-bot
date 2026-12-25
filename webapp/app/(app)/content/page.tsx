import type { Metadata } from 'next'
import { ContentLibrary } from '@/components/content/content-library'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { getDesignById } from '@/lib/data/designs'
import { getPersistentContentPosts } from '@/lib/data/supabase-content'
import { loadDesignSvgs } from '@/lib/svg'
import type { Design } from '@/lib/types'

export const metadata: Metadata = {
  title: 'Content Library',
  description: 'Search, filter and bulk-download every post, graphic and source package.',
}

export default async function ContentPage() {
  const storedPosts = await getPersistentContentPosts()
  const posts = storedPosts
  const designs: Record<string, Design> = {}
  for (const post of posts) {
    const design = getDesignById(post.designId)
    if (design) designs[post.id] = design
  }
  const svgs = await loadDesignSvgs(Object.values(designs).map((design) => design.slug))
  const sourceCounts = Object.fromEntries(posts.map((post) => [post.id, post.sourceIds.length]))
  const totalDesignKb = Object.values(designs).reduce(
    (sum, design) => sum + design.pngSizeKb + design.svgSizeKb,
    0,
  )
  const delivered = posts.filter((post) => post.deliveryStatus === 'delivered').length
  const flagged = posts.filter((post) => post.status === 'needs_attention').length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace · Library"
        title="Content Library"
        description="Every generated post with its original graphic, research sources and quality checks. Search, filter, sort and export the package."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Content records', value: posts.length, hint: 'Saved records in your private workspace' },
          {
            label: 'Average quality',
            value: posts.some((post) => post.qualityScore != null) ? (posts.reduce((sum, post) => sum + (post.qualityScore ?? 0), 0) / posts.filter((post) => post.qualityScore != null).length).toFixed(1) : '—',
            sub: '/ 10',
            hint: 'Stored quality scores across available posts',
          },
          { label: 'Slack delivery', value: `${delivered} / ${posts.length}`, hint: 'Delivery is not connected yet' },
          { label: 'Needs attention', value: flagged, hint: 'Posts with a review status' },
        ]}
      />

      <ContentLibrary
        posts={posts}
        designs={designs}
        svgs={svgs}
        sourceCounts={sourceCounts}
        totalDesignKb={totalDesignKb}
      />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        {`${posts.length} posts loaded from your private Supabase workspace.`}
      </p>
    </div>
  )
}
