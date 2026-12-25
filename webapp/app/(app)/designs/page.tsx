import type { Metadata } from 'next'
import { DesignGallery } from '@/components/designs/design-gallery'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { countByType, designs } from '@/lib/data/designs'
import { posts } from '@/lib/data/posts'
import { loadDesignSvgs } from '@/lib/svg'

export const metadata: Metadata = {
  title: 'Design Library',
  description: 'Browse every original SVG graphic, inspect it at full size and download SVG or PNG.',
}

export default async function DesignsPage() {
  const svgs = await loadDesignSvgs(designs.map((design) => design.slug))
  const postIndex = Object.fromEntries(posts.map((post) => [post.id, { id: post.id, title: post.title }]))
  const byType = countByType()
  const totalKb = designs.reduce((sum, design) => sum + design.svgSizeKb + design.pngSizeKb, 0)
  const totalPngKb = designs.reduce((sum, design) => sum + design.pngSizeKb, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace · Design archive"
        title="Design Library"
        description="One original graphic per post — posters, infographics, architecture diagrams, data visualizations, tool spotlights and conceptual illustrations. Every asset ships as an SVG original and a 1800 px PNG preview."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Designs', value: designs.length, sub: 'original SVGs', hint: 'No template reuse across posts' },
          {
            label: 'Layout families',
            value: Object.values(byType).filter(Boolean).length,
            sub: 'of 6',
            hint: 'Editorial · infographic · architecture · data viz · spotlight · conceptual',
          },
          { label: 'Average SVG size', value: `${(designs.reduce((sum, d) => sum + d.svgSizeKb, 0) / designs.length).toFixed(1)} KB`, hint: 'Hand-tuned, no embedded fonts or rasters' },
          { label: 'PNG previews', value: `${(totalPngKb / 1024).toFixed(1)} MB`, sub: `of ${(totalKb / 1024).toFixed(1)} MB`, hint: 'Rendered at 1800 px wide with sharp' },
        ]}
      />

      <DesignGallery designs={designs} svgs={svgs} posts={postIndex} />
    </div>
  )
}
