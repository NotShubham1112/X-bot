'use client'

import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, Download, FileText } from 'lucide-react'
import { SectionHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { SvgPreview } from '@/components/shared/svg-preview'
import { Button, buttonVariants } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format'
import type { Design, Post } from '@/lib/types'
import { cn } from '@/lib/utils'

export function DesignWorkspace({
  design,
  svg,
  post,
}: {
  design: Design
  svg: string
  post: Post | null
}) {
  const meta: { label: string; value: string }[] = [
    { label: 'Design ID', value: design.id },
    { label: 'Type', value: design.type },
    { label: 'Template', value: design.template },
    { label: 'Aspect ratio', value: design.aspectRatio },
    { label: 'Dimensions', value: `${design.width} × ${design.height} px` },
    { label: 'viewBox', value: `0 0 ${design.width} ${design.height}` },
    { label: 'SVG file size', value: `${design.svgSizeKb.toFixed(1)} KB` },
    { label: 'PNG file size', value: `${design.pngSizeKb.toFixed(1)} KB` },
    { label: 'Typeface', value: design.metadata.font },
    { label: 'SVG elements', value: String(design.metadata.elements) },
    { label: 'Renderer', value: design.metadata.renderer },
    { label: 'Render time', value: `${design.metadata.renderTimeMs} ms` },
    { label: 'Created', value: formatDateTime(design.createdAt) },
    { label: 'Asset status', value: 'SVG + PNG rendered' },
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href="/designs"
          className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-3" />
          Design Library
        </Link>

        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <p className="label-mono">
              {design.type} · {design.template} · {design.aspectRatio}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-balance md:text-3xl">
              {design.title}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status="rendered" label="SVG + PNG" />
              <span className="inline-flex h-5 items-center rounded-full border bg-card px-2 font-mono text-[11px]">
                {design.width} × {design.height}
              </span>
              {post ? (
                <Link
                  href={`/content/${post.id}`}
                  className="inline-flex h-5 items-center gap-1 rounded-full border bg-card px-2 text-[11px] hover:border-input"
                >
                  Post {String(post.number).padStart(2, '0')} · {post.category}
                  <ArrowUpRight className="size-3" />
                </Link>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <a
              href={design.svgPath}
              download={`${design.slug}.svg`}
              className={cn(buttonVariants({ variant: 'default', size: 'sm' }))}
            >
              <Download data-icon="inline-start" />
              Download SVG original
            </a>
            <a
              href={design.pngPath}
              download={`${design.slug}.png`}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
            >
              <Download data-icon="inline-start" />
              Download PNG
            </a>
          </div>
        </header>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section aria-labelledby="preview-heading" className="space-y-3">
          <SectionHeader
            title="Preview workspace"
            description="Zoom, switch backgrounds, compare the SVG original against its PNG render, or open fullscreen."
          />
          <h2 id="preview-heading" className="sr-only">
            Preview workspace
          </h2>
          <div className="panel p-4">
            <SvgPreview
              title={design.title}
              svg={svg}
              svgPath={design.svgPath}
              pngPath={design.pngPath}
              width={design.width}
              height={design.height}
              fileName={design.slug}
              stageClassName="h-[420px] md:h-[560px]"
            />
          </div>
        </section>

        <div className="space-y-6">
          <section aria-labelledby="metadata-heading" className="panel">
            <div className="border-b px-4 py-3">
              <h2 id="metadata-heading" className="text-[13.5px] font-semibold">
                Design metadata
              </h2>
            </div>
            <dl className="divide-y">
              {meta.map((row) => (
                <div key={row.label} className="flex items-baseline justify-between gap-4 px-4 py-2">
                  <dt className="font-mono text-[11px] text-muted-foreground">{row.label}</dt>
                  <dd className="truncate font-mono text-[11px] text-foreground/85">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="palette-heading" className="panel p-4">
            <h2 id="palette-heading" className="text-[13.5px] font-semibold">
              Palette
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Drawn from the brand palette — at most five colours per graphic.
            </p>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {design.palette.map((color) => (
                <li key={color} className="overflow-hidden rounded-lg border">
                  <span className="block h-12 w-full" style={{ backgroundColor: color }} aria-hidden="true" />
                  <span className="block px-2 py-1.5 font-mono text-[10.5px] text-muted-foreground">
                    {color}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {post ? (
            <section aria-labelledby="post-heading" className="panel p-4">
              <h2 id="post-heading" className="text-[13.5px] font-semibold">
                Used by
              </h2>
              <p className="mt-2 text-[13.5px] leading-snug font-medium">{post.title}</p>
              <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                {post.excerpt}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <StatusBadge status={post.status} />
                <StatusBadge status={post.deliveryStatus} />
                <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                  Q {post.qualityScore?.toFixed(1) ?? '—'}
                </span>
              </div>
              <Button className="mt-3" variant="outline" size="sm" render={<Link href={`/content/${post.id}`} />}>
                <FileText data-icon="inline-start" />
                Open post
              </Button>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  )
}
