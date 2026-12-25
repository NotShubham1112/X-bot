'use client'

import { useMemo, useState, useTransition } from 'react'
import { saveBrandMemoryAction } from '@/app/actions/brand-memory'
import { Check, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { formatNumber } from '@/lib/format'
import type { BrandMemorySection } from '@/lib/types'

interface BrandMemoryEditorProps {
  sections: BrandMemorySection[]
}

const TABS = [
  { value: 'textual', label: 'Textual guidelines', hint: 'Voice, pillars, restrictions' },
  { value: 'visual', label: 'Visual guidelines', hint: 'Palette, type, templates' },
] as const

export function BrandMemoryEditor({ sections }: BrandMemoryEditorProps) {
  const original = useMemo(
    () => Object.fromEntries(sections.map((section) => [section.id, section.content])),
    [sections],
  )
  const [drafts, setDrafts] = useState<Record<string, string>>(() => ({ ...original }))
  const [baseline, setBaseline] = useState<Record<string, string>>(() => ({ ...original }))
  const [tab, setTab] = useState<string>('textual')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const dirtyIds = useMemo(
    () => sections.filter((section) => drafts[section.id] !== baseline[section.id]).map((section) => section.id),
    [drafts, baseline, sections],
  )
  const savedIds = useMemo(
    () =>
      sections
        .filter((section) => drafts[section.id] === baseline[section.id] && baseline[section.id] !== original[section.id])
        .map((section) => section.id),
    [drafts, baseline, original, sections],
  )

  const isDirty = dirtyIds.length > 0

  const update = (id: string, value: string) => {
    setDrafts((current) => ({ ...current, [id]: value }))
  }

  const save = () => {
    setSaveError(null)
    const updated = sections.map((section) => ({ ...section, content: drafts[section.id] ?? section.content }))
    startTransition(async () => {
      const result = await saveBrandMemoryAction(updated)
      if (!result.success) {
        setSaveError(result.error ?? 'Unable to save changes.')
        return
      }
      setBaseline({ ...drafts })
    })
  }

  const discard = () => {
    setDrafts({ ...original })
    setBaseline({ ...original })
  }

  return (
    <Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="gap-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <TabsList className="h-9">
          {saveError ? <p role="alert" className="text-xs text-destructive">{saveError}</p> : null}

      {TABS.map((item) => (
            <TabsTrigger key={item.value} value={item.value} className="h-8 px-3 text-[12.5px]">
              {item.label}
              <span className="hidden font-mono text-[10px] text-muted-foreground sm:inline">
                {sections.filter((section) => section.group === item.value).length}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-muted-foreground" aria-live="polite">
            {isDirty
              ? `${dirtyIds.length} section${dirtyIds.length === 1 ? '' : 's'} with unsaved edits`
              : savedIds.length > 0
                ? 'Saved to Supabase.'
                : 'Changes are saved to your private workspace when you select Save.'}
          </span>
          <Button variant="outline" size="sm" onClick={discard} disabled={!isDirty || isPending}>
            <RotateCcw data-icon="inline-start" />
            Discard
          </Button>
          <Button size="sm" onClick={save} disabled={!isDirty || isPending}>
            <Check data-icon="inline-start" />
            {isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </div>

      {TABS.map((item) => (
        <TabsContent key={item.value} value={item.value} className="space-y-4">
          <p className="text-xs text-muted-foreground">{item.hint}</p>
          {sections
            .filter((section) => section.group === item.value)
            .map((section) => {
              const value = drafts[section.id] ?? section.content
              const dirty = value !== baseline[section.id]
              const saved = savedIds.includes(section.id)
              const rows = Math.min(16, Math.max(5, value.split('\n').length + 1))
              return (
                <article
                  key={section.id}
                  className="overflow-hidden panel"
                  aria-labelledby={`memory-${section.id}-title`}
                >
                  <div className="flex flex-col gap-3 border-b px-4 py-3.5 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 id={`memory-${section.id}-title`} className="text-[14px] font-semibold tracking-tight">
                          {section.title}
                        </h3>
                        {dirty ? (
                          <span className="inline-flex h-5 items-center rounded-full border border-warning/30 bg-warning/10 px-2 text-[10.5px] font-medium text-warning">
                            Unsaved
                          </span>
                        ) : saved ? (
                          <span className="inline-flex h-5 items-center rounded-full border border-primary/25 bg-accent px-2 text-[10.5px] font-medium text-accent-foreground">
                            Saved this session
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                        {section.description}
                      </p>
                    </div>
                    <ul className="flex shrink-0 flex-wrap gap-1.5">
                      {section.tokens.map((token) => (
                        <li
                          key={token.label}
                          className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/50 px-2 py-1 font-mono text-[10.5px] text-muted-foreground"
                        >
                          <span className="tracking-wide uppercase">{token.label}</span>
                          <span className="text-foreground/85">{token.value}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-2 p-4">
                    <label htmlFor={`memory-${section.id}`} className="sr-only">
                      {section.title}
                    </label>
                    <Textarea
                      id={`memory-${section.id}`}
                      value={value}
                      onChange={(event) => update(section.id, event.target.value)}
                      rows={rows}
                      className="resize-y text-[13px] leading-relaxed"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-muted-foreground">
                      <span className="tabular">{formatNumber(value.length)} characters</span>
                      <span>Injected into Research, Strategy, Writing and Design prompts on every run</span>
                    </div>
                  </div>
                </article>
              )
            })}
        </TabsContent>
      ))}
    </Tabs>
  )
}
