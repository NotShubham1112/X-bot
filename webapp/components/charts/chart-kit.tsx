'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const CHART_COLORS = {
  primary: 'var(--chart-1)',
  ink: 'var(--chart-2)',
  sand: 'var(--chart-3)',
  slate: 'var(--chart-4)',
  mist: 'var(--chart-5)',
  grid: 'var(--border)',
} as const

export const tooltipProps = {
  contentStyle: {
    backgroundColor: 'var(--popover)',
    border: '1px solid var(--card-border)',
    borderRadius: '12px',
    boxShadow: '0 16px 40px -12px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.06)',
    fontSize: '12.5px',
    color: 'var(--popover-foreground)',
    padding: '10px 12px',
  },
  labelStyle: {
    color: 'var(--muted-foreground)',
    fontFamily: 'var(--font-sans)',
    fontSize: '11px',
    fontWeight: 600,
    marginBottom: '4px',
  },
  itemStyle: {
    color: 'var(--popover-foreground)',
    fontSize: '12.5px',
    padding: '1px 0',
  },
  cursor: { fill: 'var(--muted)', opacity: 0.6 },
} as const

export const axisTick = {
  fill: 'var(--muted-foreground)',
  fontSize: 11,
  fontFamily: 'var(--font-sans)',
} as const

export function ChartCard({
  title,
  description,
  action,
  children,
  className,
  footnote,
}: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
  footnote?: string
}) {
  return (
    <figure className={cn('panel flex flex-col', className)}>
      <figcaption className="flex items-start justify-between gap-3 px-5 pt-5 pb-2">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h3>
          {description ? (
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action}
      </figcaption>
      <div className="min-h-0 flex-1 px-2 pt-1 pb-3">{children}</div>
      {footnote ? (
        <p className="border-t border-border/60 px-5 py-3 text-[11.5px] text-muted-foreground">
          {footnote}
        </p>
      ) : null}
    </figure>
  )
}
