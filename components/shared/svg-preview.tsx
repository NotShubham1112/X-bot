'use client'

import { useEffect, useRef, useState } from 'react'
import { Download, Maximize2, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { DesignArt } from '@/components/shared/design-frame'
import { cn } from '@/lib/utils'

type Format = 'svg' | 'png'
type Backdrop = 'light' | 'dark'

const MIN_ZOOM = 0.5
const MAX_ZOOM = 3
const ZOOM_STEP = 0.25

interface SvgPreviewProps {
  title: string
  svg: string
  svgPath: string
  pngPath: string
  width: number
  height: number
  fileName: string
  className?: string
  stageClassName?: string
}

function PreviewCanvas({
  title,
  svg,
  pngPath,
  width,
  height,
  format,
  backdrop,
  zoom,
  stageClassName,
}: {
  title: string
  svg: string
  pngPath: string
  width: number
  height: number
  format: Format
  backdrop: Backdrop
  zoom: number
  stageClassName?: string
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const element = stageRef.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) setStage({ width: rect.width, height: rect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const padding = 28
  const fitScale =
    stage.width > 0 && stage.height > 0
      ? Math.min(
          Math.max(stage.width - padding * 2, 40) / width,
          Math.max(stage.height - padding * 2, 40) / height,
        )
      : 0
  const boxWidth = fitScale > 0 ? Math.max(24, width * fitScale) * zoom : 0
  const boxHeight = fitScale > 0 ? Math.max(24, height * fitScale) * zoom : 0

  return (
    <div
      ref={stageRef}
      data-backdrop={backdrop}
      className={cn(
        'relative h-full w-full overflow-auto transition-colors',
        backdrop === 'dark' ? 'bg-[#17181a]' : 'bg-muted/70',
        stageClassName,
      )}
    >
      <div className="flex min-h-full min-w-full p-4">
        {fitScale > 0 ? (
          <div
            className="m-auto shrink-0 overflow-hidden rounded-md shadow-[0_1px_2px_rgba(0,0,0,0.06),0_14px_36px_-16px_rgba(0,0,0,0.22)] ring-1 ring-black/5"
            style={{ width: boxWidth, height: boxHeight }}
          >
            {format === 'svg' ? (
              <DesignArt svg={svg} className="h-full w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={pngPath}
                alt={`${title} rendered as PNG`}
                width={width}
                height={height}
                className="block h-full w-full object-contain"
                draggable={false}
              />
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex h-9 items-center rounded-[10px] bg-secondary/80 p-[2px]"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-8 rounded-[8px] px-3 text-[12px] font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25',
            value === option.value
              ? 'bg-card text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function PreviewToolbar({
  format,
  setFormat,
  backdrop,
  setBackdrop,
  zoom,
  setZoom,
  fileName,
  svgPath,
  pngPath,
  onFullscreen,
  fullscreen,
}: {
  format: Format
  setFormat: (format: Format) => void
  backdrop: Backdrop
  setBackdrop: (backdrop: Backdrop) => void
  zoom: number
  setZoom: (updater: (current: number) => number) => void
  fileName: string
  svgPath: string
  pngPath: string
  onFullscreen?: () => void
  fullscreen?: boolean
}) {
  const stepZoom = (direction: 1 | -1) => {
    setZoom((current) => {
      const next = Math.round((current + direction * ZOOM_STEP) * 100) / 100
      return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next))
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <SegmentedControl
        label="Preview format"
        value={format}
        onChange={setFormat}
        options={[
          { value: 'svg', label: 'SVG' },
          { value: 'png', label: 'PNG' },
        ]}
      />
      <SegmentedControl
        label="Preview background"
        value={backdrop}
        onChange={setBackdrop}
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
      />

      <div className="flex h-9 items-center rounded-[10px] border border-[var(--card-border)] bg-card shadow-control">
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-r-none"
          aria-label="Zoom out"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => stepZoom(-1)}
        >
          <Minus />
        </Button>
        <span className="tabular w-12 text-center text-[12px] text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-l-none"
          aria-label="Zoom in"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => stepZoom(1)}
        >
          <Plus />
        </Button>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Reset zoom to fit"
        title="Reset zoom"
        onClick={() => setZoom(() => 1)}
      >
        <RotateCcw />
      </Button>

      <div className="ml-auto flex items-center gap-1.5">
        <a
          href={svgPath}
          download={`${fileName}.svg`}
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
        >
          <Download />
          SVG
        </a>
        <a
          href={pngPath}
          download={`${fileName}.png`}
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
        >
          <Download />
          PNG
        </a>
        {onFullscreen ? (
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={fullscreen ? 'Exit fullscreen preview' : 'Open fullscreen preview'}
            title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={onFullscreen}
          >
            <Maximize2 />
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export function SvgPreview({
  title,
  svg,
  svgPath,
  pngPath,
  width,
  height,
  fileName,
  className,
  stageClassName = 'h-[380px] md:h-[460px]',
}: SvgPreviewProps) {
  const [format, setFormat] = useState<Format>('svg')
  const [backdrop, setBackdrop] = useState<Backdrop>('light')
  const [zoom, setZoom] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [fullscreenZoom, setFullscreenZoom] = useState(1)

  return (
    <div className={cn('space-y-3', className)}>
      <PreviewToolbar
        format={format}
        setFormat={setFormat}
        backdrop={backdrop}
        setBackdrop={setBackdrop}
        zoom={zoom}
        setZoom={setZoom}
        fileName={fileName}
        svgPath={svgPath}
        pngPath={pngPath}
        onFullscreen={() => {
          setFullscreenZoom(1)
          setFullscreen(true)
        }}
      />
      <div
        className={cn(
          'overflow-hidden rounded-2xl border border-[var(--card-border)] shadow-card',
          stageClassName,
        )}
      >
        <PreviewCanvas
          title={title}
          svg={svg}
          pngPath={pngPath}
          width={width}
          height={height}
          format={format}
          backdrop={backdrop}
          zoom={zoom}
        />
      </div>
      <p className="text-[11.5px] text-muted-foreground">
        {width} × {height} px · viewBox preserved · {format.toUpperCase()} preview · zoom{' '}
        {Math.round(zoom * 100)}%
      </p>

      <Dialog open={fullscreen} onOpenChange={setFullscreen}>
        <DialogContent
          showCloseButton={false}
          className="flex h-[94svh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[96vw]"
        >
          <DialogTitle className="sr-only">{title} — fullscreen preview</DialogTitle>
          <div className="flex h-full min-h-0 w-full flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-4 py-3">
              <PreviewToolbar
                format={format}
                setFormat={setFormat}
                backdrop={backdrop}
                setBackdrop={setBackdrop}
                zoom={fullscreenZoom}
                setZoom={setFullscreenZoom}
                fileName={fileName}
                svgPath={svgPath}
                pngPath={pngPath}
              />
              <DialogClose
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Close fullscreen preview"
                    className="ml-auto"
                  />
                }
              >
                <X />
              </DialogClose>
            </div>
            <div className="min-h-0 min-w-0 flex-1">
              <PreviewCanvas
                title={title}
                svg={svg}
                pngPath={pngPath}
                width={width}
                height={height}
                format={format}
                backdrop={backdrop}
                zoom={fullscreenZoom}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
