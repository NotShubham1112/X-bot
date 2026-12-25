'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bell, ChevronRight, Menu, Search } from 'lucide-react'
import { getPageMeta } from '@/components/app-shell/nav'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

const notifications = [
  {
    id: 'n-1',
    title: 'Post 04 needs a second source',
    detail: 'Fact Checker flagged one benchmark claim during quality review.',
    time: '10:34',
    tone: 'warning' as const,
    href: '/content/post-1225-04',
  },
  {
    id: 'n-2',
    title: '5 PNG previews rendered',
    detail: '1800 px wide, ready for the daily content package.',
    time: '10:30',
    tone: 'success' as const,
    href: '/studio',
  },
  {
    id: 'n-3',
    title: 'Kilo AI Gateway is not connected',
    detail: 'The next scheduled run at 10:00 UTC needs model credentials.',
    time: '09:00',
    tone: 'neutral' as const,
    href: '/integrations',
  },
  {
    id: 'n-4',
    title: 'Slack delivery failed',
    detail: 'run-20261222 returned 403 from the configured channel.',
    time: 'Dec 22',
    tone: 'warning' as const,
    href: '/runs',
  },
]

const toneDot: Record<'warning' | 'success' | 'neutral', string> = {
  warning: 'bg-warning',
  success: 'bg-success',
  neutral: 'bg-muted-foreground/50',
}

export function Topbar({
  onOpenSearch,
  onOpenMobileNav,
  runLabel,
  userEmail,
}: {
  onOpenSearch: () => void
  onOpenMobileNav: () => void
  runLabel: string
  userEmail: string
}) {
  const pathname = usePathname()
  const meta = getPageMeta(pathname)
  const initials = userEmail.split('@')[0].slice(0, 2).toUpperCase()

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-border/60 bg-background/70 px-4 backdrop-blur-xl backdrop-saturate-150 md:px-8">
      <Button
        variant="ghost"
        size="icon-sm"
        className="lg:hidden"
        aria-label="Open navigation"
        onClick={onOpenMobileNav}
      >
        <Menu />
      </Button>

      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
        <span className="hidden text-[14px] text-muted-foreground sm:inline">
          {meta.group}
        </span>
        <ChevronRight
          className="hidden size-3.5 text-muted-foreground/60 sm:inline"
          aria-hidden="true"
        />
        <span className="truncate text-[14px] font-semibold tracking-[-0.01em]" aria-current="page">
          {meta.title}
        </span>
      </nav>

      <div className="ml-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenSearch}
          className="group hidden h-9 w-56 items-center gap-2 rounded-lg bg-secondary/75 px-3 text-left text-[13.5px] text-muted-foreground transition-colors outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/25 md:flex xl:w-72"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate">Search everything…</span>
          <kbd className="rounded-md bg-card px-1.5 py-0.5 font-sans text-[11px] leading-none font-medium text-muted-foreground shadow-control">
            ⌘K
          </kbd>
        </button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="md:hidden"
          aria-label="Open search"
          onClick={onOpenSearch}
        >
          <Search />
        </Button>

        <Button
          variant="ghost"
          size="sm"
          render={<Link href="/studio" />}
          className="hidden gap-1.5 border border-transparent text-[12.5px] lg:inline-flex"
        >
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/50" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          <span className="text-muted-foreground">Daily run</span>
          <span className="font-medium text-foreground">{runLabel}</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Notifications, 4 unread"
            className="relative inline-flex size-9 items-center justify-center rounded-lg outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/25"
          >
            <Bell className="size-4" />
            <span
              className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary ring-2 ring-background"
              aria-hidden="true"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[340px] min-w-[340px] p-0">
            <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
              <span className="text-[15px] font-semibold tracking-[-0.01em]">Notifications</span>
              <span className="text-[11px] font-medium text-muted-foreground">
                Sample data
              </span>
            </div>
            <div className="max-h-80 overflow-y-auto p-1.5">
              {notifications.map((item) => (
                <DropdownMenuItem
                  key={item.id}
                  render={<Link href={item.href} />}
                  className="items-start gap-3 px-2.5 py-2.5"
                >
                  <span
                    className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', toneDot[item.tone])}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-[13px] leading-snug font-medium">{item.title}</span>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {item.time}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                      {item.detail}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
            </div>
            <div className="border-t border-border/60 px-1.5 py-1.5">
              <DropdownMenuItem
                render={<Link href="/dashboard#activity" />}
                className="px-2.5 py-2 text-[13px] font-medium text-primary"
              >
                View activity log
              </DropdownMenuItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Account menu"
            className="ml-0.5 inline-flex items-center gap-2 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25"
          >
            <Avatar className="size-8">
              <AvatarFallback className="bg-primary/12 text-[11.5px] font-semibold text-primary">
                {initials}
              </AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 min-w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2 py-1.5">
                <span className="block text-[13px] font-medium text-foreground">{userEmail.split("@")[0]}</span>
                <span className="block text-xs font-normal text-muted-foreground">{userEmail}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/settings" />}>Settings</DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/memory" />}>Brand memory</DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/integrations" />}>Integrations</DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
