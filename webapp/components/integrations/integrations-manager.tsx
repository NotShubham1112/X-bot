'use client'

import { useState } from 'react'
import {
  CheckCircle2,
  CircleAlert,
  Cpu,
  Database,
  ExternalLink,
  LoaderCircle,
  Lock,
  MessageCircle,
  ShieldCheck,
  Workflow,
  X,
} from 'lucide-react'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDateTime } from '@/lib/format'
import { testKiloGatewayAction } from '@/app/actions/integrations'
import type { Integration, IntegrationKey } from '@/lib/types'

const ICONS: Record<IntegrationKey, React.ComponentType<{ className?: string }>> = {
  kilo: Cpu,
  supabase: Database,
  slack: MessageCircle,
  workflows: Workflow,
}

type TestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'done'; ok: boolean; message: string; checkedAt?: string }

export function IntegrationsManager({ integrations, kiloConfigured }: { integrations: Integration[]; kiloConfigured: boolean }) {
  const [tests, setTests] = useState<Record<string, TestState>>({})
  const [configTarget, setConfigTarget] = useState<Integration | null>(null)

  const testConnection = async (integration: Integration) => {
    setTests((current) => ({ ...current, [integration.id]: { status: 'testing' } }))

    if (integration.id !== 'kilo') {
      setTests((current) => ({
        ...current,
        [integration.id]: {
          status: 'done',
          ok: false,
          message: 'A live connection test is not implemented for this service yet. No outbound request was sent.',
        },
      }))
      return
    }

    try {
      const result = await testKiloGatewayAction()
      setTests((current) => ({
        ...current,
        [integration.id]: {
          status: 'done',
          ok: result.success,
          checkedAt: result.success ? result.checkedAt : undefined,
          message: result.success
            ? `Kilo responded with ${result.model} in ${result.latencyMs} ms · ${result.inputTokens + result.outputTokens} tokens · ${result.costUsd == null ? 'cost not returned' : `$${result.costUsd.toFixed(6)}`}. Usage record saved to Supabase.`
            : result.message,
        },
      }))
    } catch {
      setTests((current) => ({
        ...current,
        [integration.id]: {
          status: 'done',
          ok: false,
          message: 'The test action could not be completed. No successful connection was recorded.',
        },
      }))
    }
  }

  return (
    <>
      <ul className="space-y-4">
        {integrations.map((integration) => {
          const Icon = ICONS[integration.id]
          const test = tests[integration.id] ?? { status: 'idle' as const }
          const required = integration.requiredEnv.filter((item) => item.required)
          const missingRequired = integration.requiredEnv.filter(
            (item) => item.required && integration.missingConfig.includes(item.name),
          )
          const localSuccessAt = test.status === 'done' && test.ok ? test.checkedAt : null
          const lastSuccessAt = localSuccessAt ?? integration.lastSuccessAt
          const latestTestFailed = integration.id === 'kilo' && test.status === 'done' && !test.ok
          const connectionStatus =
            integration.id === 'kilo' && latestTestFailed
              ? 'partial'
              : integration.id === 'kilo' && lastSuccessAt
                ? 'configured'
                : integration.status
          return (
            <li
              key={integration.id}
              className="overflow-hidden panel"
              aria-labelledby={`integration-${integration.id}`}
            >
              <div className="flex flex-col gap-4 p-4 md:p-5">
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-lg border bg-muted/50"
                  >
                    <Icon className="size-4.5 text-foreground/75" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 id={`integration-${integration.id}`} className="text-[15px] font-semibold tracking-tight">
                        {integration.name}
                      </h2>
                      <StatusBadge status={connectionStatus} label={latestTestFailed ? 'Test failed' : undefined} />
                    </div>
                    <p className="mt-0.5 font-mono text-[10.5px] tracking-wide text-muted-foreground uppercase">
                      {integration.category}
                    </p>
                  </div>
                  <div className="hidden shrink-0 items-center gap-2 sm:flex">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => testConnection(integration)}
                      disabled={test.status === 'testing' || (integration.id === 'kilo' && !kiloConfigured)}
                    >
                      {test.status === 'testing' ? (
                        <LoaderCircle className="animate-spin" data-icon="inline-start" />
                      ) : (
                        <ShieldCheck data-icon="inline-start" />
                      )}
                      {test.status === 'testing' ? 'Testing…' : 'Test connection'}
                    </Button>
                    <Button size="sm" onClick={() => setConfigTarget(integration)}>
                      Configure
                    </Button>
                  </div>
                </div>

                <p className="max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
                  {integration.description}
                </p>

                <dl className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2 xl:grid-cols-4">
                  <div className="bg-card px-3 py-2.5">
                    <dt className="label-mono text-[9.5px]">Connection status</dt>
                    <dd className="mt-1 text-[12.5px] font-medium">{connectionStatus === 'configured' ? 'Connected' : latestTestFailed ? 'Credentials present · latest test failed' : connectionStatus === 'partial' ? 'Credentials present · test pending' : 'Not connected'}</dd>
                  </div>
                  <div className="bg-card px-3 py-2.5">
                    <dt className="label-mono text-[9.5px]">Configuration</dt>
                    <dd className="mt-1 text-[12.5px] font-medium">
                      {missingRequired.length} of {required.length} required variables missing
                    </dd>
                  </div>
                  <div className="bg-card px-3 py-2.5">
                    <dt className="label-mono text-[9.5px]">Last successful connection</dt>
                    <dd className="mt-1 font-mono text-[11.5px] text-muted-foreground">
                      {lastSuccessAt ? formatDateTime(lastSuccessAt) : 'Never'}
                    </dd>
                  </div>
                  <div className="bg-card px-3 py-2.5">
                    <dt className="label-mono text-[9.5px]">Used by</dt>
                    <dd className="mt-1 text-[12px] text-muted-foreground">{integration.usedBy.join(' · ')}</dd>
                  </div>
                </dl>

                <div className="flex flex-col gap-2">
                  <p className="label-mono text-[10px]">Missing configuration</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {integration.missingConfig.map((name) => (
                      <li
                        key={name}
                        className="inline-flex items-center gap-1.5 rounded-md border border-warning/30 bg-warning/10 px-2 py-1 font-mono text-[11px] text-warning"
                      >
                        <X className="size-3" aria-hidden="true" />
                        {name}
                      </li>
                    ))}
                  </ul>
                  {integration.missingConfig.length === 0 ? (
                    <p className="text-xs text-muted-foreground">All required environment variables are present.</p>
                  ) : null}
                  <p className="text-xs leading-relaxed text-muted-foreground">{integration.notes}</p>
                </div>

                {test.status === 'done' ? (
                  <p
                    role="status"
                    className={
                      test.ok
                        ? 'flex items-start gap-2 rounded-lg border border-primary/25 bg-accent px-3 py-2.5 text-xs leading-relaxed text-accent-foreground'
                        : 'flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2.5 text-xs leading-relaxed text-warning'
                    }
                  >
                    {test.ok ? (
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{test.message}</span>
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 sm:hidden">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => testConnection(integration)}
                    disabled={test.status === 'testing' || (integration.id === 'kilo' && !kiloConfigured)}
                  >
                    <ShieldCheck data-icon="inline-start" />
                    Test connection
                  </Button>
                  <Button size="sm" onClick={() => setConfigTarget(integration)}>
                    Configure
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-4 py-2.5 md:px-5">
                <p className="font-mono text-[10.5px] text-muted-foreground">
                  {integration.requiredEnv.length} environment variable
                  {integration.requiredEnv.length === 1 ? '' : 's'} required · read server-side only
                </p>
                <a
                  href={integration.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[10.5px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Integration docs
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              </div>
            </li>
          )
        })}
      </ul>

      {/* Configuration dialog — placeholder form, no secrets collected */}
      <Dialog open={configTarget != null} onOpenChange={(open) => !open && setConfigTarget(null)}>
        <DialogContent className="max-h-[88svh] overflow-y-auto sm:max-w-lg">
          {configTarget ? (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <DialogTitle>Configure {configTarget.name}</DialogTitle>
                  <StatusBadge status={configTarget.status} />
                </div>
                <DialogDescription>
                  Required variables are listed by name. Values are read on the server from the
                  project environment and are never entered, displayed or stored in the browser.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                {configTarget.requiredEnv.map((variable) => (
                  <div key={variable.name} className="space-y-1.5">
                    <label
                      htmlFor={`env-${variable.name}`}
                      className="flex items-center gap-1.5 font-mono text-[11.5px] font-medium"
                    >
                      {variable.name}
                      {variable.required ? (
                        <span className="text-destructive" aria-label="required">
                          *
                        </span>
                      ) : (
                        <span className="font-normal text-muted-foreground">optional</span>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        id={`env-${variable.name}`}
                        type="password"
                        disabled
                        autoComplete="off"
                        placeholder="Configured server-side — not editable here"
                        aria-describedby={`env-help-${variable.name}`}
                        className="h-9 w-full rounded-lg border bg-muted/40 pr-9 pl-3 font-mono text-[12px] text-muted-foreground placeholder:text-muted-foreground/80 disabled:cursor-not-allowed disabled:opacity-80"
                      />
                      <Lock
                        className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                    <p id={`env-help-${variable.name}`} className="text-xs leading-relaxed text-muted-foreground">
                      {variable.description}
                    </p>
                  </div>
                ))}
              </div>

              <p className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  This form is a placeholder. Add these variables to the project&apos;s environment
                  configuration; server-side handling will be implemented with the integration. No
                  credential can be saved from this screen.
                </span>
              </p>

              <DialogFooter showCloseButton>
                <Button disabled>Save configuration</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
