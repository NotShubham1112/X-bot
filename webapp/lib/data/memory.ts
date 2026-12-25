import type { BrandMemorySection } from '@/lib/types'

export const brandMemory: BrandMemorySection[] = [
  {
    id: 'positioning',
    group: 'textual',
    title: 'Brand positioning',
    description: 'Who the studio writes for and the promise every post has to keep.',
    content:
      'Content Studio publishes for engineers who build with models — agent builders, ML platform teams and founders shipping AI products. We are a practitioner notebook, not a news feed.\n\nEvery post makes one specific, defensible claim about how AI systems are actually built, backed by a primary source or our own instrumented runs. If a claim cannot be sourced, it does not ship.',
    tokens: [
      { label: 'Audience', value: 'Engineers shipping AI systems' },
      { label: 'Tone', value: 'Direct · specific · unhyped' },
    ],
  },
  {
    id: 'pillars',
    group: 'textual',
    title: 'Content pillars',
    description: 'Five pillars the strategist balances across each operating day.',
    content:
      '1. Agent architecture — context, planning, loops and failure modes.\n2. MCP & tooling — protocol boundaries, schema design, tool reliability.\n3. LLM infrastructure — serving, routing, caching, cost and evaluation.\n4. Open-source AI — weights, harnesses and self-hosting.\n5. Developer practice — evals, tracing, CI and sandboxes.\n\nTarget mix per day: one post per pillar, with one slot free for the strongest research angle.',
    tokens: [
      { label: 'Pillars', value: '5' },
      { label: 'Posts / day', value: '5' },
    ],
  },
  {
    id: 'writing-style',
    group: 'textual',
    title: 'Writing style',
    description: 'Rules the Content Writer and Content Editor apply to every draft.',
    content:
      '• Open with one specific claim in a single sentence. No warm-up.\n• Short paragraphs: one idea each, 1–3 sentences.\n• Use concrete numbers when they are sourced; avoid round-number generalities.\n• Banned words: revolutionary, game-changing, unlock, supercharge, seamless, effortlessly.\n• No hashtags, no emoji, no exclamation marks.\n• Close with an imperative or a reframing question — never a summary of the post.\n• Maximum 1,000 characters per post.',
    tokens: [
      { label: 'Max length', value: '1,000 chars' },
      { label: 'Hashtags', value: 'None' },
    ],
  },
  {
    id: 'visual',
    group: 'visual',
    title: 'Visual identity',
    description: 'How a Content Studio graphic looks — enforced by the Creative Director.',
    content:
      'Palette: warm paper #F5F3EE, ink #1B1C1E, sage #4B6B56, mist #9DB3A1, sand #D9B97F. White #FFFFFF for diagram canvases.\n\nType: Geist for display and body, Geist Mono for labels, figures and code. Headlines are sentence case, tight tracking, no outlines or drop shadows.\n\nLayout: hairline rules, flat fills, at most five colours per graphic. One idea per graphic. No gradients, no glass effects, no decorative orbs or blobs. Every diagram must be readable at 320px wide.',
    tokens: [
      { label: 'Typeface', value: 'Geist / Geist Mono' },
      { label: 'Max colours', value: '5 per graphic' },
    ],
  },
  {
    id: 'palette',
    group: 'visual',
    title: 'Palette & templates',
    description: 'Named swatches and the six layout templates the SVG Designer may choose from.',
    content:
      'Swatches:\nPaper — #F5F3EE\nInk — #1B1C1E\nSage — #4B6B56\nMist — #9DB3A1\nSand — #D9B97F\n\nTemplates: Editorial poster (4:5), Three-column flow (16:9), Stacked-bar anatomy (1:1), Ranked horizontal bars (16:9), Pipeline spotlight (1:1), Before/after comparison (16:9), Layered pyramid (1:1).',
    tokens: [
      { label: 'Aspect ratios', value: '4:5 · 16:9 · 1:1' },
      { label: 'PNG export', value: '1800px wide' },
    ],
  },
  {
    id: 'restricted',
    group: 'textual',
    title: 'Restricted topics',
    description: 'Topics the strategist must never brief and the fact checker rejects.',
    content:
      '• Funding rounds, valuations and acquisition rumours.\n• Model comparison posts framed as "X kills Y".\n• Personal drama or unverified claims about named individuals.\n• Benchmark numbers without a reproducible source.\n• Predictions with a date attached ("what AI will look like in 2030").\n• Any claim about a customer or partner that a source does not support.',
    tokens: [
      { label: 'Restricted items', value: '6' },
    ],
  },
  {
    id: 'creators',
    group: 'textual',
    title: 'Reference creators',
    description: 'Whose clarity of thinking we measure our drafts against (style reference only).',
    content:
      '• Simon Willison — shipping notes with reproducible detail.\n• Anthropic Engineering — systems thinking without marketing gloss.\n• The Pragmatic Engineer — practical trade-offs, named costs.\n• Lilian Weng — technical depth with clean structure.\n• Julia Evans — explaining the hard part plainly.',
    tokens: [
      { label: 'References', value: '5' },
    ],
  },
  {
    id: 'projects',
    group: 'textual',
    title: 'Projects',
    description: 'Active projects the studio supports and their priority.',
    content:
      '• Content Studio — daily AI engineering posts (primary).\n• Agent evaluations field guide — a monthly long form piece assembled from evals posts.\n• MCP practice notes — a short series on tool boundaries, authorisation and schema design.\n• Weekly digest — five daily packages assembled for the newsletter.',
    tokens: [
      { label: 'Active', value: '4' },
      { label: 'Primary', value: 'Content Studio' },
    ],
  },
  {
    id: 'previous-topics',
    group: 'textual',
    title: 'Previous topics',
    description: 'Topics already covered. The strategist rejects angles that repeat these.',
    content:
      '• Context windows as budgets\n• MCP tool call boundaries\n• Context window composition\n• Tool latency budgets\n• Evaluations in CI\n• Context compaction policies\n• Tool schema design\n• Retrieval contracts\n• Agent testing pyramid\n• Cost per resolved task\n• Sandbox capability limits\n• Fan-out research fleets',
    tokens: [
      { label: 'Logged', value: '12 complete' },
      { label: 'Window', value: '90 days' },
    ],
  },
  {
    id: 'preferences',
    group: 'textual',
    title: 'Generation preferences',
    description: 'Parameters the Content Manager passes into every workflow run.',
    content:
      'Posts per operating day: 5\nOperating window: 10:00–11:00 UTC\nOriginality threshold: reject above 0.86 cosine similarity\nMinimum sources per post: 1 verified primary source\nMinimum quality score for delivery: 8.5\nDesign type: never the same type twice in one day\nDaily spend cap: $4.00 · Monthly cap: $120.00\nApproval mode: human review required for any flagged claim',
    tokens: [
      { label: 'Daily cap', value: '$4.00' },
      { label: 'Quality floor', value: '8.5 / 10' },
    ],
  },
]
