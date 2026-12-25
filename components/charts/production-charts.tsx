'use client'

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CHART_COLORS, axisTick, tooltipProps } from '@/components/charts/chart-kit'

const GRID = { stroke: 'var(--border)', strokeDasharray: '0', vertical: false } as const

export function PostsOverTimeChart({
  data,
}: {
  data: { date: string; posts: number; quality: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="posts-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART_COLORS.primary} stopOpacity={0.28} />
            <stop offset="100%" stopColor={CHART_COLORS.primary} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} interval={1} />
        <YAxis
          domain={[0, 6]}
          ticks={[0, 2, 4, 6]}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
        />
        <Tooltip {...tooltipProps} formatter={(value) => [`${Number(value)} posts`, 'Generated']} />
        <Area
          type="monotone"
          dataKey="posts"
          stroke={CHART_COLORS.primary}
          strokeWidth={2}
          fill="url(#posts-fill)"
          activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)' }}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function CategoryChart({ data }: { data: { category: string; posts: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 24, left: 8, bottom: 0 }}
      >
        <CartesianGrid stroke="var(--border)" horizontal={false} />
        <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
        <YAxis
          type="category"
          dataKey="category"
          tick={{ ...axisTick, fontSize: 11 }}
          tickLine={false}
          axisLine={false}
          width={128}
        />
        <Tooltip {...tooltipProps} cursor={{ fill: 'var(--muted)', opacity: 0.5 }} formatter={(value) => [`${Number(value)} posts`, 'Published']} />
        <Bar dataKey="posts" fill={CHART_COLORS.primary} radius={[0, 3, 3, 0]} barSize={16} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function QualityChart({ data }: { data: { date: string; quality: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} />
        <YAxis
          domain={[8, 10]}
          ticks={[8, 8.5, 9, 9.5, 10]}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
        />
        <Tooltip {...tooltipProps} formatter={(value) => [Number(value).toFixed(1), 'Average quality']} />
        <Line
          type="monotone"
          dataKey="quality"
          stroke={CHART_COLORS.primary}
          strokeWidth={2}
          dot={{ r: 3, fill: 'var(--card)', strokeWidth: 2 }}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

const DONUT_COLORS = [
  CHART_COLORS.primary,
  CHART_COLORS.ink,
  CHART_COLORS.sand,
  CHART_COLORS.slate,
  CHART_COLORS.mist,
]

export function DesignTypeChart({ data }: { data: { type: string; label: string; count: number }[] }) {
  const total = data.reduce((sum, item) => sum + item.count, 0)
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="relative h-[200px] w-full max-w-[220px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip {...tooltipProps} formatter={(value, name) => [`${Number(value)} designs`, String(name)]} />
            <Pie
              data={data}
              dataKey="count"
              nameKey="label"
              innerRadius={58}
              outerRadius={86}
              paddingAngle={2}
              stroke="var(--card)"
              strokeWidth={2}
            >
              {data.map((entry, index) => (
                <Cell key={entry.type} fill={DONUT_COLORS[index % DONUT_COLORS.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center">
            <p className="tabular font-mono text-xl font-semibold">{total}</p>
            <p className="label-mono text-[9.5px]">designs</p>
          </div>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-2">
        {data.map((item, index) => (
          <li key={item.type} className="flex items-center gap-2.5 text-xs">
            <span
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ backgroundColor: DONUT_COLORS[index % DONUT_COLORS.length] }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            <span className="tabular font-mono text-[11px] text-muted-foreground">{item.count}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function SuccessRateChart({
  data,
}: {
  data: { date: string; wfSuccess: number; slackSuccess: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} interval={1} />
        <YAxis
          domain={[0, 100]}
          ticks={[0, 50, 100]}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(value: number) => `${value}%`}
        />
        <Tooltip
          {...tooltipProps}
          cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
          formatter={(value, name) => [
            `${Number(value)}%`,
            name === 'wfSuccess' ? 'Workflow' : 'Slack delivery',
          ]}
        />
        <Bar dataKey="wfSuccess" fill={CHART_COLORS.primary} radius={[2, 2, 0, 0]} barSize={10} />
        <Bar dataKey="slackSuccess" fill={CHART_COLORS.sand} radius={[2, 2, 0, 0]} barSize={10} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function OriginalityChart({
  data,
}: {
  data: { label: string; similarity: number; threshold: number }[]
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
        <YAxis
          domain={[0.5, 1]}
          ticks={[0.5, 0.75, 1]}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
        />
        <Tooltip {...tooltipProps} formatter={(value) => [Number(value).toFixed(2), 'Max similarity']} />
        <ReferenceLine
          y={0.86}
          stroke={CHART_COLORS.sand}
          strokeDasharray="4 4"
          label={{
            value: 'Reject ≥ 0.86',
            position: 'insideTopRight',
            fill: 'var(--muted-foreground)',
            fontSize: 10,
            fontFamily: 'var(--font-mono)',
          }}
        />
        <Line
          type="monotone"
          dataKey="similarity"
          stroke={CHART_COLORS.ink}
          strokeWidth={2}
          dot={{ r: 3, fill: 'var(--card)', strokeWidth: 2 }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
