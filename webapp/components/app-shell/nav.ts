import {
  Bot,
  BookOpen,
  CalendarDays,
  ChartColumn,
  FileSearch,
  Frame,
  Gauge,
  LayoutDashboard,
  Library,
  PenLine,
  Plug,
  Settings,
  Workflow,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  label: string
  href: string
  icon: LucideIcon
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
      { label: 'Daily Studio', href: '/studio', icon: PenLine },
      { label: 'Content Library', href: '/content', icon: Library },
      { label: 'Design Library', href: '/designs', icon: Frame },
      { label: 'Research Library', href: '/research', icon: FileSearch },
      { label: 'Calendar', href: '/calendar', icon: CalendarDays },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { label: 'AI Agents', href: '/agents', icon: Bot },
      { label: 'Workflow Runs', href: '/runs', icon: Workflow },
      { label: 'Analytics', href: '/analytics', icon: ChartColumn },
      { label: 'Model Usage', href: '/usage', icon: Gauge },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Integrations', href: '/integrations', icon: Plug },
      { label: 'Brand Memory', href: '/memory', icon: BookOpen },
      { label: 'Settings', href: '/settings', icon: Settings },
    ],
  },
]

export function getPageMeta(pathname: string): { group: string; title: string } {
  for (const group of navGroups) {
    for (const item of group.items) {
      if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
        if (item.href === '/content' && pathname !== '/content') {
          return { group: group.label, title: 'Content detail' }
        }
        if (item.href === '/designs' && pathname !== '/designs') {
          return { group: group.label, title: 'Design preview' }
        }
        return { group: group.label, title: item.label }
      }
    }
  }
  return { group: 'Workspace', title: 'Overview' }
}
