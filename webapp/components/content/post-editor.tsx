'use client'

import { useMemo, useState, useTransition } from 'react'
import { saveContentPostAction } from '@/app/actions/content'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleX,
  History,
  Link2,
  RotateCw,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import { SectionHeader } from '@/components/shared/page-header'
import { SocialPostPreview } from '@/components/shared/social-post-preview'
import { StatusBadge } from '@/components/shared/status-badge'
import { SvgPreview } from '@/components/shared/svg-preview'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime, formatNumber, formatShortDate } from '@/lib/format'
import { CATEGORIES, type Category, type Design, type Post, type ResearchSource } from '@/lib/types'
import { cn } from '@/lib/utils'

interface PostEditorProps {
  post: Post
  isPersisted: boolean
  design: Design | null
  svg: string
  sources: ResearchSource[]
  prevPost: { id: string; title: string } | null
  nextPost: { id: string; title: string } | null
}

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

const checkIcon = {
  pass: Check,
  warn: TriangleAlert,
  fail: CircleX,
} as const

const checkTone = {
  pass: 'border-primary/25 bg-accent text-accent-foreground',
  warn: 'border-warning/30 bg-warning/10 text-warning',
  fail: 'border-destructive/25 bg-destructive/10 text-destructive',
} as const

export function PostEditor({ post, isPersisted, design, svg, sources, prevPost, nextPost }: PostEditorProps) {
  const [title, setTitle] = useState(post.title)
  const [category, setCategory] = useState<Category>(post.category)
  const [body, setBody] = useState(post.body)
  const [baseline, setBaseline] = useState({
    title: post.title,
    body: post.body,
    category: post.category,
  })
  const [regenOpen, setRegenOpen] = useState(false)
  const [regenKind, setRegenKind] = useState<string>('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedInDatabase, setSavedInDatabase] = useState(false)
  const [isPending, startTransition] = useTransition()

  const dirty = title !== baseline.title || body !== baseline.body || category !== baseline.category
  const charCount = body.length
  const wordCount = countWords(body)

  const paragraphs = useMemo(() => body.split(/\n\n+/).filter(Boolean).length, [body])

  const save = () => {
    setSaveError(null)
    startTransition(async () => {
      const result = await saveContentPostAction({ id: post.id, title, body, category })
      if (!result.success) {
        setSaveError(result.error ?? 'Unable to save this post.')
        return
      }
      setBaseline({ title, body, category })
      setSavedInDatabase(true)
    })
  }

  const reset = () => {
    setTitle(post.title)
    setBody(post.body)
    setCategory(post.category)
    setBaseline({ title: post.title, body: post.body, category: post.category })
  }

  const openRegen = (kind: string) => {
    setRegenKind(kind)
    setRegenOpen(true)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href="/content"
          className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-3" />
          Content Library
        </Link>

        <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <p className="label-mono">
              {formatShortDate(post.date)} · Post {String(post.number).padStart(2, '0')} · {post.id}
            </p>
            <h1 className="max-w-3xl text-2xl font-semibold tracking-tight text-balance md:text-3xl">
              {post.title}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={post.status} />
              <StatusBadge status={post.deliveryStatus} />
              <StatusBadge status={post.assetStatus} />
              <span className="ml-1 inline-flex h-5 items-center rounded-full border bg-card px-2 font-mono text-[11px]">
                Quality {post.qualityScore?.toFixed(1) ?? '—'} / 10
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {prevPost ? (
              <Button variant="outline" size="sm" render={<Link href={`/content/${prevPost.id}`} />}>
                <ChevronLeft data-icon="inline-start" />
                Previous
              </Button>
            ) : null}
            {nextPost ? (
              <Button variant="outline" size="sm" render={<Link href={`/content/${nextPost.id}`} />}>
                Next
                <ChevronRight data-icon="inline-end" />
              </Button>
            ) : null}
          </div>
        </header>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        {/* LEFT — copy, checks, sources, versions, preview */}
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="copy-heading" className="panel">
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
              <h2 id="copy-heading" className="text-[13.5px] font-semibold">
                Post copy editor
              </h2>
              <span className="ml-auto flex items-center gap-2">
                <StatusBadge status={post.status} />
              </span>
            </div>
            <div className="space-y-4 p-4">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
                <div className="space-y-1.5">
                  <label htmlFor="editor-title" className="label-mono text-[10px]">
                    Title
                  </label>
                  <Textarea
                    id="editor-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    rows={2}
                    className="min-h-0 resize-none text-[15px] leading-snug font-medium"
                  />
                </div>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span id="category-label" className="label-mono block text-[10px]">
                      Category
                    </span>
                    <Select
                      value={category}
                      onValueChange={(value) => value && setCategory(value as Category)}
                    >
                      <SelectTrigger aria-labelledby="category-label" className="w-full">
                        <SelectValue>
                          {(value: string) =>
                            CATEGORIES.find((item) => item === value) ?? 'Select category'
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORIES.map((item) => (
                          <SelectItem key={item} value={item}>
                            {item}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="label-mono text-[10px]">Content type</p>
                    <p className="mt-1 text-[13px]">{post.contentType}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="editor-body" className="label-mono text-[10px]">
                  Post copy
                </label>
                <Textarea
                  id="editor-body"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  rows={16}
                  className="min-h-[320px] resize-y text-[13.5px] leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[11px] text-muted-foreground">
                <span className="tabular">
                  <span className="text-foreground">{formatNumber(charCount)}</span> characters
                </span>
                <span className="tabular">
                  <span className="text-foreground">{formatNumber(wordCount)}</span> words
                </span>
                <span className="tabular">{paragraphs} paragraphs</span>
                <span className="tabular">
                  v{post.versions.length} · {formatShortDate(post.date)}
                </span>
              </div>

              {saveError ? <p role="alert" className="text-xs text-destructive">{saveError}</p> : null}
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <Button size="sm" onClick={save} disabled={!dirty || !isPersisted || isPending}>
                  {isPending ? "Saving…" : "Save changes"}
                </Button>
                <Button size="sm" variant="outline" onClick={reset} disabled={!dirty || isPending}>
                  Discard edits
                </Button>
                <span className="text-[11px] text-muted-foreground" aria-live="polite">
                  {dirty
                    ? isPersisted ? 'Unsaved edits.' : 'Demo record — edits cannot be persisted.'
                    : savedInDatabase
                      ? 'Saved to Supabase. A new revision was recorded.'
                      : isPersisted
                        ? 'Changes are saved to your private workspace.'
                        : 'This is sample content, not a database record.'}
                </span>
              </div>
            </div>
          </section>

          <section aria-labelledby="preview-heading" className="space-y-3">
            <SectionHeader
              title="Social post preview"
              description="How the post reads in a timeline. Updates as you edit the copy."
            />
            <h2 id="preview-heading" className="sr-only">
              Social post preview
            </h2>
            <SocialPostPreview
              title={title}
              body={body}
              graphicSvg={design ? svg : undefined}
              graphicAlt={design ? `${design.title} — attached graphic` : undefined}
            />
          </section>

          <section aria-labelledby="checks-heading" className="space-y-3">
            <SectionHeader
              title="Writing quality checks"
              description="Six automated checks run by the Content Editor and Fact Checker before delivery."
            />
            <h2 id="checks-heading" className="sr-only">
              Writing quality checks
            </h2>
            <ul className="divide-y overflow-hidden panel">
              {post.checks.map((check) => {
                const Icon = checkIcon[check.status]
                return (
                  <li key={check.id} className="flex items-start gap-3 px-4 py-3">
                    <span
                      className={cn(
                        'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border',
                        checkTone[check.status],
                      )}
                    >
                      <Icon className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">{check.status}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
                        {check.label}
                        <StatusBadge status={check.status} />
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {check.detail}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
            {post.status === 'needs_attention' ? (
              <p className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2.5 text-xs leading-relaxed text-warning">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <span className="font-medium">Blocked from delivery. </span>
                  Add a second source for the flagged benchmark claim or soften the wording, then
                  re-run the fact check.
                </span>
              </p>
            ) : null}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="sources-heading" className="space-y-3">
              <SectionHeader title="Research sources" />
              <h2 id="sources-heading" className="sr-only">
                Research sources
              </h2>
              <ul className="space-y-2">
                {sources.map((source) => (
                  <li key={source.id} className="rounded-xl border border-[var(--card-border)] bg-card p-3.5 shadow-control">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/research?source=${source.id}`}
                        className="text-[13px] leading-snug font-medium underline-offset-4 hover:underline"
                      >
                        {source.topic}
                      </Link>
                      <StatusBadge status={source.verification} />
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
                      <Link2 className="size-3" aria-hidden="true" />
                      {source.domain} · published {source.publicationDate}
                    </p>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="versions-heading" className="space-y-3">
              <SectionHeader title="Version history" />
              <h2 id="versions-heading" className="sr-only">
                Version history
              </h2>
              <ol className="panel">
                {[...post.versions].reverse().map((version, index) => (
                  <li
                    key={version.id}
                    className={cn('flex gap-3 px-3.5 py-3', index > 0 && 'border-t')}
                  >
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border bg-muted/60">
                      {index === 0 ? (
                        <Check className="size-3.5 text-primary" aria-hidden="true" />
                      ) : (
                        <History className="size-3 text-muted-foreground" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 text-[13px] font-medium">
                        {version.label}
                        <span className="font-mono text-[10.5px] font-normal text-muted-foreground">
                          {version.wordCount} words
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {version.note}
                      </p>
                      <p className="mt-1 font-mono text-[10.5px] text-muted-foreground/80">
                        {version.author} · {formatDateTime(version.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>

        {/* RIGHT — graphic, downloads, regeneration */}
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="graphic-heading" className="space-y-3 panel p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 id="graphic-heading" className="text-[13.5px] font-semibold">
                  {design ? design.title : 'No graphic attached'}
                </h2>
                <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                  {design
                    ? `${design.type} · ${design.template} · ${design.aspectRatio} · ${design.width} × ${design.height}`
                    : 'This post has no design asset yet.'}
                </p>
              </div>
              {design ? (
                <Button
                  variant="ghost"
                  size="sm"
                  render={<Link href={`/designs/${design.id}`} />}
                >
                  Design workspace
                  <ArrowUpRight data-icon="inline-end" />
                </Button>
              ) : null}
            </div>

            {design ? (
              <>
                <SvgPreview
                  title={design.title}
                  svg={svg}
                  svgPath={design.svgPath}
                  pngPath={design.pngPath}
                  width={design.width}
                  height={design.height}
                  fileName={design.slug}
                  stageClassName="h-[380px] xl:h-[440px]"
                />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3 font-mono text-[11px] sm:grid-cols-4">
                  {[
                    ['SVG size', `${design.svgSizeKb.toFixed(1)} KB`],
                    ['PNG size', `${design.pngSizeKb.toFixed(1)} KB`],
                    ['Renderer', 'sharp 0.35'],
                    ['Exported', formatShortDate(post.date)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="mt-0.5 truncate text-foreground/85">{value}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : null}
          </section>

          <section aria-labelledby="regen-heading" className="panel p-4">
            <h2 id="regen-heading" className="text-[13.5px] font-semibold">
              Regeneration controls
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Re-run a single step of the pipeline for this post. Each action is a front-end
              placeholder until Vercel Workflows and Kilo AI Gateway are connected.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Button variant="outline" size="sm" onClick={() => openRegen('Regenerate copy')}>
                <Sparkles data-icon="inline-start" />
                Regenerate copy
              </Button>
              <Button variant="outline" size="sm" onClick={() => openRegen('Regenerate design')}>
                <RotateCw data-icon="inline-start" />
                Regenerate design
              </Button>
              <Button variant="outline" size="sm" onClick={() => openRegen('Re-run fact check')}>
                <Check data-icon="inline-start" />
                Re-run fact check
              </Button>
              <Button variant="outline" size="sm" onClick={() => openRegen('Re-render PNG')}>
                <RotateCw data-icon="inline-start" />
                Re-render PNG
              </Button>
            </div>
            {post.notes ? (
              <div className="mt-4 border-t pt-3">
                <p className="label-mono text-[10px]">Writing notes</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{post.notes}</p>
              </div>
            ) : null}
          </section>
        </div>
      </div>

      <Dialog open={regenOpen} onOpenChange={setRegenOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{regenKind || 'Regeneration'} is not connected</DialogTitle>
            <DialogDescription>
              This control would enqueue a single-task retry in the workflow runtime and write the
              new version back to Supabase. Neither integration is configured yet, so nothing is
              changed.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border bg-muted/50 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-muted-foreground">
            Target: {post.id} · stage {post.designId ? 'svg / png / review' : 'writing'}
          </div>
          <DialogFooter showCloseButton>
            <Button render={<Link href="/integrations" />}>Open integrations</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
