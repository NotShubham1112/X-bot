import type { Metadata } from 'next'
import { Info, Lock } from 'lucide-react'
import { IntegrationsManager } from '@/components/integrations/integrations-manager'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { connectedCount, integrations } from '@/lib/data/integrations'

export const metadata: Metadata = {
  title: 'Integrations',
  description: 'Connection status and required configuration for Kilo AI Gateway, Supabase, Slack and Vercel Workflows.',
}

export default function IntegrationsPage() {
  const requiredVars = integrations.reduce(
    (sum, integration) => sum + integration.requiredEnv.filter((item) => item.required).length,
    0,
  )
  const missingVars = integrations.reduce((sum, integration) => sum + integration.missingConfig.length, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System · Connections"
        title="Integrations"
        description="Four services power the studio end to end: model routing, storage, delivery and durable execution. None are connected yet — this screen shows exactly what each one needs before the backend can go live."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Connected', value: `${connectedCount} of ${integrations.length}`, hint: 'Every integration is unconfigured in this environment' },
          { label: 'Required variables', value: requiredVars, hint: 'Server-side environment variables across all four' },
          { label: 'Still missing', value: missingVars, hint: 'The server refuses to start a run without them' },
          { label: 'Secrets shown', value: '0', hint: 'No credential is stored, displayed or requested in this UI' },
        ]}
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info/5 px-4 py-3 text-xs leading-relaxed text-info">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">Unconnected by design. </span>
          Integrations are listed here but not activated. Testing a connection and configuring one are
          front-end placeholders until the server routes exist; nothing on this page makes an
          outbound request or writes a credential.
        </p>
      </div>

      <section aria-labelledby="security-heading" className="flex flex-col gap-3 panel p-4 md:flex-row md:items-start md:gap-6 md:p-5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/50">
          <Lock className="size-4 text-foreground/75" aria-hidden="true" />
        </span>
        <div className="space-y-1.5">
          <h2 id="security-heading" className="text-sm font-semibold">
            How credentials are handled
          </h2>
          <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
            Every key lives in the server environment as an environment variable and is read only by
            server routes and workflow steps. No service-role key or gateway key is imported into a
            client component, returned by an API route, or rendered in this interface. Supabase
            tables will run with Row Level Security enabled; the Slack bot needs only{' '}
            <code className="rounded border bg-muted/60 px-1 py-0.5 font-mono text-[10.5px]">chat:write</code>{' '}
            and{' '}
            <code className="rounded border bg-muted/60 px-1 py-0.5 font-mono text-[10.5px]">files:write</code>.
          </p>
        </div>
      </section>

      <IntegrationsManager integrations={integrations} />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        {integrations.length} integrations · {requiredVars} required variables · 0 connected
      </p>
    </div>
  )
}
