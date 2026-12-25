import type { Metadata } from 'next'
import { MemoryStick } from 'lucide-react'
import { BrandMemoryEditor } from '@/components/memory/brand-memory-editor'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { brandMemory } from '@/lib/data/memory'
import { formatNumber } from '@/lib/format'

export const metadata: Metadata = {
  title: 'Brand Memory',
  description: 'The positioning, pillars, style rules and visual identity every agent uses when generating content.',
}

export default function MemoryPage() {
  const totalChars = brandMemory.reduce((sum, section) => sum + section.content.length, 0)
  const textual = brandMemory.filter((section) => section.group === 'textual').length
  const visual = brandMemory.filter((section) => section.group === 'visual').length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System · Editorial brain"
        title="Brand Memory"
        description="The durable brief every agent reads before it works: positioning, content pillars, voice rules, restricted topics and the visual system. Edit a section and the change is reflected in the workspace for this session."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Sections', value: brandMemory.length, hint: `${textual} textual · ${visual} visual` },
          { label: 'Guideline length', value: formatNumber(totalChars), sub: 'characters', hint: '≈ 2.1K tokens injected per run (estimate)' },
          { label: 'Restricted topics', value: '6', hint: 'Rejected by the strategist before briefing' },
          { label: 'Design templates', value: '6', hint: 'Editorial · infographic · architecture · data viz · spotlight · conceptual' },
        ]}
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info/5 px-4 py-3 text-xs leading-relaxed text-info">
        <MemoryStick className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">Session-only edits. </span>
          Brand memory persistence lives in Supabase, which is not connected yet. Saving here updates
          the in-memory repository for this session and resets on refresh.
        </p>
      </div>

      <BrandMemoryEditor sections={brandMemory} />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        Brand memory v1 · seeded from the Content Studio style guide · sample configuration
      </p>
    </div>
  )
}
