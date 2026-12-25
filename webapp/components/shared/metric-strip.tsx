import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface Metric {
  label: string
  value: ReactNode
  sub?: ReactNode
  hint?: string
}

export function MetricStrip({
  metrics,
  columns = 3,
  className,
}: {
  metrics: Metric[]
  columns?: 2 | 3 | 4 | 6
  className?: string
}) {
  const cols =
    columns === 6
      ? 'grid-cols-2 md:grid-cols-3 xl:grid-cols-6'
      : columns === 4
        ? 'grid-cols-2 xl:grid-cols-4'
        : columns === 3
          ? 'grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-2'

  return (
    <dl
      className={cn(
        'grid gap-px overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card-border)] shadow-card',
        cols,
        className,
      )}
    >
      {metrics.map((metric) => (
        <div key={metric.label} className="flex flex-col gap-1.5 bg-card px-4 py-4">
          <dt className="label-mono">{metric.label}</dt>
          <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="tabular text-[24px] leading-none font-semibold tracking-[-0.024em] md:text-[26px]">
              {metric.value}
            </span>
            {metric.sub ? (
              <span className="min-w-0 text-xs text-muted-foreground">{metric.sub}</span>
            ) : null}
          </dd>
          {metric.hint ? (
            <p className="text-xs leading-snug text-muted-foreground">{metric.hint}</p>
          ) : null}
        </div>
      ))}
    </dl>
  )
}
