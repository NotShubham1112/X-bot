import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DesignWorkspace } from '@/components/designs/design-workspace'
import { getPersistentDesignById } from '@/lib/data/supabase-designs'
import { getPersistentContentPost } from '@/lib/data/supabase-content'

export const dynamic = 'force-dynamic'

interface DesignPageProps {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: DesignPageProps): Promise<Metadata> {
  const { id } = await params
  const design = await getPersistentDesignById(id)
  return {
    title: design ? design.title : 'Design preview',
    description: design
      ? `${design.type} · ${design.template} · ${design.width || '—'} × ${design.height || '—'}`
      : undefined,
  }
}

export default async function DesignDetailPage({ params }: DesignPageProps) {
  const { id } = await params
  const design = await getPersistentDesignById(id)
  if (!design) notFound()

  const post = design.postId ? await getPersistentContentPost(design.postId) : null
  return <DesignWorkspace design={design} post={post} />
}
