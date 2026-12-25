'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, Download, FileText, Image as ImageIcon } from 'lucide-react'
import { SectionHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { formatDateTime } from '@/lib/format'
import type { Design, Post } from '@/lib/types'
import { cn } from '@/lib/utils'

type PreviewFormat = 'svg' | 'png'

function fileSize(value: number): string {
  return value > 0 ? `${value.toFixed(1)} KB` : 'Not recorded'
}

export function DesignWorkspace({
  design,
  post,
}: {
  design: Design
  post: Post | null
}) {
  const availableFormats: PreviewFormat[] = [
    ...(design.svgPath ? ['svg' as const] : []),
    ...(design.pngPath ? ['png' as const] : []),
  ]
  const [format, setFormat] = useState<PreviewFormat>(availableFormats.includes('svg') ? 'svg' : 'png')
  const [darkBackdrop, setDarkBackdrop] = useState(false)
  const previewUrl = format === 'svg' ? design.svgPath : design.pngPath
  const hasDimensions = design.width > 0 && design.height > 0
  const assetStatus = design.svgPath ? (design.pngPath ? 'rendered' : 'svg_only') : design.pngPath ? 'rendered' : 'pending'
  const assetLabel = design.svgPath && design.pngPath ? 'SVG + PNG' : design.svgPath ? 'SVG only' : design.pngPath ? 'PNG only' : 'No file attached'

  const meta: { label: string; value: string }[] = [
    { label: 'Design ID', value: design.id },
    { label: 'Type', value: design.type === 'unknown' ? 'Not classified' : design.type },
    { label: 'Template', value: design.template },
    { label: 'Aspect ratio', value: design.aspectRatio },
    { label: 'Dimensions', value: hasDimensions ? `${design.width} × ${design.height} px` : 'Not recorded' },
    { label: 'SVG file size', value: fileSize(design.svgSizeKb) },
    { label: 'PNG file size', value: fileSize(design.pngSizeKb) },
    { label: 'Typeface', value: design.metadata.font },
    { label: 'SVG elements', value: design.metadata.elements > 0 ? String(design.metadata.elements) : 'Not recorded' },
    { label: 'Renderer', value: design.metadata.renderer },
    { label: 'Render time', value: design.metadata.renderTimeMs > 0 ? `${design.metadata.renderTimeMs} ms` : 'Not recorded' },
    { label: 'Created', value: formatDateTime(design.createdAt) },
    { label: 'Asset status', value: assetLabel },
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
              {design.type === 'unknown' ? 'Unclassified' : design.type} · {design.template} · {design.aspectRatio}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-balance md:text-3xl">
              {design.title}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={assetStatus} label={assetLabel} />
              {hasDimensions ? (
                <span className="inline-flex h-5 items-center rounded-full border bg-card px-2 font-mono text-[11px]">
                  {design.width} × {design.height}
                </span>
              ) : null}
              {post ? (
                <Link
                  href={`/content/${post.id}`}
                  className="inline-flex h-5 items-center gap-1 rounded-full border bg-card px-2 text-[11px] hover:border-input"
                >
                  {post.title}
                  <ArrowUpRight className="size-3" />
                </Link>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {design.svgPath ? (
              <a href={design.svgPath} download={`${design.slug}.svg`} className={cn(buttonVariants({ variant: 'default', size: 'sm' }))}>
                <Download data-icon="inline-start" />
                Download SVG
              </a>
            ) : null}
            {design.pngPath ? (
              <a href={design.pngPath} download={`${design.slug}.png`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                <Download data-icon="inline-start" />
                Download PNG
              </a>
            ) : null}
          </div>
        </header>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section aria-labelledby="preview-heading" className="space-y-3">
          <SectionHeader
            title="Asset preview"
            description="Preview files directly from private Storage. Signed preview links expire and are refreshed when this page is reloaded."
          />
          <h2 id="preview-heading" className="sr-only">Asset preview</h2>
          <div className="panel space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {availableFormats.map((item) => (
                <Button key={item} size="sm" variant={format === item ? 'default' : 'outline'} onClick={() => setFormat(item)}>
                  {item.toUpperCase()}
                </Button>
              ))}
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => setDarkBackdrop((current) => !current)}>
                {darkBackdrop ? 'Light background' : 'Dark background'}
              </Button>
            </div>
            <div className={cn(
              'flex min-h-[360px] items-center justify-center overflow-auto rounded-xl p-5 md:min-h-[520px]',
              darkBackdrop ? 'bg-[#17181a]' : 'bg-muted/70',
            )}>
              {previewUrl ? (
                // SVG is embedded as an image resource, not injected into the document.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={`${design.title} ${format.toUpperCase()} preview`}
                  className="max-h-[480px] max-w-full object-contain shadow-sm"
                  draggable={false}
                />
              ) : (
                <div className="max-w-sm text-center">
                  <ImageIcon className="mx-auto size-6 text-muted-foreground" />
                  <p className="mt-3 text-sm font-medium">No preview file available</p>
                  <p className="mt-1 text-xs text-muted-foreground">The design record exists, but its SVG and PNG files have not been attached.</p>
                </div>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {hasDimensions ? `${design.width} × ${design.height} px` : 'Dimensions not recorded'} · {format.toUpperCase()} preview
            </p>
          </div>
        </section>

        <div className="space-y-6">
          <section aria-labelledby="metadata-heading" className="panel">
            <div className="border-b px-4 py-3">
              <h2 id="metadata-heading" className="text-[13.5px] font-semibold">Design metadata</h2>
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
            <h2 id="palette-heading" className="text-[13.5px] font-semibold">Palette</h2>
            {design.palette.length ? (
              <>
                <p className="mt-1 text-xs text-muted-foreground">Colors recorded in the asset metadata.</p>
                <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {design.palette.map((color) => (
                    <li key={color} className="overflow-hidden rounded-lg border">
                      <span className="block h-12 w-full" style={{ backgroundColor: color }} aria-hidden="true" />
                      <span className="block px-2 py-1.5 font-mono text-[10.5px] text-muted-foreground">{color}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">No palette metadata has been saved for this design.</p>
            )}
          </section>

          {post ? (
            <section aria-labelledby="post-heading" className="panel p-4">
              <h2 id="post-heading" className="text-[13.5px] font-semibold">Used by</h2>
              <p className="mt-2 text-[13.5px] leading-snug font-medium">{post.title}</p>
              <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{post.excerpt}</p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <StatusBadge status={post.status} />
                <StatusBadge status={post.deliveryStatus} />
                <span className="ml-auto font-mono text-[11px] text-muted-foreground">Q {post.qualityScore?.toFixed(1) ?? '—'}</span>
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
