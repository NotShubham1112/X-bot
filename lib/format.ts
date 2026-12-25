const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function parseISODate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1))
}

export function formatLongDate(value: string): string {
  const date = parseISODate(value)
  return `${DAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`
}

export function formatShortDate(value: string): string {
  const date = parseISODate(value)
  return `${MONTHS[date.getUTCMonth()].slice(0, 3)} ${date.getUTCDate()}`
}

export function formatMonthLabel(value: string): string {
  const date = parseISODate(`${value}-01`)
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

export function weekdayShort(value: string): string {
  return DAYS[parseISODate(value).getUTCDay()].slice(0, 3)
}

export function formatTime(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  })
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  const datePart = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
  return `${datePart}, ${formatTime(iso)} UTC`
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return '—'
  if (ms < 1000) return `${ms}ms`
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 60) return `${totalSeconds}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}m ${seconds.toString().padStart(2, '0')}s`
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  )
}

export function formatUsd(value: number, digits = 2): string {
  return `$${value.toFixed(digits)}`
}

export function formatKb(value: number): string {
  return value >= 1000 ? `${(value / 1024).toFixed(2)} MB` : `${value.toFixed(1)} KB`
}

export function relativeDayLabel(date: string, today: string): string {
  if (date === today) return 'Today'
  const diff = Math.round(
    (parseISODate(today).getTime() - parseISODate(date).getTime()) / 86_400_000,
  )
  if (diff === 1) return 'Yesterday'
  if (diff > 1 && diff < 7) return `${diff} days ago`
  return formatShortDate(date)
}
