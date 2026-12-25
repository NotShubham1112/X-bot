import type { Metadata } from 'next'
import { Info, Lock } from 'lucide-react'
import { IntegrationsManager } from '@/components/integrations/integrations-manager'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { integrations } from '@/lib/data/integrations'
import { isKiloConfigured } from '@/lib/kilo/gateway'
import { isSupabaseConfigured } from '@/lib/env'
import { getLatestKiloConnectionSuccess } from '@/lib/kilo/usage'
import { requireCurrentUser } from '@/lib/supabase/auth'

export const metadata: Metadata = {
  title: 'Integrations',
  description: 'Connection status and required configuration for Kilo AI Gateway, Supabase, Slack and Vercel Workflows.',
}

export default async function IntegrationsPage() {
  const user = await requireCurrentUser()
  const kiloConfigured = isKiloConfigured()
  const supabaseConfigured = isSupabaseConfigured()
  let latestKiloSuccess: Awaited<ReturnType<typeof getLatestKiloConnectionSuccess>> = null
  let kiloHealthReadFailed = false

  if (kiloConfigured) {
    try {
      latestKiloSuccess = await getLatestKiloConnectionSuccess(user.id)
    } catch {
      kiloHealthReadFailed = true
    }
  }

  const runtimeIntegrations = integrations.map((integration) => {
    if (integration.id === 'kilo') {
      return {
        ...integration,
        status: latestKiloSuccess ? 'configured' as const : kiloConfigured ? 'partial' as const : 'unconfigured' as const,
        lastCheckedAt: latestKiloSuccess?.lastSuccessAt ?? null,
        lastSuccessAt: latestKiloSuccess?.lastSuccessAt ?? null,
        missingConfig: kiloConfigured ? [] : ['KILO_API_KEY'],
        notes: !kiloConfigured
          ? 'Add KILO_API_KEY as a server-side Vercel environment variable. No inference request is sent until the test is run.'
          : kiloHealthReadFailed
            ? 'KILO_API_KEY is present, but persisted connection-test history could not be loaded. Run the test again or inspect Supabase connectivity.'
            : latestKiloSuccess
              ? `Last successful inference test used ${latestKiloSuccess.model} via ${latestKiloSuccess.provider} in ${latestKiloSuccess.latencyMs ?? 'an unreported'} ms. Usage was saved to Supabase.`
              : 'KILO_API_KEY is present server-side. Run the short connectivity test to verify inference and Supabase usage logging.',
      }
    }
    if (integration.id === 'supabase') {
      return {
        ...integration,
        status: supabaseConfigured ? 'configured' as const : 'unconfigured' as const,
        missingConfig: supabaseConfigured ? [] : integration.missingConfig,
        notes: supabaseConfigured
          ? 'Supabase Auth, private database records and the content-assets Storage bucket are connected.'
          : integration.notes,
      }
    }
    return integration
  })
  const connectedCount = runtimeIntegrations.filter((integration) => integration.status === 'configured').length
  const requiredVars = runtimeIntegrations.reduce(
    (sum, integration) => sum + integration.requiredEnv.filter((item) => item.required).length,
    0,
  )
  const missingVars = runtimeIntegrations.reduce((sum, integration) => sum + integration.missingConfig.length, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System · Connections"
        title="Integrations"
        description="Four services power the studio end to end: model routing, storage, delivery and durable execution. This screen reports server configuration without ever reading or displaying secret values."
      />

      <MetricStrip
        columns={4}
        metrics={[
          { label: 'Connected', value: `${connectedCount} of ${runtimeIntegrations.length}`, hint: 'Services verified as active in this deployment' },
          { label: 'Required variables', value: requiredVars, hint: 'Server-side environment variables across all four' },
          { label: 'Still missing', value: missingVars, hint: 'The server refuses to start a run without them' },
          { label: 'Secrets shown', value: '0', hint: 'No credential is stored, displayed or requested in this UI' },
        ]}
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info/5 px-4 py-3 text-xs leading-relaxed text-info">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">Server configuration only. </span>
          Supabase is connected to the live workspace. Kilo has a real, authenticated smoke test
          that runs only when you press Test connection; Slack and Vercel Workflows remain inactive.
          Secret values are never returned to this page.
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

      <IntegrationsManager integrations={runtimeIntegrations} kiloConfigured={kiloConfigured} />

      <p className="border-t pt-4 font-mono text-[11px] text-muted-foreground">
        {runtimeIntegrations.length} integrations · {requiredVars} required variables · {connectedCount} connected
      </p>
    </div>
  )
}
