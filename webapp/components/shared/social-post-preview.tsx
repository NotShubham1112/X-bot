import { BadgeCheck, Bookmark, Ellipsis, Heart, MessageCircle, Repeat2, Share } from 'lucide-react'
import { DesignArt } from '@/components/shared/design-frame'
import { cn } from '@/lib/utils'

export function SocialPostPreview({
  title,
  body,
  graphicSvg,
  graphicAlt,
  className,
}: {
  title?: string
  body: string
  graphicSvg?: string
  graphicAlt?: string
  className?: string
}) {
  const paragraphs = body.split(/\n\n+/).filter(Boolean)

  return (
    <figure className={cn('overflow-hidden panel', className)}>
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-foreground text-[12px] font-semibold text-background"
          >
            CS
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[14px] leading-tight">
              <span className="font-semibold">Content Studio</span>
              <BadgeCheck className="size-4 text-primary" aria-label="Verified account" />
              <span className="text-muted-foreground">@contentstudio</span>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span className="text-muted-foreground">2h</span>
              <Ellipsis className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />
            </div>
            {title ? (
              <p className="mt-2 text-[15px] leading-snug font-semibold text-balance">{title}</p>
            ) : null}
          </div>
        </div>

        <div className="mt-2.5 space-y-3 pl-[52px] text-[14.5px] leading-relaxed text-pretty">
          {paragraphs.length > 0 ? (
            paragraphs.map((paragraph, index) => (
              <p key={index} className="whitespace-pre-line">
                {paragraph}
              </p>
            ))
          ) : (
            <p className="text-muted-foreground italic">Nothing to preview yet.</p>
          )}
        </div>

        {graphicSvg ? (
          <div className="mt-3 pl-[52px]">
            <div className="overflow-hidden rounded-2xl border border-[var(--card-border)] shadow-card">
              <DesignArt svg={graphicSvg} className="h-auto w-full" />
              <span className="sr-only">{graphicAlt ?? 'Attached graphic'}</span>
            </div>
          </div>
        ) : null}

        <div className="mt-3.5 flex items-center gap-7 pl-[52px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 text-[12.5px]">
            <MessageCircle className="size-4" aria-hidden="true" />
            <span className="tabular font-mono text-[11px]">12</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12.5px]">
            <Repeat2 className="size-4" aria-hidden="true" />
            <span className="tabular font-mono text-[11px]">8</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12.5px]">
            <Heart className="size-4" aria-hidden="true" />
            <span className="tabular font-mono text-[11px]">41</span>
          </span>
          <span className="ml-auto inline-flex items-center gap-4">
            <Bookmark className="size-4" aria-hidden="true" />
            <Share className="size-4" aria-hidden="true" />
          </span>
        </div>
      </div>
      <figcaption className="border-t bg-muted/40 px-4 py-2 font-mono text-[10.5px] text-muted-foreground">
        Social preview only · sample engagement · not connected to X, publishing is not available
      </figcaption>
    </figure>
  )
}
