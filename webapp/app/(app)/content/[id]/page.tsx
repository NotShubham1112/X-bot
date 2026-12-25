import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PostEditor } from '@/components/content/post-editor'
import { getDesignById } from '@/lib/data/designs'
import { getPostById, posts } from '@/lib/data/posts'
import { getSourcesForPost } from '@/lib/data/research'
import { loadDesignSvg } from '@/lib/svg'

interface ContentDetailPageProps {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: ContentDetailPageProps): Promise<Metadata> {
  const { id } = await params
  const post = getPostById(id)
  return {
    title: post ? post.title : 'Content detail',
    description: post?.excerpt,
  }
}

export default async function ContentDetailPage({ params }: ContentDetailPageProps) {
  const { id } = await params
  const post = getPostById(id)
  if (!post || post.status === 'planned') notFound()

  const design = getDesignById(post.designId) ?? null
  const svg = design ? await loadDesignSvg(design.slug) : ''
  const sources = getSourcesForPost(post.id)

  const ordered = [...posts].sort((a, b) => b.date.localeCompare(a.date) || a.number - b.number)
  const index = ordered.findIndex((item) => item.id === post.id)
  const prevPost = index > 0 ? ordered[index - 1] : null
  const nextPost = index < ordered.length - 1 ? ordered[index + 1] : null

  return (
    <PostEditor
      post={post}
      design={design}
      svg={svg}
      sources={sources}
      prevPost={prevPost ? { id: prevPost.id, title: prevPost.title } : null}
      nextPost={nextPost ? { id: nextPost.id, title: nextPost.title } : null}
    />
  )
}
