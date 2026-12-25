import type {
  AssetStatus,
  Category,
  DeliveryStatus,
  Post,
  PostStatus,
  PostVersion,
  QualityCheck,
} from '@/lib/types'

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

function defaultChecks(): QualityCheck[] {
  return [
    {
      id: 'hook',
      label: 'Hook strength',
      status: 'pass',
      detail: 'Opening line makes one specific claim in under 14 words.',
    },
    {
      id: 'facts',
      label: 'Claim verification',
      status: 'pass',
      detail: 'Every quantitative claim maps to a cited research source.',
    },
    {
      id: 'originality',
      label: 'Originality',
      status: 'pass',
      detail: 'Closest prior post: 0.71 embedding similarity (limit 0.86).',
    },
    {
      id: 'voice',
      label: 'Brand voice',
      status: 'pass',
      detail: 'Direct, specific, no hype words. Follows brand memory style guide.',
    },
    {
      id: 'format',
      label: 'Formatting',
      status: 'pass',
      detail: 'Short paragraphs, no hashtags, no emoji, clean line breaks.',
    },
    {
      id: 'sources',
      label: 'Source attribution',
      status: 'pass',
      detail: 'Research sources attached and linked in the daily package.',
    },
  ]
}

function defaultVersions(createdAt: string, wordCount: number): PostVersion[] {
  return [
    {
      id: 'v1',
      label: 'First draft',
      createdAt,
      author: 'Content Writer',
      wordCount: Math.round(wordCount * 1.18),
      note: 'Generated from outline and research brief.',
    },
    {
      id: 'v2',
      label: 'Editor pass',
      createdAt: createdAt,
      author: 'Content Editor',
      wordCount: Math.round(wordCount * 1.04),
      note: 'Tightened opening, removed one hedge, fixed attribution.',
    },
    {
      id: 'v3',
      label: 'Final',
      createdAt: createdAt,
      author: 'Content Editor',
      wordCount,
      note: 'Approved for the daily package.',
    },
  ]
}

interface PostSeed {
  id: string
  number: number
  date: string
  title: string
  category: Category
  status: PostStatus
  excerpt: string
  body: string
  notes: string
  sourceIds: string[]
  designId: string
  qualityScore: number
  assetStatus?: AssetStatus
  deliveryStatus?: DeliveryStatus
  checks?: QualityCheck[]
  createdAt: string
  contentType?: string
}

function buildPost(seed: PostSeed): Post {
  const body = seed.body.trim()
  const wordCount = countWords(body)
  return {
    id: seed.id,
    number: seed.number,
    date: seed.date,
    title: seed.title,
    category: seed.category,
    contentType: seed.contentType ?? 'Social post',
    status: seed.status,
    excerpt: seed.excerpt,
    body,
    notes: seed.notes,
    sourceIds: seed.sourceIds,
    designId: seed.designId,
    qualityScore: seed.qualityScore,
    wordCount,
    charCount: body.length,
    assetStatus: seed.assetStatus ?? 'rendered',
    deliveryStatus: seed.deliveryStatus ?? 'pending',
    checks: seed.checks ?? defaultChecks(),
    versions: defaultVersions(seed.createdAt, wordCount),
  }
}

