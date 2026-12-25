'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  ChevronsUpDown,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  UserRound,
  X,
} from 'lucide-react'
import { navGroups } from '@/components/app-shell/nav'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { signOutAction } from '@/app/actions/auth'

export function StudioMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-6 shrink-0 grid-cols-2 gap-[2px] rounded-[6px] bg-foreground p-[3px]',
        className,
      )}
    >
      <span className="rounded-[1px] bg-background" />
      <span className="rounded-[1px] bg-primary" />
      <span className="rounded-[1px] bg-primary" />
      <span className="rounded-[1px] bg-background" />
    </span>
  )
}

function NavLink({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: { label: string; href: string; icon: React.ComponentType<{ className?: string }> }
  active: boolean
  collapsed: boolean
  onNavigate?: () => void
}) {
  const Icon = item.icon
  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex h-9 items-center gap-2.5 rounded-[10px] text-[14px] tracking-[-0.01em] transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30',
        collapsed ? 'mx-auto w-10 justify-center px-0' : 'px-3',
        active
          ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
          : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/55 hover:text-sidebar-foreground',
      )}
    >
      <Icon
        className={cn(
          'size-4 shrink-0',
          active ? 'text-primary' : 'text-muted-foreground group-hover:text-sidebar-foreground',
        )}
      />
      {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
    </Link>
  )

  if (!collapsed) return link

  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipContent side="right" sideOffset={8}>
        {item.label}
      </TooltipContent>
    </Tooltip>
  )
}

export function Sidebar({
  collapsed,
  onToggle,
  onNavigate,
  onClose,
  showToggle = true,
  userEmail,
}: {
  collapsed: boolean
  onToggle?: () => void
  onNavigate?: () => void
  onClose?: () => void
  showToggle?: boolean
  userEmail: string
}) {
  const initials = userEmail.split('@')[0].slice(0, 2).toUpperCase()
  const pathname = usePathname()
  const inDrawer = Boolean(onClose)

  return (
    <div
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground',
        inDrawer
          ? 'w-full'
          : cn(
              'transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
              collapsed ? 'w-[68px]' : 'w-[252px]',
            ),
      )}
    >
      <div
        className={cn(
          'flex h-16 shrink-0 items-center gap-2',
          collapsed ? 'justify-center px-0' : 'px-4',
        )}
      >
        <Link
          href="/dashboard"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          onClick={onNavigate}
        >
          <StudioMark />
          {!collapsed ? (
            <span className="flex min-w-0 flex-col leading-none">
              <span className="truncate text-[15px] font-semibold tracking-[-0.02em]">
                Content Studio
              </span>
              <span className="mt-1 truncate text-[11px] font-medium text-muted-foreground">
                Content OS
              </span>
            </span>
          ) : (
            <span className="sr-only">Content Studio</span>
          )}
        </Link>
        {onClose && !collapsed ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="-mr-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-sidebar-accent/55 hover:text-sidebar-foreground focus-visible:ring-[3px] focus-visible:ring-ring/30"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <nav
        aria-label="Primary"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-2"
      >
        {navGroups.map((group) => (
          <div key={group.label} className="pb-4 last:pb-0">
            {collapsed ? (
              <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" aria-hidden="true" />
            ) : (
              <p className="label-mono px-3 pb-1.5 text-[11px]">{group.label}</p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`)
                return (
                  <li key={item.href}>
                    <NavLink
                      item={item}
                      active={active}
                      collapsed={collapsed}
                      onNavigate={onNavigate}
                    />
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-sidebar-border p-2">
        {showToggle && onToggle ? (
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn(
              'mb-1 flex h-9 w-full items-center gap-2.5 rounded-[10px] text-[14px] text-muted-foreground transition-colors outline-none hover:bg-sidebar-accent/55 hover:text-sidebar-foreground focus-visible:ring-[3px] focus-visible:ring-ring/30',
              collapsed ? 'justify-center px-0' : 'px-3',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" />
            ) : (
              <>
                <PanelLeftClose className="size-4" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Account menu"
            className={cn(
              'flex w-full items-center gap-2.5 rounded-[10px] p-1.5 text-left outline-none hover:bg-sidebar-accent/55 focus-visible:ring-[3px] focus-visible:ring-ring/30',
              collapsed && 'justify-center p-1',
            )}
          >
            <Avatar className="size-8 shrink-0">
              <AvatarFallback className="bg-primary/12 text-[11.5px] font-semibold text-primary">
                {initials}
              </AvatarFallback>
            </Avatar>
            {!collapsed ? (
              <>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-[13px] font-medium">{userEmail.split("@")[0]}</span>
                  <span className="truncate text-[11px] text-muted-foreground">{userEmail}</span>
                </span>
                <ChevronsUpDown className="size-3.5 text-muted-foreground" />
              </>
            ) : null}
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-60 min-w-60">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2 py-1.5">
                <span className="block text-[13px] font-medium text-foreground">{userEmail.split("@")[0]}</span>
                <span className="block text-xs font-normal text-muted-foreground">{userEmail}</span>
              </DropdownMenuLabel>
              <DropdownMenuItem disabled>
                <UserRound />
                Profile
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/settings" />}>
                <Settings />
                Settings
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <form action={signOutAction} className="mt-1">
          <button
            type="submit"
            title="Sign out"
            className={cn(
              'flex h-9 w-full items-center gap-2.5 rounded-[10px] text-[13px] text-muted-foreground transition-colors outline-none hover:bg-sidebar-accent/55 hover:text-sidebar-foreground focus-visible:ring-[3px] focus-visible:ring-ring/30',
              collapsed ? 'justify-center px-0' : 'px-3',
            )}
          >
            <LogOut className="size-4 shrink-0" />
            {!collapsed ? <span>Sign out</span> : <span className="sr-only">Sign out</span>}
          </button>
        </form>
        {collapsed ? (
          <p className="sr-only">Signed in as {userEmail}</p>
        ) : (
          <p className="mt-1.5 px-2 text-[11px] leading-relaxed text-muted-foreground">
            Private workspace · owner access
          </p>
        )}
      </div>
    </div>
  )
}
