'use client'

import { Dialog } from '@base-ui/react/dialog'
import { Sidebar } from '@/components/app-shell/sidebar'

export function MobileNavDrawer({
  open,
  onOpenChange,
  userEmail,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userEmail: string
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-foreground/35 transition-opacity duration-200 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-sm" />
        <Dialog.Popup
          aria-modal="true"
          className="fixed top-0 left-0 z-50 flex h-dvh w-[min(88vw,340px)] max-w-full flex-col overflow-hidden bg-sidebar text-sidebar-foreground shadow-pop outline-none transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:-translate-x-full data-starting-style:-translate-x-full"
        >
          <Dialog.Title className="sr-only">Navigation</Dialog.Title>
          <Sidebar
            collapsed={false}
            showToggle={false}
            onNavigate={() => onOpenChange(false)}
            onClose={() => onOpenChange(false)}
            userEmail={userEmail}
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