const seeds: PostSeed[] = [
  {
    id: 'post-1225-01',
    number: 1,
    date: '2026-12-25',
    title: 'Your context window is a budget, not a bucket',
    category: 'AI Agents',
    status: 'generated',
    excerpt: 'A 200K-token window is a budget you allocate, not a bucket you fill.',
    body: `A 200K-token window is not a bucket you fill until the task is done. It is a budget you allocate.

Every agent step spends tokens on four things: the system prompt, the tool schemas, the retrieved evidence and the model's own reasoning. Only one of those scales with how hard the problem actually is.

The teams getting reliable agents in 2026 are not the ones with the biggest windows. They are the ones that measure what is in the window at each step, cap tool output before it lands, and compact on purpose instead of on overflow.

Context is a budget. Spend it like someone is checking the ledger.`,
    notes:
      'Lead with the reframe (budget, not bucket), then list the four token sinks, close with an imperative. Keep the ledger metaphor short — one use only.',
    sourceIds: ['src-01', 'src-04'],
    designId: 'design-01',
    qualityScore: 9.4,
    createdAt: '2026-12-25T10:04:00Z',
  },
  {
    id: 'post-1225-02',
    number: 2,
    date: '2026-12-25',
    title: 'One MCP tool call crosses three boundaries',
    category: 'MCP',
    status: 'generated',
    excerpt: 'Design the boundaries, not just the call. Agent, client and server own different failures.',
    body: `An MCP tool call looks like a function call in the transcript. In production it crosses three boundaries — and each one belongs to a different owner.

The agent decides intent: which tool, which arguments. The MCP client validates the request and owns the transport, whether that is stdio or streamable HTTP. The MCP server owns the capability boundary: it declares which tools exist, checks authorisation, and returns text the model can read.

Most "the agent hallucinated a tool" incidents are actually boundary bugs. A schema nobody checked. A tool listed but not authorised. An output too large to be useful.

Design the boundaries, not just the call.`,
    notes:
      'Architecture explainer. One boundary per paragraph, then a short list of common misdiagnoses. Avoid protocol jargon beyond tool names and transports.',
    sourceIds: ['src-02', 'src-03'],
    designId: 'design-02',
    qualityScore: 9.1,
    createdAt: '2026-12-25T10:09:00Z',
  },
  {
    id: 'post-1225-03',
    number: 3,
    date: '2026-12-25',
    title: 'Where a 200K context window actually goes',
    category: 'LLM Infrastructure',
    status: 'generated',
    excerpt: 'Tool output was 31% of a 182K session. Summarising it on arrival recovered 135K tokens.',
    body: `We instrumented a 14-tool research agent for a week and logged what occupied its window at every step. The result had less to do with the model than with housekeeping.

In a naive session that ran to 182K tokens, tool output was the largest line item at 31%. System prompt and tool schemas took 41% combined. The model's own reasoning was 14%. Meaningful retrieved evidence was a round-off.

After summarising tool output on arrival and re-deriving schemas per stage, the same tasks ran in 65K tokens with no measurable drop in eval accuracy.

Trim at the edge of the window, not at the end of the task.`,
    notes:
      'Data-led post. Anchor on the before/after numbers from the infographic and keep methodology to one clause. No breathless framing.',
    sourceIds: ['src-04', 'src-01'],
    designId: 'design-03',
    qualityScore: 9.3,
    createdAt: '2026-12-25T10:15:00Z',
  },
  {
    id: 'post-1225-04',
    number: 4,
    date: '2026-12-25',
    title: 'The slowest tool shapes the whole agent',
    category: 'AI Agents',
    status: 'needs_attention',
    excerpt: 'run_tests took 38% of session wall-clock time. A single tool dictated how fast the agent felt.',
    body: `We traced 4,812 tool calls from an engineering agent to find where wall-clock time actually goes. The answer was not the LLM.

Median latency was 396ms for search_docs and 107ms for read_file. Then run_tests came in at 1.2 seconds at p50 — and 38% of the session. One tool dictated how fast the whole agent felt.

The fix is rarely "make the tests faster". It is architectural: stream partial output, run read-only tools in parallel, and give the model a cheap status tool so it stops polling.

Optimise what dominates the median, not what is easiest to cache.`,
    notes:
      'Latency post. Needs a second source for the 38% claim before delivery — flagged by the Fact Checker during quality review.',
    sourceIds: ['src-05'],
    designId: 'design-04',
    qualityScore: 8.8,
    checks: [
      {
        id: 'hook',
        label: 'Hook strength',
        status: 'pass',
        detail: 'Opening line poses a specific quantitative question.',
      },
      {
        id: 'facts',
        label: 'Claim verification',
        status: 'warn',
        detail:
          '“38% of session wall-clock time” rests on a single unverified trace repository. Needs a second source or softer wording.',
      },
      {
        id: 'originality',
        label: 'Originality',
        status: 'pass',
        detail: 'Closest prior post: 0.68 embedding similarity (limit 0.86).',
      },
      {
        id: 'voice',
        label: 'Brand voice',
        status: 'pass',
        detail: 'Direct, specific, no hype words. Follows brand memory style guide.',
      },
      {
        id: 'format',
        label: 'Formatting',
        status: 'pass',
        detail: 'Short paragraphs, no hashtags, no emoji, clean line breaks.',
      },
      {
        id: 'sources',
        label: 'Source attribution',
        status: 'pass',
        detail: 'Research source attached; key points mapped inline.',
      },
    ],
    createdAt: '2026-12-25T10:22:00Z',
  },
  {
    id: 'post-1225-05',
    number: 5,
    date: '2026-12-25',
    title: 'Evals belong in CI, not in a slide deck',
    category: 'Developer Tools',
    status: 'in_review',
    excerpt: 'A prompt change is a code change. Replay 40 traced cases and gate the merge on the delta.',
    body: `Most teams still evaluate agents by demo. A prompt changes, someone runs three favourite questions, and everyone agrees it feels better.

Put the same change in CI instead. Commit the prompt, replay 40 traced cases, score them with a grader, and gate the merge on the delta.

The point is not the score. It is that every prompt change becomes a measured change with a cost delta attached. A 1.8 point accuracy gain that costs 40% more is a decision, not a surprise.

A prompt change is a code change. Gate it like one.`,
    notes:
      'Opinionated close to the day. Contrast demo-led evaluation with CI gates; emphasise measuring accuracy and cost together.',
    sourceIds: ['src-06', 'src-03'],
    designId: 'design-05',
    qualityScore: 9.0,
    createdAt: '2026-12-25T10:29:00Z',
  },
  {
    id: 'post-1224-06',
    number: 6,
    date: '2026-12-24',
    title: 'Compaction is lossy. Choose what you lose.',
    category: 'AI Agents',
    status: 'delivered',
    excerpt: 'Compress tool output when it arrives and keep a decision log. Then compaction is a checkpoint.',
    body: `Every agent that runs long enough has to compact its context. The question is whether you choose what gets dropped or the truncation does.

Summarising a transcript is not neutral. A good compaction keeps decisions, open questions, file paths and exact identifiers. A bad one keeps the polite preamble and drops the one error message that mattered.

Our rule: compress tool output when it arrives, and keep a human-readable decision log. Then compaction is a checkpoint, not a lossy guess.

Before: 182K tokens and six raw captures. After: 61K and one checkpoint. Same answer, more room to think.`,
    notes:
      'Practical follow-up to the context budget post. Give a concrete rule and before/after numbers from the conceptual graphic.',
    sourceIds: ['src-01', 'src-04'],
    designId: 'design-06',
    qualityScore: 9.2,
    deliveryStatus: 'delivered',
    createdAt: '2026-12-24T10:06:00Z',
  },
  {
    id: 'post-1224-07',
    number: 7,
    date: '2026-12-24',
    title: 'Tools are types: schema quality is prompt quality',
    category: 'MCP',
    status: 'delivered',
    excerpt: 'Ambiguous parameter names caused 41% of mis-selected tool calls. Treat tool schemas like public types.',
    body: `Ask a model to call a tool with a vague schema and it will call it wrong — confidently.

An empirical study of 1,200 tool definitions found that ambiguous parameter names caused 41% of mis-selected calls. Strict enums cut hallucinated arguments by more than half.

So treat a tool definition like a public type. Narrow. Named. Verifiable. A parameter list like query: string, scope: docs | api | rfcs, limit: 1..10 tells the model what exists and what does not.

Schema quality is prompt quality. Write it like your evaluator is reading.`,
    notes:
      'Tooling post with a code-shaped visual. The schema example lives in the graphic; keep the copy about why the shape matters.',
    sourceIds: ['src-03', 'src-02'],
    designId: 'design-07',
    qualityScore: 9.5,
    deliveryStatus: 'delivered',
    createdAt: '2026-12-24T10:12:00Z',
  },
  {
    id: 'post-1224-08',
    number: 8,
    date: '2026-12-24',
    title: 'RAG is a retrieval contract, not a vector database',
    category: 'LLM Infrastructure',
    status: 'delivered',
    excerpt: 'Four stages, three evaluation gates. Most retrieval failures are contract failures.',
    body: `RAG gets framed as an embedding problem. In practice, most failures happen before the generator is called.

A retrieval contract states four things: how documents are parsed and chunked, how they are indexed and permissioned, how candidates are ranked — and what minimum evidence the generator needs before it may answer.

Each stage needs an owner and a metric: parse fidelity at ingest, recall@8 at retrieval, groundedness at generation. Without a citation, there is no claim.

Retrieval failures are almost never embedding failures. They are contract failures. Ship the gates or ship vibes.`,
    notes:
      'Architecture post paired with a four-stage diagram. Define the contract in one sentence, then map stages to metrics.',
    sourceIds: ['src-08', 'src-01'],
    designId: 'design-08',
    qualityScore: 9.0,
    deliveryStatus: 'delivered',
    createdAt: '2026-12-24T10:19:00Z',
  },
  {
    id: 'post-1224-09',
    number: 9,
    date: '2026-12-24',
    title: 'The agent testing pyramid',
    category: 'Developer Tools',
    status: 'delivered',
    excerpt: 'Unit evals per push, trace replays per commit, simulations nightly, humans rarely.',
    body: `Agent testing tends to collapse into either unit tests for parsers or a human reading transcripts. You need layers in between.

Base: unit evals that check schema, routing and tool choice — thousands per push. Next: trace replays of golden transcripts, run on every commit. Above that: simulated multi-turn sessions with real tools, run nightly. At the top: human review of a small sample per release.

Each layer answers a different question and costs a different amount. The pyramid keeps expensive judgement rare.

If a bug can be caught by a unit eval, never spend a human on it twice.`,
    notes:
      'Framework post. One layer per sentence, counts live in the pyramid graphic rather than in copy.',
    sourceIds: ['src-06', 'src-08'],
    designId: 'design-09',
    qualityScore: 8.7,
    deliveryStatus: 'delivered',
    createdAt: '2026-12-24T10:26:00Z',
  },
  {
    id: 'post-1223-10',
    number: 10,
    date: '2026-12-23',
    title: 'Model routing: the metric is cost per resolved task',
    category: 'Open-Source AI',
    status: 'delivered',
    excerpt: 'Routing cut cost per resolved task by 72% with resolution rate flat. Escalate on uncertainty, not length.',
    body: `Cost per token is a vendor metric. Cost per resolved task is yours.

A routing layer sends easy work to a small model and escalates only when confidence drops or a tool fails. In one eight-week study, that cut cost per resolved task by 72% with resolution rate flat.

Two rules make it work: escalate on uncertainty, not on length, and measure resolution with a grader rather than a thumbs-up.

Once you track cost per resolved task, the interesting question stops being "which model is best" and becomes "which model is enough here".`,
    notes:
      'Cost post anchored on the routing trend line. End on the reframing question; keep vendor-neutral tone.',
    sourceIds: ['src-10', 'src-11', 'src-12'],
    designId: 'design-10',
    qualityScore: 9.2,
    deliveryStatus: 'delivered',
    createdAt: '2026-12-23T10:11:00Z',
  },
  {
    id: 'post-1222-11',
    number: 11,
    date: '2026-12-22',
    title: 'Sandboxes you can trust',
    category: 'Developer Tools',
    status: 'delivered',
    excerpt: 'No network egress, read-only root, capped CPU and memory, a hard 60-second TTL.',
    body: `Running model-generated code is a security decision, not a feature flag.

Four settings turn "run this code" into a bounded operation: no network egress, a read-only root with one writable work directory, capped CPU and memory, and a hard time-to-live measured in seconds.

A sandbox without a budget is just remote code execution with better branding.

Treat every sandbox as disposable. Log the inputs so a failure can be replayed, and assume the code inside is hostile even when the model sounds helpful.`,
    notes:
      'Security spotlight. Four settings mirror the capability card in the graphic. Slack delivery failed for this run — see run log.',
    sourceIds: ['src-09'],
    designId: 'design-11',
    qualityScore: 9.1,
    deliveryStatus: 'failed',
    createdAt: '2026-12-22T10:08:00Z',
  },
  {
    id: 'post-1221-12',
    number: 12,
    date: '2026-12-21',
    title: 'Fan out to search. Fan in to decide.',
    category: 'AI Agents',
    status: 'delivered',
    excerpt: 'Eight workers never read each other. Only the orchestrator merges, and only cited claims survive.',
    body: `One agent with a good prompt is great at depth. It is bad at breadth.

The alternative is a small fleet: an orchestrator assigns eight workers a narrow question each — docs, issues, changelogs, benchmarks — then merges what comes back. Workers never read each other's output. Only the orchestrator decides, and only claims with two citations survive.

The cost is real — roughly 3.4× a single agent. So is the coverage.

Use it when the question is "what is true across all of these sources" rather than "explain this one". Fan out to search. Fan in to decide.`,
    notes:
      'Pattern post paired with the fan-out map. Name the cost trade-off explicitly so the post does not read as advocacy.',
    sourceIds: ['src-13', 'src-07', 'src-14'],
    designId: 'design-12',
    qualityScore: 9.3,
    deliveryStatus: 'delivered',
    createdAt: '2026-12-21T10:16:00Z',
  },
]

