import type { Metadata } from 'next'
import { StudioWorkspace } from '@/components/studio/studio-workspace'
import { researchSources } from '@/lib/data/research'
import { getDesignById } from '@/lib/data/designs'
import { getPostsByDate } from '@/lib/data/posts'
import { getRunByDate, runs } from '@/lib/data/runs'
import { formatLongDate, formatShortDate, weekdayShort } from '@/lib/format'
import { loadDesignSvgs } from '@/lib/svg'
import type { Design } from '@/lib/types'

export const metadata: Metadata = {
  title: 'Daily Studio',
  description: 'Run the daily content workflow and edit five researched posts beside their graphics.',
}

interface StudioPageProps {
  searchParams: Promise<{ date?: string }>
}

export default async function StudioPage({ searchParams }: StudioPageProps) {
  const params = await searchParams
  const dateOptions = runs.map((run) => ({
    value: run.date,
    label:
      run.date === '2026-12-25'
        ? 'Today · Dec 25'
        : `${weekdayShort(run.date)}, ${formatShortDate(run.date)}`,
  }))
  const selectedDate = dateOptions.some((option) => option.value === params.date)
    ? (params.date as string)
    : '2026-12-25'

  const run = getRunByDate(selectedDate) ?? runs[0]
  const posts = getPostsByDate(selectedDate)

  const designs: Record<string, Design> = {}
  for (const post of posts) {
    const design = getDesignById(post.designId)
    if (design) designs[post.id] = design
  }
  const svgs = await loadDesignSvgs(Object.values(designs).map((design) => design.slug))
  const research = Object.fromEntries(researchSources.map((source) => [source.id, source]))

  return (
    <StudioWorkspace
      key={selectedDate}
      run={run}
      posts={posts}
      designs={designs}
      svgs={svgs}
      research={research}
      dateOptions={dateOptions}
      selectedDate={selectedDate}
    />
  )
}
