import { cn } from '@/lib/utils'

type Tone = 'success' | 'active' | 'warning' | 'danger' | 'info' | 'neutral'

const TONE_CLASS: Record<Tone, string> = {
  success: 'border-success/20 bg-success/10 text-success',
  active: 'border-primary/25 bg-primary/10 text-primary',
  warning: 'border-warning/20 bg-warning/10 text-warning',
  danger: 'border-destructive/20 bg-destructive/10 text-destructive',
  info: 'border-info/20 bg-info/10 text-info',
  neutral: 'border-border/70 bg-muted text-muted-foreground',
}

const DOT_CLASS: Record<Tone, string> = {
  success: 'bg-success',
  active: 'bg-primary animate-pulse',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-info',
  neutral: 'bg-muted-foreground/60',
}

const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  complete: { label: 'Complete', tone: 'success' },
  completed: { label: 'Completed', tone: 'success' },
  running: { label: 'Running', tone: 'active' },
  queued: { label: 'Queued', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'danger' },
  paused: { label: 'Paused', tone: 'warning' },
  generated: { label: 'Generated', tone: 'success' },
  in_review: { label: 'In review', tone: 'active' },
  needs_attention: { label: 'Needs attention', tone: 'warning' },
  delivered: { label: 'Delivered', tone: 'success' },
  planned: { label: 'Planned', tone: 'neutral' },
  pending: { label: 'Pending', tone: 'neutral' },
  not_scheduled: { label: 'Not scheduled', tone: 'neutral' },
  rendered: { label: 'Rendered', tone: 'success' },
  svg_only: { label: 'SVG only', tone: 'warning' },
  verified: { label: 'Verified', tone: 'success' },
  unverified: { label: 'Unverified', tone: 'warning' },
  disputed: { label: 'Disputed', tone: 'danger' },
  configured: { label: 'Connected', tone: 'success' },
  unconfigured: { label: 'Not connected', tone: 'neutral' },
  partial: { label: 'Partial', tone: 'warning' },
  pass: { label: 'Pass', tone: 'success' },
  warn: { label: 'Warn', tone: 'warning' },
  fail: { label: 'Fail', tone: 'danger' },
  working: { label: 'Working', tone: 'active' },
  idle: { label: 'Idle', tone: 'neutral' },
  attention: { label: 'Attention', tone: 'warning' },
}

export function statusLabel(status: string): string {
  return STATUS_META[status]?.label ?? status
}

export function StatusBadge({
  status,
  label,
  tone,
  className,
}: {
  status: string
  label?: string
  tone?: Tone
  className?: string
}) {
  const meta = STATUS_META[status] ?? { label: status, tone: 'neutral' as Tone }
  const resolvedTone = tone ?? meta.tone
  return (
    <span
      className={cn(
        'inline-flex h-[22px] w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] leading-none font-medium whitespace-nowrap',
        TONE_CLASS[resolvedTone],
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', DOT_CLASS[resolvedTone])} aria-hidden="true" />
      {label ?? meta.label}
    </span>
  )
}
