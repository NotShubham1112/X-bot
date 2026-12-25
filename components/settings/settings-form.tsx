'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

interface Settings {
  workspaceName: string
  ownerEmail: string
  timezone: string
  windowStart: string
  windowEnd: string
  postsPerDay: number
  qualityFloor: string
  originalityThreshold: string
  dailyCap: string
  slackChannel: string
  reviewFlaggedClaims: boolean
  autoRetry: boolean
  emailOnFailure: boolean
}

const INITIAL: Settings = {
  workspaceName: 'Content Studio',
  ownerEmail: 'avery@contentstudio.dev',
  timezone: 'UTC',
  windowStart: '10:00',
  windowEnd: '11:00',
  postsPerDay: 5,
  qualityFloor: '8.5',
  originalityThreshold: '0.86',
  dailyCap: '4.00',
  slackChannel: '#content-daily',
  reviewFlaggedClaims: true,
  autoRetry: true,
  emailOnFailure: false,
}

const TIMEZONES = [
  { value: 'UTC', label: 'UTC — Coordinated Universal Time' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles — Pacific' },
  { value: 'America/New_York', label: 'America/New_York — Eastern' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin — Central European' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore — Singapore' },
]

const QUALITY_FLOORS = [
  { value: '8.0', label: '8.0 — permissive' },
  { value: '8.5', label: '8.5 — standard (brand memory)' },
  { value: '9.0', label: '9.0 — strict' },
]

function Field({
  label,
  description,
  htmlFor,
  children,
}: {
  label: string
  description?: string
  htmlFor?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-1.5 md:grid-cols-[220px_minmax(0,1fr)] md:gap-6 md:py-3">
      <div>
        <label htmlFor={htmlFor} className="text-[13px] font-medium">
          {label}
        </label>
        {description ? (
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function SettingsForm() {
  const [settings, setSettings] = useState<Settings>(INITIAL)
  const [baseline, setBaseline] = useState<Settings>(INITIAL)

  const dirty = JSON.stringify(settings) !== JSON.stringify(baseline)
  const savedInSession = !dirty && JSON.stringify(baseline) !== JSON.stringify(INITIAL)

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  const save = () => {
    // Session-only: workspace settings persist once Supabase is connected.
    setBaseline(settings)
  }

  const discard = () => {
    setSettings(INITIAL)
    setBaseline(INITIAL)
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="workspace-settings" className="panel">
        <div className="border-b px-4 py-3.5 md:px-5">
          <h2 id="workspace-settings" className="text-sm font-semibold">
            Workspace
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Identity and operating schedule for the daily content workflow.
          </p>
        </div>
        <div className="divide-y px-4 py-2 md:px-5">
          <Field label="Workspace name" htmlFor="workspace-name" description="Shown in the sidebar and delivery message.">
            <Input
              id="workspace-name"
              value={settings.workspaceName}
              onChange={(event) => set('workspaceName', event.target.value)}
              className="h-10 max-w-sm"
            />
          </Field>
          <Field label="Owner email" htmlFor="owner-email" description="Receives failure notifications when email is enabled.">
            <Input
              id="owner-email"
              type="email"
              value={settings.ownerEmail}
              onChange={(event) => set('ownerEmail', event.target.value)}
              className="h-10 max-w-sm"
            />
          </Field>
          <Field label="Timezone" description="Used for the operating window and calendar boundaries.">
            <Select value={settings.timezone} onValueChange={(value) => value && set('timezone', value)}>
              <SelectTrigger aria-label="Timezone" className="h-10 w-full max-w-sm">
                <SelectValue>
                  {(value: string) => TIMEZONES.find((item) => item.value === value)?.label ?? value}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map((zone) => (
                  <SelectItem key={zone.value} value={zone.value}>
                    {zone.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Operating window" htmlFor="window-start" description="Scheduled runs start at the beginning of the window.">
            <div className="flex items-center gap-2">
              <Input
                id="window-start"
                type="time"
                value={settings.windowStart}
                onChange={(event) => set('windowStart', event.target.value)}
                className="h-9 w-32 font-mono text-[13px]"
              />
              <span className="text-sm text-muted-foreground">to</span>
              <Input
                aria-label="Operating window end"
                type="time"
                value={settings.windowEnd}
                onChange={(event) => set('windowEnd', event.target.value)}
                className="h-9 w-32 font-mono text-[13px]"
              />
            </div>
          </Field>
          <Field label="Posts per operating day" htmlFor="posts-per-day" description="The strategist plans this many briefs every run.">
            <Input
              id="posts-per-day"
              type="number"
              min={1}
              max={8}
              value={settings.postsPerDay}
              onChange={(event) => set('postsPerDay', Math.min(8, Math.max(1, Number(event.target.value) || 1)))}
              className="h-9 w-24 font-mono text-[13px]"
            />
          </Field>
        </div>
      </section>

      <section aria-labelledby="quality-settings" className="panel">
        <div className="border-b px-4 py-3.5 md:px-5">
          <h2 id="quality-settings" className="text-sm font-semibold">
            Quality gates and limits
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Thresholds applied by the editor, fact checker and workflow runtime before anything ships.
          </p>
        </div>
        <div className="divide-y px-4 py-2 md:px-5">
          <Field label="Quality floor" description="Posts scoring below this stay in review.">
            <Select value={settings.qualityFloor} onValueChange={(value) => value && set('qualityFloor', value)}>
              <SelectTrigger aria-label="Quality floor" className="h-10 w-full max-w-sm">
                <SelectValue>
                  {(value: string) => QUALITY_FLOORS.find((item) => item.value === value)?.label ?? value}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {QUALITY_FLOORS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label="Originality threshold"
            htmlFor="originality-threshold"
            description="Reject an angle when its embedding similarity exceeds this value."
          >
            <Input
              id="originality-threshold"
              type="number"
              step="0.01"
              min={0.5}
              max={0.99}
              value={settings.originalityThreshold}
              onChange={(event) => set('originalityThreshold', event.target.value)}
              className="h-9 w-28 font-mono text-[13px]"
            />
          </Field>
          <Field label="Daily spend cap" htmlFor="daily-cap" description="Passed to the Kilo AI Gateway; a run stops before exceeding it.">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm text-muted-foreground">$</span>
              <Input
                id="daily-cap"
                type="number"
                step="0.5"
                min={0}
                value={settings.dailyCap}
                onChange={(event) => set('dailyCap', event.target.value)}
                className="h-9 w-28 font-mono text-[13px]"
              />
            </div>
          </Field>
          <Field label="Slack channel" htmlFor="slack-channel" description="Destination for the daily content package.">
            <Input
              id="slack-channel"
              value={settings.slackChannel}
              onChange={(event) => set('slackChannel', event.target.value)}
              className="h-9 w-56 font-mono text-[13px]"
            />
          </Field>
        </div>
      </section>

      <section aria-labelledby="automation-settings" className="panel">
        <div className="border-b px-4 py-3.5 md:px-5">
          <h2 id="automation-settings" className="text-sm font-semibold">
            Automation behaviour
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            What the Content Manager does with flagged claims and failed stages.
          </p>
        </div>
        <ul className="divide-y px-4 md:px-5">
          {(
            [
              {
                key: 'reviewFlaggedClaims',
                label: 'Require human review for flagged claims',
                description: 'A run will not deliver a post while the Fact Checker has an open warning.',
              },
              {
                key: 'autoRetry',
                label: 'Auto-retry failed stages once',
                description: 'Retries the single failed task without repeating completed stages.',
              },
              {
                key: 'emailOnFailure',
                label: 'Email the owner when a run fails',
                description: 'Sends a failure summary to the owner address above.',
              },
            ] as const
          ).map((item) => (
            <li key={item.key} className="flex items-center justify-between gap-6 py-3.5">
              <div>
                <p id={`${item.key}-label`} className="text-[13px] font-medium">
                  {item.label}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
              <Switch
                aria-labelledby={`${item.key}-label`}
                checked={settings[item.key]}
                onCheckedChange={(checked) => set(item.key, checked)}
              />
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button size="sm" onClick={save} disabled={!dirty}>
          Save settings
        </Button>
        <Button size="sm" variant="outline" onClick={discard} disabled={!dirty}>
          Discard
        </Button>
        <span className="text-[11px] text-muted-foreground" aria-live="polite">
          {dirty
            ? 'Unsaved changes — stored in this session only.'
            : savedInSession
              ? 'Saved in this session. Persistence needs Supabase.'
              : 'Settings are session-only until Supabase is connected.'}
        </span>
        <Link
          href="/integrations"
          className="ml-auto font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Integration status →
        </Link>
      </div>
    </div>
  )
}
