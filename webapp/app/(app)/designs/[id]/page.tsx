import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DesignWorkspace } from '@/components/designs/design-workspace'
import { getDesignById, designs } from '@/lib/data/designs'
import { getPostById } from '@/lib/data/posts'
import { loadDesignSvg } from '@/lib/svg'

interface DesignPageProps {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: DesignPageProps): Promise<Metadata> {
  const { id } = await params
  const design = getDesignById(id) ?? designs.find((item) => item.slug === id)
  return {
    title: design ? design.title : 'Design preview',
    description: design
      ? `${design.type} · ${design.template} · ${design.width} × ${design.height}`
      : undefined,
  }
}

export default async function DesignDetailPage({ params }: DesignPageProps) {
  const { id } = await params
  const design = getDesignById(id) ?? designs.find((item) => item.slug === id)
  if (!design) notFound()

  const svg = await loadDesignSvg(design.slug)
  const post = design.postId ? getPostById(design.postId) ?? null : null

  return <DesignWorkspace design={design} svg={svg} post={post} />
}