export const posts: Post[] = seeds.map(buildPost)

/* Planned content for upcoming operating days. No copy or assets exist yet. */

const plannedTitles: { title: string; category: Category }[] = [
  { title: 'What an eval actually measures (and what it misses)', category: 'Research' },
  { title: 'Tool retries need budgets, not loops', category: 'AI Agents' },
  { title: 'The case for one MCP server per domain', category: 'MCP' },
  { title: 'KV cache pressure is a scheduling problem', category: 'LLM Infrastructure' },
  { title: 'Reading a trace like a postmortem', category: 'Developer Tools' },
  { title: 'Why your agent forgets the plan at step 40', category: 'AI Agents' },
  { title: 'Structured outputs are an interface contract', category: 'LLM Infrastructure' },
  { title: 'Open weights closed the gap on small repos', category: 'Open-Source AI' },
  { title: 'The hidden cost of streaming everything', category: 'Developer Tools' },
  { title: 'Benchmarks that survive a rerun', category: 'Research' },
  { title: 'MCP authorisation: who can call what', category: 'MCP' },
  { title: 'Small models are the default, not the fallback', category: 'Open-Source AI' },
  { title: 'Designing tools for the second call', category: 'AI Agents' },
  { title: 'Retrieval eval starts with recall@k', category: 'Research' },
  { title: 'Caching tool results without lying to the agent', category: 'LLM Infrastructure' },
  { title: 'Your prompt is a diff', category: 'Developer Tools' },
  { title: 'Agent handoffs lose more than tokens', category: 'AI Agents' },
  { title: 'The quiet power of a 60-second sandbox', category: 'LLM Infrastructure' },
  { title: 'What durable execution changes for agents', category: 'LLM Infrastructure' },
  { title: 'Chunking is a product decision', category: 'LLM Infrastructure' },
  { title: 'Routing on uncertainty, not on length', category: 'Open-Source AI' },
  { title: 'Trace replay: the cheapest regression test', category: 'Developer Tools' },
  { title: 'Citations are a product feature', category: 'Research' },
  { title: 'MCP in CI: contract tests for tools', category: 'MCP' },
  { title: 'When to fan out and when to just think', category: 'AI Agents' },
  { title: 'Reading the ledger: agent cost attribution', category: 'LLM Infrastructure' },
  { title: 'A field guide to grader drift', category: 'Research' },
  { title: 'The tool description is the API', category: 'MCP' },
  { title: 'Latency budgets beat latency averages', category: 'Developer Tools' },
  { title: 'Compaction checkpoints you can diff', category: 'AI Agents' },
  { title: 'Self-hosting long-context models in 2027', category: 'Open-Source AI' },
  { title: 'The first five minutes of an agent run', category: 'AI Agents' },
  { title: 'Guardrails are not a model setting', category: 'Developer Tools' },
  { title: 'Onboarding a new agent to the fleet', category: 'AI Agents' },
  { title: 'Benchmarking tool choice, not answers', category: 'Research' },
  { title: 'Serving 40 agents from one gateway', category: 'LLM Infrastructure' },
  { title: 'Open-source evaluation harnesses worth reading', category: 'Open-Source AI' },
  { title: 'Retry storms: the agent failure nobody logs', category: 'LLM Infrastructure' },
  { title: 'Designing a brand-safe visual system for agents', category: 'AI Agents' },
  { title: 'What we learned shipping 1,000 posts', category: 'Research' },
]

