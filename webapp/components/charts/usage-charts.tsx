'use client'

import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CHART_COLORS, axisTick, tooltipProps } from '@/components/charts/chart-kit'

export function DailySpendChart({
  data,
  budget,
}: {
  data: { date: string; costUsd: number }[]
  budget: number
}) {
  const chartData = data.map((point) => ({
    ...point,
    label: point.date.slice(5).replace('-', '/'),
  }))

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={chartData} margin={{ top: 12, right: 8, left: -14, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis
          dataKey="label"
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          interval={4}
        />
        <YAxis
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(value: number) => `$${value.toFixed(0)}`}
        />
        <Tooltip
          {...tooltipProps}
          cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
          formatter={(value) => [`$${Number(value).toFixed(2)}`, 'Spend']}
        />
        <ReferenceLine
          y={budget}
          stroke={CHART_COLORS.sand}
          strokeDasharray="4 4"
          label={{
            value: `daily cap $${budget.toFixed(2)}`,
            position: 'insideTopRight',
            fill: 'var(--muted-foreground)',
            fontSize: 10,
            fontFamily: 'var(--font-mono)',
          }}
        />
        <Bar dataKey="costUsd" fill={CHART_COLORS.primary} radius={[2, 2, 0, 0]} maxBarSize={14} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function ModelCostChart({
  data,
}: {
  data: { model: string; costUsd: number; requests: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 28, left: 8, bottom: 0 }}
      >
        <CartesianGrid stroke="var(--border)" horizontal={false} />
        <XAxis
          type="number"
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          tickFormatter={(value: number) => `$${value}`}
        />
        <YAxis
          type="category"
          dataKey="model"
          tick={{ ...axisTick, fontSize: 11 }}
          tickLine={false}
          axisLine={false}
          width={132}
        />
        <Tooltip
          {...tooltipProps}
          cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
          formatter={(value, _name, entry) => [
            `$${Number(value).toFixed(2)} · ${(entry.payload as { requests?: number } | undefined)?.requests ?? 0} requests`,
            'Estimated cost',
          ]}
        />
        <Bar dataKey="costUsd" fill={CHART_COLORS.ink} radius={[0, 3, 3, 0]} barSize={16} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function TokenMixChart({
  data,
}: {
  data: { model: string; inputTokens: number; outputTokens: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis
          dataKey="model"
          tick={{ ...axisTick, fontSize: 10 }}
          tickLine={false}
          axisLine={false}
          interval={0}
          tickFormatter={(value: string) => value.replace('Claude ', '').replace('Gemini ', 'Gem. ')}
        />
        <YAxis
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={48}
          tickFormatter={(value: number) => `${Math.round(value / 1000)}k`}
        />
        <Tooltip
          {...tooltipProps}
          cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
          formatter={(value, name) => [
            `${Number(value).toLocaleString('en-US')} tokens`,
            name === 'inputTokens' ? 'Input' : 'Output',
          ]}
        />
        <Bar dataKey="inputTokens" stackId="tokens" fill={CHART_COLORS.primary} barSize={22} />
        <Bar
          dataKey="outputTokens"
          stackId="tokens"
          fill={CHART_COLORS.sand}
          radius={[3, 3, 0, 0]}
          barSize={22}
        />
      </BarChart>
    </ResponsiveContainer>
  )
}
