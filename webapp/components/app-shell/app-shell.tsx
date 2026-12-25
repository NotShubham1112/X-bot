'use client'

import { useEffect, useState } from 'react'
import { CommandMenu, type SearchItem } from '@/components/app-shell/command-menu'
import { MobileNavDrawer } from '@/components/app-shell/mobile-nav'
import { Sidebar } from '@/components/app-shell/sidebar'
import { Topbar } from '@/components/app-shell/topbar'

export function AppShell({
  children,
  searchItems,
  runLabel,
  userEmail,
}: {
  children: React.ReactNode
  searchItems: SearchItem[]
  runLabel: string
  userEmail: string
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)')
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileNavOpen(false)
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  return (
    <div className="flex min-h-svh bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3.5 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-pop"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-svh shrink-0 lg:block">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} userEmail={userEmail} />
      </aside>

      <MobileNavDrawer open={mobileNavOpen} onOpenChange={setMobileNavOpen} userEmail={userEmail} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          onOpenSearch={() => setSearchOpen(true)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          runLabel={runLabel}
          userEmail={userEmail}
        />
        <main id="main" className="flex-1 px-4 py-6 md:px-9 md:py-9">
          <div className="mx-auto w-full max-w-[1320px]">
            <div className="mb-5 rounded-xl border border-border/70 bg-card/70 px-4 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground">Prototype data boundary. </span>
              Supabase authentication, Content Library records and Brand Memory persistence are connected. Agent runs, research, analytics, integrations, scheduling and Slack delivery still contain demo data and are not operational.
            </div>
            {children}
          </div>
        </main>
      </div>

      <CommandMenu open={searchOpen} onOpenChange={setSearchOpen} items={searchItems} />
    </div>
  )
}
