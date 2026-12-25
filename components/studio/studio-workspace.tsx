'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Pause,
  Play,
  RotateCw,
} from 'lucide-react'
import { DesignArt } from '@/components/shared/design-frame'
import { SectionHeader } from '@/components/shared/page-header'
import { StageRail } from '@/components/shared/stage-pipeline'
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
import { triggerSequentialDownloads } from '@/lib/download'
import { formatDuration, formatLongDate, formatNumber, formatTime } from '@/lib/format'
import type { Design, Post, ResearchSource, WorkflowRun } from '@/lib/types'
import { cn } from '@/lib/utils'

type PendingAction = 'start' | 'pause' | 'retry' | null

interface StudioWorkspaceProps {
  run: WorkflowRun
  posts: Post[]
  designs: Record<string, Design>
  svgs: Record<string, string>
  research: Record<string, ResearchSource>
  dateOptions: { value: string; label: string }[]
  selectedDate: string
}

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

export function StudioWorkspace({
  run,
  posts,
  designs,
  svgs,
  research,
  dateOptions,
  selectedDate,
}: StudioWorkspaceProps) {
  const router = useRouter()
  const [selectedPostId, setSelectedPostId] = useState(posts[0]?.id ?? '')
  const originalDrafts = useMemo(
    () =>
      Object.fromEntries(
        posts.map((post) => [post.id, { title: post.title, body: post.body }]),
      ),
    [posts],
  )
  const [drafts, setDrafts] = useState<Record<string, { title: string; body: string }>>(() => ({
    ...originalDrafts,
  }))
  const [baseline, setBaseline] = useState<Record<string, { title: string; body: string }>>(() => ({
    ...originalDrafts,
  }))
  const [pendingAction, setPendingAction] = useState<PendingAction>(null)
  const [packageOpen, setPackageOpen] = useState(false)

  const selectedPost = posts.find((post) => post.id === selectedPostId) ?? posts[0]
  const design = selectedPost ? designs[selectedPost.id] : undefined
  const draft = selectedPost
    ? (drafts[selectedPost.id] ?? { title: selectedPost.title, body: selectedPost.body })
    : undefined
  const selectedId = selectedPost?.id ?? ''
  const dirty = draft && baseline[selectedId]
    ? draft.title !== baseline[selectedId].title || draft.body !== baseline[selectedId].body
    : false
  const savedThisSession =
    !dirty && draft && baseline[selectedId] && originalDrafts[selectedId]
      ? draft.title !== originalDrafts[selectedId].title || draft.body !== originalDrafts[selectedId].body
      : false

  const flaggedStages = useMemo(
    () => run.stages.filter((stage) => stage.error),
    [run.stages],
  )

  const packageFiles = useMemo(
    () =>
      posts.flatMap((post) => {
        const item = designs[post.id]
        if (!item) return []
        return [
          { url: item.pngPath, fileName: `${item.slug}.png` },
          { url: item.svgPath, fileName: `${item.slug}.svg` },
        ]
      }),
    [designs, posts],
  )

  const updateDraft = (field: 'title' | 'body', value: string) => {
    if (!selectedPost) return
    setDrafts((current) => ({
      ...current,
      [selectedPost.id]: { ...current[selectedPost.id], [field]: value },
    }))
  }

  const saveDraft = () => {
    // Edits live in this session only until Supabase persistence is connected.
    setBaseline({ ...drafts })
  }

  const resetDraft = () => {
    if (!selectedPost) return
    setDrafts((current) => ({
      ...current,
      [selectedPost.id]: { ...originalDrafts[selectedPost.id] },
    }))
    setBaseline((current) => ({
      ...current,
      [selectedPost.id]: { ...originalDrafts[selectedPost.id] },
    }))
  }

  const changeDate = (value: string | null) => {
    if (!value) return
    router.push(value === '2026-12-25' ? '/studio' : `/studio?date=${value}`)
  }

  const previousDay = dateOptions
    .filter((option) => option.value < selectedDate)
    .sort((a, b) => b.value.localeCompare(a.value))[0]
  const nextDay = dateOptions
    .filter((option) => option.value > selectedDate)
    .sort((a, b) => a.value.localeCompare(b.value))[0]

  if (!selectedPost || !design || !draft) {
    return (
      <div className="rounded-2xl border border-dashed border-border/80 bg-card/70 p-10 text-center">
        <p className="text-sm font-medium">No content for {formatLongDate(selectedDate)}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          This operating day has no completed posts in the sample workspace.
        </p>
        <Button className="mt-4" variant="outline" onClick={() => changeDate('2026-12-25')}>
          Back to today
        </Button>
      </div>
    )
  }

  const draftChars = draft.body.length
  const draftWords = countWords(draft.body)
  const postSources = selectedPost.sourceIds
    .map((id) => research[id])
    .filter((source): source is ResearchSource => Boolean(source))

  const actionCopy: Record<Exclude<PendingAction, null>, { title: string; description: string }> = {
    start: {
      title: 'Start workflow is not connected',
      description:
        'Starting a run triggers the durable Vercel Workflows pipeline. The runtime is not configured for this project yet, so no run will be created.',
    },
    pause: {
      title: 'Pause workflow is not connected',
      description:
        'Pausing would stop the active run after its current task finishes and save a resumable checkpoint. No workflow runtime is connected yet.',
    },
    retry: {
      title: 'Retry failed task is not connected',
      description:
        'Retrying would re-run only the flagged task in Quality review and keep every completed stage intact. No workflow runtime is connected yet.',
    },
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <p className="label-mono">Workspace · Daily production</p>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Daily Content Studio</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-pretty text-muted-foreground">
            Five original posts. Five original designs. One daily content package.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedDate} onValueChange={changeDate}>
            <SelectTrigger size="sm" aria-label="Selected date" className="h-8 bg-card">
              <SelectValue>
                {(value: string) =>
                  dateOptions.find((option) => option.value === value)?.label ?? 'Select date'
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {dateOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" className="h-8" onClick={() => setPendingAction('start')}>
            <Play data-icon="inline-start" />
            Start workflow
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setPendingAction('pause')}
          >
            <Pause data-icon="inline-start" />
            Pause
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setPendingAction('retry')}
          >
            <RotateCw data-icon="inline-start" />
            Retry failed task
          </Button>
        </div>
      </header>

      <section aria-labelledby="workflow-heading" className="space-y-3">
        <SectionHeader
          title="Production workflow"
          description="One durable run, seven stages. Retries are scoped to the failed task, never the whole run."
          action={
            <Link
              href="/runs"
              className="shrink-0 font-mono text-[11px] whitespace-nowrap text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {run.id}
            </Link>
          }
        />
        <div className="panel p-5 md:p-6">
          <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 id="workflow-heading" className="sr-only">
              Production workflow
            </h2>
            <StatusBadge status={run.status} />
            <span className="font-mono text-[11px] text-muted-foreground">
              Started {formatTime(run.startedAt)} UTC · trigger {run.trigger} ·{' '}
              {run.stages.filter((stage) => stage.status === 'complete').length} of{' '}
              {run.stages.length} stages complete
            </span>
            <span className="ml-auto font-mono text-[11px] text-muted-foreground">
              {run.postsCreated} posts · {run.svgsGenerated} SVG · {run.pngsRendered} PNG · $
              {run.costUsd.toFixed(2)}
            </span>
          </div>
          <StageRail stages={run.stages} />
          {flaggedStages.length > 0 ? (
            <ul className="mt-5 space-y-2 border-t pt-4">
              {flaggedStages.map((stage) => (
                <li
                  key={stage.key}
                  className={cn(
                    'flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs leading-relaxed',
                    stage.status === 'failed'
                      ? 'border-destructive/25 bg-destructive/5 text-destructive'
                      : 'border-warning/25 bg-warning/5 text-warning',
                  )}
                >
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    <span className="font-medium">{stage.name}: </span>
                    {stage.error}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="workspace-heading" className="space-y-3">
        <SectionHeader
          title="Five-post workspace"
          description="Select a post to edit its copy and inspect the original graphic beside it."
          action={
            <Link
              href={`/content/${selectedPost.id}`}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Open in content editor
              <ArrowUpRight className="size-3" />
            </Link>
          }
        />
        <h2 id="workspace-heading" className="sr-only">
          Five-post workspace
        </h2>

        <div className="grid gap-4 xl:grid-cols-[288px_minmax(0,1fr)]">
          <ul className="flex gap-2 overflow-x-auto pb-1 xl:flex-col xl:overflow-visible xl:pb-0">
            {posts.map((post) => {
              const item = designs[post.id]
              const active = post.id === selectedPost.id
              return (
                <li key={post.id} className="min-w-[248px] xl:min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedPostId(post.id)}
                    aria-pressed={active}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl border p-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      active
                        ? 'border-primary/40 bg-accent/60 ring-2 ring-primary/10'
                        : 'bg-card hover:border-input hover:bg-muted/40',
                    )}
                  >
                    <div className="aspect-square w-14 shrink-0 overflow-hidden rounded-md border bg-card">
                      {item ? <DesignArt svg={svgs[item.slug]} className="h-full w-full" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="tabular font-mono text-[10px] text-muted-foreground">
                          {String(post.number).padStart(2, '0')}
                        </span>
                        <StatusBadge status={post.status} />
                      </div>
                      <p className="mt-1 line-clamp-2 text-[13px] leading-snug font-medium">
                        {post.title}
                      </p>
                      <p className="mt-1 font-mono text-[10.5px] text-muted-foreground">
                        {post.category} · Q {post.qualityScore?.toFixed(1) ?? '—'}
                      </p>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            {/* LEFT: copy */}
            <div className="min-w-0 panel">
              <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
                <span className="font-mono text-[11px] text-muted-foreground">
                  Post {String(selectedPost.number).padStart(2, '0')}
                </span>
                <span className="text-xs text-muted-foreground">·</span>
                <span className="text-xs text-muted-foreground">{selectedPost.category}</span>
                <span className="ml-auto flex items-center gap-2">
                  <StatusBadge status={selectedPost.status} />
                </span>
              </div>

              <div className="space-y-4 p-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="studio-title"
                    className="label-mono text-[10px]"
                  >
                    Title
                  </label>
                  <Textarea
                    id="studio-title"
                    value={draft.title}
                    onChange={(event) => updateDraft('title', event.target.value)}
                    rows={2}
                    className="min-h-0 resize-none text-[15px] leading-snug font-medium"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="studio-body" className="label-mono text-[10px]">
                    Post copy
                  </label>
                  <Textarea
                    id="studio-body"
                    value={draft.body}
                    onChange={(event) => updateDraft('body', event.target.value)}
                    rows={13}
                    className="min-h-[240px] resize-y text-[13.5px] leading-relaxed"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
                    <span className="tabular">
                      {formatNumber(draftChars)} characters · {formatNumber(draftWords)} words
                    </span>
                    <span className="tabular">
                      {selectedPost.qualityScore != null
                        ? `Quality ${selectedPost.qualityScore.toFixed(1)} / 10`
                        : 'Not scored'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={saveDraft} disabled={!dirty}>
                    Save changes
                  </Button>
                  <Button size="sm" variant="outline" onClick={resetDraft} disabled={!dirty}>
                    Reset
                  </Button>
                  <span className="text-[11px] text-muted-foreground" aria-live="polite">
                    {dirty
                      ? 'Unsaved edits — session only until Supabase is connected.'
                      : savedThisSession
                        ? 'Saved in this session. Persistence needs Supabase.'
                        : 'Editing is local to this session.'}
                  </span>
                </div>

                <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                  <div>
                    <h3 className="label-mono text-[10px]">Writing notes</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {selectedPost.notes}
                    </p>
                  </div>
                  <div>
                    <h3 className="label-mono text-[10px]">Research references</h3>
                    <ul className="mt-1.5 space-y-1.5">
                      {postSources.map((source) => (
                        <li key={source.id} className="flex items-start gap-1.5 text-xs leading-snug">
                          <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                          <span className="min-w-0">
                            <Link
                              href={`/research?source=${source.id}`}
                              className="font-medium underline-offset-2 hover:underline"
                            >
                              {source.topic}
                            </Link>
                            <span className="block font-mono text-[10.5px] text-muted-foreground">
                              {source.domain}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT: graphic */}
            <div className="min-w-0 space-y-3 panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13.5px] font-medium">{design.title}</h3>
                  <p className="font-mono text-[10.5px] text-muted-foreground">
                    {design.type} · {design.template} · {design.width} × {design.height}
                  </p>
                </div>
                <Button variant="ghost" size="sm" render={<Link href={`/designs/${design.id}`} />}>
                  Design workspace
                  <ExternalLink data-icon="inline-end" />
                </Button>
              </div>

              <SvgPreview
                title={design.title}
                svg={svgs[design.slug]}
                svgPath={design.svgPath}
                pngPath={design.pngPath}
                width={design.width}
                height={design.height}
                fileName={design.slug}
                stageClassName="h-[340px] md:h-[420px]"
              />

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3 font-mono text-[11px] sm:grid-cols-4">
                {[
                  ['Template', design.template],
                  ['Aspect ratio', design.aspectRatio],
                  ['SVG', `${design.svgSizeKb.toFixed(1)} KB`],
                  ['PNG', `${design.pngSizeKb.toFixed(1)} KB`],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 truncate text-foreground/85">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="package-heading" className="space-y-3">
        <SectionHeader title="Daily package" description="Everything the delivery stage sends to Slack." />
        <h2 id="package-heading" className="sr-only">
          Daily package
        </h2>
        <div className="grid gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">
          <div className="bg-card px-4 py-3.5">
            <p className="label-mono text-[10px]">Package size</p>
            <p className="tabular mt-1 font-mono text-lg font-medium">
              {posts.length} posts · {posts.length * 2} files
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Each post ships as copy plus an SVG original and a PNG preview.
            </p>
          </div>
          <div className="bg-card px-4 py-3.5">
            <p className="label-mono text-[10px]">Slack delivery</p>
            <div className="mt-1.5 flex items-center gap-2">
              <StatusBadge status={run.slack.status} />
              <span className="font-mono text-[11px] text-muted-foreground">
                {run.slack.channel}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {run.slack.deliveredAt
                ? `Delivered ${formatTime(run.slack.deliveredAt)} UTC.`
                : run.slack.message ?? 'Not delivered yet.'}
            </p>
          </div>
          <div className="bg-card px-4 py-3.5">
            <p className="label-mono text-[10px]">Delivery timestamp</p>
            <p className="tabular mt-1 font-mono text-lg font-medium">
              {run.slack.deliveredAt ? `${formatTime(run.slack.deliveredAt)} UTC` : '—'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {run.slack.deliveredAt
                ? formatLongDate(run.date)
                : 'Recorded once the delivery stage completes.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 bg-card px-4 py-3.5">
            <Button size="sm" onClick={() => setPackageOpen(true)}>
              <FileText data-icon="inline-start" />
              Preview daily package
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => triggerSequentialDownloads(packageFiles)}
            >
              <Download data-icon="inline-start" />
              Download all assets
            </Button>
          </div>
        </div>
      </section>

      {/* Placeholder action dialog */}
      <Dialog open={pendingAction != null} onOpenChange={(open) => !open && setPendingAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pendingAction ? actionCopy[pendingAction].title : ''}</DialogTitle>
            <DialogDescription>
              {pendingAction ? actionCopy[pendingAction].description : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border bg-muted/50 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-muted-foreground">
            Workflow controls are front-end placeholders. Connect Vercel Workflows and Kilo AI
            Gateway to make them act on a real run.
          </div>
          <DialogFooter showCloseButton>
            <Button render={<Link href="/integrations" />}>Open integrations</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Daily package preview */}
      <Dialog open={packageOpen} onOpenChange={setPackageOpen}>
        <DialogContent
          showCloseButton={false}
          className="flex max-h-[88svh] w-[96vw] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        >
          <div className="border-b px-5 py-4">
            <DialogHeader>
              <div className="flex items-center justify-between gap-3">
                <DialogTitle>Daily package — {formatLongDate(run.date)}</DialogTitle>
                <StatusBadge status={run.slack.status} />
              </div>
              <DialogDescription>
                {posts.length} posts · {packageFiles.length} files · delivery channel{' '}
                {run.slack.channel}
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {posts.map((post) => {
              const item = designs[post.id]
              return (
                <article key={post.id} className="rounded-xl border border-[var(--card-border)] bg-card p-3.5 shadow-control">
                  <div className="flex items-start gap-3">
                    {item ? (
                      <div className="aspect-[4/3] w-20 shrink-0 overflow-hidden rounded-md border">
                        <DesignArt svg={svgs[item.slug]} className="h-full w-full" />
                      </div>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium">
                        {String(post.number).padStart(2, '0')} · {post.title}
                      </p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                        {post.category} · {formatNumber(post.charCount)} chars · design{' '}
                        {item ? item.slug : '—'}
                      </p>
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                        {post.excerpt || post.body}
                      </p>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          <DialogFooter className="flex-wrap items-center gap-2">
            <span className="mr-auto font-mono text-[11px] text-muted-foreground">
              {run.slack.deliveredAt
                ? `Delivered ${formatTime(run.slack.deliveredAt)} UTC`
                : 'Not delivered yet'}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => triggerSequentialDownloads(packageFiles)}
            >
              <ImageIcon data-icon="inline-start" />
              Download {packageFiles.length} files
            </Button>
            <DialogClose render={<Button size="sm" variant="outline" />}>Close</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="flex items-center justify-between border-t pt-4">
        <p className="font-mono text-[11px] text-muted-foreground">
          {run.postsCreated} posts · {formatDuration(run.durationMs)} elapsed · sample run data
        </p>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={!previousDay}
            onClick={() => changeDate(previousDay?.value ?? null)}
          >
            <ChevronLeft data-icon="inline-start" />
            Previous day
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!nextDay}
            onClick={() => changeDate(nextDay?.value ?? null)}
          >
            Next day
            <ChevronRight data-icon="inline-end" />
          </Button>
        </div>
      </div>
    </div>
  )
}
