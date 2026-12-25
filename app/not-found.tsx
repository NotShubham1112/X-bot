import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center bg-background px-6">
      <div className="w-full max-w-md space-y-5">
        <p className="label-mono">Error 404</p>
        <h1 className="text-[34px] leading-[1.12] font-semibold tracking-[-0.024em] text-balance">
          This page isn&apos;t in the studio
        </h1>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          The post, design or page you followed may have been removed from the sample workspace.
          Everything that exists today lives in the Content Library, Design Library or Daily Studio.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard" className={cn(buttonVariants({ size: 'sm' }))}>
            <ArrowLeft data-icon="inline-start" />
            Back to Overview
          </Link>
          <Link href="/content" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
            Open Content Library
          </Link>
        </div>
      </div>
    </main>
  )
}
