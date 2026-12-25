import type { Metadata } from 'next'
import { MemoryStick } from 'lucide-react'
import { BrandMemoryEditor } from '@/components/memory/brand-memory-editor'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { getBrandMemorySections } from '@/lib/data/brand-memory'
import { formatNumber } from '@/lib/format'

export const metadata: Metadata = {
  title: 'Brand Memory',
  description: 'The positioning, pillars, style rules and visual identity every agent uses when generating content.',
}

export default async function MemoryPage() {
  const { sections, persisted } = await getBrandMemorySections()
  const totalChars = sections.reduce((sum, section) => sum + section.content.length, 0)
  const textual = sections.filter((section) => section.group === 'textual').length
  const visual = sections.filter((section) => section.group === 'visual').length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System · Editorial brain"
        title="Brand Memory"
        description="The durable brief every agent reads before it works: positioning, content pillars, voice rules, restricted topics and the visual system."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Sections', value: sections.length, hint: `${textual} textual · ${visual} visual` },
          { label: 'Guideline length', value: formatNumber(totalChars), sub: 'characters', hint: '≈ 2.1K tokens injected per run (estimate)' },
          { label: 'Restricted topics', value: '6', hint: 'Rejected by the strategist before briefing' },
          { label: 'Design templates', value: '6', hint: 'Editorial · infographic · architecture · data viz · spotlight · conceptual' },
        ]}
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info/5 px-4 py-3 text-xs leading-relaxed text-info">
        <MemoryStick className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">{persisted ? 'Persistent workspace memory. ' : 'Initial workspace defaults. '}</span>
          {persisted
            ? 'These guidelines are loaded from your private Supabase database. Saved changes persist across sessions.'
            : 'These defaults are shown until you save them. Saving creates your private Supabase records.'}
        </p>
      </div>

      <BrandMemoryEditor sections={sections} />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Brand memory v1 · {persisted ? 'loaded from Supabase' : 'default content awaiting first save'}
      </p>
    </div>
  )
}
