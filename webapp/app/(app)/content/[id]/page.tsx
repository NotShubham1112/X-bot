import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PostEditor } from '@/components/content/post-editor'
import { getDesignById } from '@/lib/data/designs'
import { getPostById, posts as demoPosts } from '@/lib/data/posts'
import { getPersistentContentPost, getPersistentContentPosts } from '@/lib/data/supabase-content'
import { getSourcesForPost } from '@/lib/data/research'
import { loadDesignSvg } from '@/lib/svg'

interface ContentDetailPageProps {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: ContentDetailPageProps): Promise<Metadata> {
  const { id } = await params
  const storedPost = await getPersistentContentPost(id)
  const post = storedPost ?? getPostById(id)
  return {
    title: post ? post.title : 'Content detail',
    description: post?.excerpt,
  }
}

export default async function ContentDetailPage({ params }: ContentDetailPageProps) {
  const { id } = await params
  const storedPost = await getPersistentContentPost(id)
  const post = storedPost ?? getPostById(id)
  if (!post || post.status === 'planned') notFound()
  const isPersisted = Boolean(storedPost)

  const design = getDesignById(post.designId) ?? null
  const svg = design ? await loadDesignSvg(design.slug) : ''
  const sources = getSourcesForPost(post.id)

  const storedPosts = await getPersistentContentPosts()
  const ordered = [...(storedPosts.length ? storedPosts : demoPosts)].sort((a, b) => b.date.localeCompare(a.date) || a.number - b.number)
  const index = ordered.findIndex((item) => item.id === post.id)
  const prevPost = index > 0 ? ordered[index - 1] : null
  const nextPost = index < ordered.length - 1 ? ordered[index + 1] : null

  return (
    <PostEditor
      post={post}
      isPersisted={isPersisted}
      design={design}
      svg={svg}
      sources={sources}
      prevPost={prevPost ? { id: prevPost.id, title: prevPost.title } : null}
      nextPost={nextPost ? { id: nextPost.id, title: nextPost.title } : null}
    />
  )
}
