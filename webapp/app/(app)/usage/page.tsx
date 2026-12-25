import type { Metadata } from 'next'
import { Info } from 'lucide-react'
import { ChartCard } from '@/components/charts/chart-kit'
import { DailySpendChart, ModelCostChart, TokenMixChart } from '@/components/charts/usage-charts'
import { MetricStrip } from '@/components/shared/metric-strip'
import { PageHeader } from '@/components/shared/page-header'
import { StatusBadge } from '@/components/shared/status-badge'
import { modelUsage } from '@/lib/data/usage'
import { formatCompact, formatNumber, formatUsd } from '@/lib/format'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: 'Model Usage',
  description: 'Token consumption, estimated spend and budget headroom across agents, models and days.',
}

export default function UsagePage() {
  const { byAgent, byModel, daily, limits } = modelUsage
  const maxAgentCost = Math.max(...byAgent.map((row) => row.costUsd))
  const totalRequests = byModel.reduce((sum, row) => sum + row.requests, 0)
  const totalCost = byModel.reduce((sum, row) => sum + row.costUsd, 0)
  const monthPct = Math.round((modelUsage.monthToDateUsd / modelUsage.monthlyBudgetUsd) * 100)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Spend"
        title="Model Usage"
        description={`Requests, tokens and estimated cost per agent and per model for ${modelUsage.monthLabel}, attributed through the Kilo AI Gateway.`}
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info/5 px-4 py-3 text-xs leading-relaxed text-info">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">Sample data. </span>
          Token counts, latency and cost figures are realistic placeholders. Live numbers will come
          from the Kilo AI Gateway usage endpoint once the integration is connected.
        </p>
      </div>

      <MetricStrip
        columns={6}
        metrics={[
          { label: 'Today', value: formatUsd(modelUsage.todayUsd), sub: `of ${formatUsd(modelUsage.dailyBudgetUsd)}`, hint: `${Math.round((modelUsage.todayUsd / modelUsage.dailyBudgetUsd) * 100)}% of the daily cap` },
          { label: 'Month to date', value: formatUsd(modelUsage.monthToDateUsd), sub: `of ${formatUsd(modelUsage.monthlyBudgetUsd)}`, hint: `${monthPct}% of the monthly budget` },
          { label: 'Projected month', value: formatUsd(modelUsage.projectedMonthUsd), hint: 'At the current daily average' },
          { label: 'Requests', value: formatNumber(totalRequests), hint: 'Sample window · all agents' },
          { label: 'Tokens', value: `${((byModel.reduce((s, m) => s + m.inputTokens + m.outputTokens, 0)) / 1_000_000).toFixed(2)}M`, hint: 'Input + output across 5 models' },
          { label: 'Avg per request', value: `$${(totalCost / totalRequests).toFixed(3)}`, hint: 'Estimated, blended across models' },
        ]}
      />

      {/* Budget progress */}
      <section aria-labelledby="budget-heading" className="panel p-4 md:p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="budget-heading" className="text-sm font-semibold">
              Budget progress
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Caps passed to the gateway per environment. A run stops before it exceeds the daily cap.
            </p>
          </div>
          <span className="font-mono text-[11px] text-muted-foreground">
            {modelUsage.monthLabel} · UTC
          </span>
        </div>
        <ul className="mt-4 grid gap-4 md:grid-cols-2">
          {limits.map((limit) => {
            const pct = Math.min(100, Math.round((limit.used / limit.limit) * 100))
            const display = limit.unit === 'USD' ? formatUsd(limit.used) : formatNumber(limit.used)
            const cap = limit.unit === 'USD' ? formatUsd(limit.limit) : `${formatNumber(limit.limit)} ${limit.unit}`
            return (
              <li key={limit.label}>
                <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                  <span className="font-medium">{limit.label}</span>
                  <span className="tabular font-mono text-[11px] text-muted-foreground">
                    {display} / {cap} · {pct}%
                  </span>
                </div>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-label={limit.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                >
                  <div
                    className={cn(
                      'h-full rounded-full',
                      pct >= 85 ? 'bg-warning' : 'bg-primary',
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <ChartCard
          title="Daily expenditure"
          description="Estimated model spend per day across the current month."
          footnote="Dashed line marks the $4.00 daily cap. Two low days are interrupted runs."
        >
          <DailySpendChart data={daily} budget={modelUsage.dailyBudgetUsd} />
        </ChartCard>

        <ChartCard
          title="Estimated cost by model"
          description="Where the monthly spend is concentrated."
          footnote="Prices are estimate-only; billing is owned by the gateway."
        >
          <ModelCostChart data={byModel} />
        </ChartCard>

        <ChartCard
          title="Token mix by model"
          description="Input versus output tokens for each routed model."
          className="xl:col-span-2"
          action={
            <div className="flex shrink-0 flex-col gap-1 font-mono text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px] bg-chart-1" aria-hidden="true" /> Input
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px] bg-chart-3" aria-hidden="true" /> Output
              </span>
            </div>
          }
          footnote="Output tokens cost more per token; the writers carry most of the output volume."
        >
          <TokenMixChart data={byModel} />
        </ChartCard>
      </div>

      {/* Usage by agent */}
      <section aria-labelledby="agents-usage-heading" className="space-y-3">
        <div>
          <h2 id="agents-usage-heading" className="text-sm font-semibold">
            Usage by agent
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Every request is tagged with its agent so cost can be attributed to a stage.
          </p>
        </div>
        <div className="overflow-x-auto panel">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b bg-muted/40">
                {['Agent', 'Model', 'Requests', 'Input tokens', 'Output tokens', 'Est. cost', 'Share'].map(
                  (label) => (
                    <th
                      key={label}
                      scope="col"
                      className={cn(
                        'label-mono px-4 py-2.5 text-[10px] font-medium whitespace-nowrap',
                        label.includes('tokens') || label.includes('cost') || label === 'Requests' || label === 'Share'
                          ? 'text-right'
                          : '',
                      )}
                    >
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {byAgent.map((row) => (
                <tr key={row.agentId} className="border-b last:border-b-0 hover:bg-muted/25">
                  <td className="px-4 py-2.5 text-[13px] font-medium whitespace-nowrap">{row.agentName}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {row.model}
                  </td>
                  <td className="tabular px-4 py-2.5 text-right font-mono text-[11.5px]">
                    {formatNumber(row.requests)}
                  </td>
                  <td className="tabular px-4 py-2.5 text-right font-mono text-[11.5px]">
                    {formatCompact(row.inputTokens)}
                  </td>
                  <td className="tabular px-4 py-2.5 text-right font-mono text-[11.5px]">
                    {formatCompact(row.outputTokens)}
                  </td>
                  <td className="tabular px-4 py-2.5 text-right font-mono text-[11.5px] font-medium">
                    {formatUsd(row.costUsd)}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-2">
                      <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-muted sm:block">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.round((row.costUsd / maxAgentCost) * 100)}%` }}
                        />
                      </div>
                      <span className="tabular w-9 text-right font-mono text-[11px] text-muted-foreground">
                        {Math.round((row.costUsd / totalCost) * 100)}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Model comparison */}
      <section aria-labelledby="model-comparison-heading" className="space-y-3">
        <div>
          <h2 id="model-comparison-heading" className="text-sm font-semibold">
            Model comparison
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Routing targets, volume and average latency. Configured server-side in the gateway.
          </p>
        </div>
        <div className="overflow-x-auto panel">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b bg-muted/40">
                {['Model', 'Provider', 'Requests', 'Input', 'Output', 'Avg latency', 'Est. cost', 'Cost share'].map(
                  (label) => (
                    <th
                      key={label}
                      scope="col"
                      className="label-mono px-4 py-2.5 text-[10px] font-medium whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {byModel.map((row) => (
                <tr key={row.model} className="border-b last:border-b-0 hover:bg-muted/25">
                  <td className="px-4 py-2.5 text-[13px] font-medium whitespace-nowrap">{row.model}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                    {row.provider}
                  </td>
                  <td className="tabular px-4 py-2.5 font-mono text-[11.5px]">{formatNumber(row.requests)}</td>
                  <td className="tabular px-4 py-2.5 font-mono text-[11.5px]">{formatCompact(row.inputTokens)}</td>
                  <td className="tabular px-4 py-2.5 font-mono text-[11.5px]">{formatCompact(row.outputTokens)}</td>
                  <td className="tabular px-4 py-2.5 font-mono text-[11.5px]">{formatNumber(row.avgLatencyMs)} ms</td>
                  <td className="tabular px-4 py-2.5 font-mono text-[11.5px] font-medium">{formatUsd(row.costUsd)}</td>
                  <td className="tabular px-4 py-2.5 font-mono text-[11.5px] text-muted-foreground">
                    {row.share.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <StatusBadge status="unconfigured" label="Sample data" />
        <p className="font-mono text-[11px] text-muted-foreground">
          No gateway requests originate from this front end · no API key is stored or displayed here.
        </p>
      </div>
    </div>
  )
}
