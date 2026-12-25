import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/supabase/auth'
import { AppShell } from '@/components/app-shell/app-shell'
import type { SearchItem } from '@/components/app-shell/command-menu'
import { navGroups } from '@/components/app-shell/nav'
import { designs } from '@/lib/data/designs'
import { posts } from '@/lib/data/posts'
import { researchSources } from '@/lib/data/research'
import { STAGE_DEFS, getTodaysRun } from '@/lib/data/runs'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser()
  const ownerEmail = process.env.CONTENT_STUDIO_OWNER_EMAIL?.trim().toLowerCase()
  if (!user?.email || !ownerEmail || user.email.toLowerCase() !== ownerEmail) redirect('/login')
  const run = getTodaysRun()
  const activeStage =
    run.stages.find((stage) => stage.status === 'running') ??
    run.stages.find((stage) => stage.status !== 'complete') ??
    run.stages[run.stages.length - 1]

  const searchItems: SearchItem[] = [
    ...navGroups.flatMap((group) =>
      group.items.map((item) => ({
        group: 'Pages',
        label: item.label,
        sublabel: `${group.label} · ${item.href}`,
        href: item.href,
      })),
    ),
    ...posts.map((post) => ({
      group: 'Content',
      label: post.title,
      sublabel: `${post.date} · ${post.category}`,
      href: `/content/${post.id}`,
    })),
    ...designs.map((design) => ({
      group: 'Designs',
      label: design.title,
      sublabel: `${design.type} · ${design.aspectRatio} · ${design.width}×${design.height}`,
      href: `/designs/${design.id}`,
    })),
    ...researchSources.map((source) => ({
      group: 'Research',
      label: source.topic,
      sublabel: `${source.domain} · ${source.category}`,
      href: `/research?source=${source.id}`,
    })),
  ]

  const runLabel = `${activeStage.name} · ${activeStage.progress}%`

  return (
    <AppShell searchItems={searchItems} runLabel={runLabel} userEmail={user.email}>
      {children}
    </AppShell>
  )
}

export const metadata = {
  title: 'Workspace',
}
