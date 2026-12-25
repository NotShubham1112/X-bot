import type { Metadata } from 'next'
import Link from 'next/link'
import { SettingsForm } from '@/components/settings/settings-form'
import { PageHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { integrations } from '@/lib/data/integrations'

export const metadata: Metadata = {
  title: 'Settings',
  description: 'Workspace identity, operating window, quality gates and automation behaviour.',
}

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System · Configuration"
        title="Settings"
        description="Operating schedule, quality gates and automation rules for the daily content workflow. Account, billing and credential management live in the integrations panel."
      />

      <SettingsForm />

      <section aria-labelledby="connection-summary" className="panel">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 md:px-5">
          <div>
            <h2 id="connection-summary" className="text-sm font-semibold">
              Connected services
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              None of the four backend services are connected in this environment yet.
            </p>
          </div>
          <Link
            href="/integrations"
            className="font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Manage integrations →
          </Link>
        </div>
        <ul className="divide-y">
          {integrations.map((integration) => (
            <li key={integration.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 md:px-5">
              <div>
                <p className="text-[13px] font-medium">{integration.name}</p>
                <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                  {integration.missingConfig.length} variables missing · {integration.category}
                </p>
              </div>
              <StatusBadge status={integration.status} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
