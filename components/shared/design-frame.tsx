import { cn } from '@/lib/utils'

/**
 * Renders a sanitized SVG asset inline so it picks up the app's type face and
 * scales crisply. Assets arrive already sanitized from lib/svg.ts.
 */
export function DesignArt({
  svg,
  ratio,
  className,
}: {
  svg: string
  ratio?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden bg-card [&>svg]:block [&>svg]:h-full [&>svg]:w-full',
        className,
      )}
      style={ratio ? { aspectRatio: ratio.replace(':', ' / ') } : undefined}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