function nextDays(start: string, count: number): string[] {
  const [y, m, d] = start.split('-').map(Number)
  const base = Date.UTC(y, m - 1, d)
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(base + i * 86_400_000)
    return date.toISOString().slice(0, 10)
  })
}

export const PLANNED_DAYS = nextDays('2026-12-26', 8)

export const plannedPosts: Post[] = PLANNED_DAYS.flatMap((date, dayIndex) =>
  Array.from({ length: 5 }, (_, slot) => {
    const seed = plannedTitles[(dayIndex * 5 + slot) % plannedTitles.length]
    const id = `plan-${date.replace(/-/g, '')}-${String(slot + 1).padStart(2, '0')}`
    return {
      id,
      number: slot + 1,
      date,
      title: seed.title,
      category: seed.category,
      contentType: 'Social post',
      status: 'planned' as PostStatus,
      excerpt: '',
      body: '',
      notes: '',
      sourceIds: [],
      designId: null,
      qualityScore: null,
      wordCount: 0,
      charCount: 0,
      assetStatus: 'pending' as AssetStatus,
      deliveryStatus: 'not_scheduled' as DeliveryStatus,
      checks: [],
      versions: [],
    } satisfies Post
  }),
)

export const allScheduledPosts: Post[] = [...posts, ...plannedPosts]

export function getPostById(id: string): Post | undefined {
  return allScheduledPosts.find((p) => p.id === id)
}

export function getCompletedPosts(): Post[] {
  return posts
}

export function getPostsByDate(date: string): Post[] {
  return allScheduledPosts.filter((p) => p.date === date).sort((a, b) => a.number - b.number)
}

export function getTodaysPosts(): Post[] {
  return getPostsByDate('2026-12-25')
}
