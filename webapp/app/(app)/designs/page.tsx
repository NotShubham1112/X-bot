import type { Metadata } from 'next'
import { DesignGallery } from '@/components/designs/design-gallery'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { getPersistentDesigns } from '@/lib/data/supabase-designs'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Design Library',
  description: 'Browse and inspect the SVG and PNG assets saved to your private workspace.',
}

export default async function DesignsPage() {
  const { designs, posts } = await getPersistentDesigns()
  const classifiedTypes = new Set(designs.map((design) => design.type).filter((type) => type !== 'unknown'))
  const svgSizes = designs.map((design) => design.svgSizeKb).filter((size) => size > 0)
  const pngSizes = designs.map((design) => design.pngSizeKb).filter((size) => size > 0)
  const averageSvgKb = svgSizes.length
    ? svgSizes.reduce((sum, size) => sum + size, 0) / svgSizes.length
    : null
  const totalPngMb = pngSizes.length
    ? pngSizes.reduce((sum, size) => sum + size, 0) / 1024
    : null

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace · Design archive"
        title="Design Library"
        description="SVG originals and PNG previews saved in your private asset storage. Only recorded files and metadata appear here."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Saved designs', value: designs.length, hint: 'Grouped from persisted SVG and PNG asset records' },
          { label: 'Classified families', value: classifiedTypes.size || '—', sub: 'of 6', hint: 'Based on recorded design metadata' },
          { label: 'Average SVG size', value: averageSvgKb == null ? '—' : `${averageSvgKb.toFixed(1)} KB`, hint: 'Calculated from stored file sizes' },
          { label: 'PNG storage', value: totalPngMb == null ? '—' : `${totalPngMb.toFixed(2)} MB`, hint: 'Total of recorded PNG file sizes' },
        ]}
      />

      <DesignGallery designs={designs} posts={posts} />
    </div>
  )
}
