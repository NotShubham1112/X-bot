import 'server-only'

const KILO_BASE_URL = 'https://ai-gateway.kilo.ai/api/v1'
const DEFAULT_MODEL = 'stealth/glyph-cluster'
const DEFAULT_TIMEOUT_MS = 45_000
const DEFAULT_MAX_OUTPUT_TOKENS = 2_048

type ChatRole = 'system' | 'user' | 'assistant'

export type KiloMessage = {
  role: ChatRole
  content: string
}

type KiloGatewayUsage = {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
  cost_microdollars?: number | string
  cache_write_tokens?: number
  cache_hit_tokens?: number
  is_byok?: boolean
}

type KiloChatResponse = {
  id?: string
  model?: string
  choices?: Array<{
    message?: { role?: string; content?: string | null }
    finish_reason?: string | null
  }>
  usage?: KiloGatewayUsage
  error?: unknown
  error_type?: string
  message?: unknown
}

export type KiloCompletion = {
  requestId: string | null
  model: string
  provider: string
  text: string
  inputTokens: number
  outputTokens: number
  totalTokens: number
  costUsd: number | null
  costMicrodollars: number | null
  latencyMs: number
  finishReason: string | null
  cacheWriteTokens: number
  cacheHitTokens: number
  isByok: boolean | null
}

export class KiloGatewayError extends Error {
  readonly status: number | null
  readonly code: string

  constructor(message: string, code: string, status: number | null = null) {
    super(message)
    this.name = 'KiloGatewayError'
    this.status = status
    this.code = code
  }
}

function positiveInteger(value: string | undefined, fallback: number, maximum: number): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) return fallback
  return Math.min(parsed, maximum)
}

function safeInteger(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : 0
}

function safeCostMicrodollars(value: unknown): number | null {
  if (value == null) return null
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

function getApiKey(): string {
  const key = process.env.KILO_API_KEY?.trim()
  if (!key) {
    throw new KiloGatewayError(
      'KILO_API_KEY is not configured in the server environment.',
      'not_configured',
    )
  }
  return key
}

export function isKiloConfigured(): boolean {
  return Boolean(process.env.KILO_API_KEY?.trim())
}

export function getKiloDefaultModel(): string {
  return process.env.KILO_DEFAULT_MODEL?.trim() || DEFAULT_MODEL
}

function safeProviderErrorDetail(value: unknown): string | null {
  let raw: string | null = null

  if (typeof value === 'string') {
    raw = value
  } else if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    raw = ['message', 'title', 'detail']
      .map((key) => record[key])
      .find((candidate): candidate is string => typeof candidate === 'string' && candidate.trim().length > 0) ?? null
  }

  if (!raw) return null

  return raw
    .replace(/Bearer\\s+[^\\s"']+/gi, 'Bearer [redacted]')
    .replace(/\\bkilo_pat_[A-Za-z0-9._-]+\\b/gi, '[redacted token]')
    .replace(/\\beyJ[A-Za-z0-9_-]{20,}\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\b/g, '[redacted token]')
    .replace(/[\\r\\n\\t\\u0000-\\u001f]+/g, ' ')
    .replace(/\\s{2,}/g, ' ')
    .trim()
    .slice(0, 180) || null
}

function messageForFailure(status: number, code?: string): { code: string; message: string } {
  if (status === 401) return { code: 'unauthorized', message: 'Kilo rejected the API key. Check the KILO_API_KEY secret.' }
  if (status === 402 || code === 'usage_limit_exceeded') return { code: 'credits_required', message: 'The Kilo account has insufficient credits for this request.' }
  if (status === 403) return { code: 'forbidden', message: 'The Kilo key does not have inference access or the model is restricted.' }
  if (status === 404 || code === 'model_not_allowed') return { code: 'model_unavailable', message: 'The selected model is unavailable or not permitted for this key.' }
  if (status === 429) return { code: 'rate_limited', message: 'Kilo rate-limited this request. Retry later; it was not automatically retried.' }
  if (status >= 500) return { code: 'gateway_unavailable', message: 'Kilo Gateway or its upstream provider is temporarily unavailable.' }
  return { code: 'request_failed', message: 'Kilo rejected the request. Review the model and request configuration.' }
}

export async function createKiloChatCompletion(input: {
  messages: KiloMessage[]
  maxTokens: number
  temperature?: number
  model?: string
  timeoutMs?: number
}): Promise<KiloCompletion> {
  const apiKey = getApiKey()
  if (!Array.isArray(input.messages) || input.messages.length === 0 || input.messages.length > 40) {
    throw new KiloGatewayError('Provide between 1 and 40 chat messages.', 'invalid_request')
  }
  const promptCharacters = input.messages.reduce((total, message) => {
    if (!message || !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string') {
      throw new KiloGatewayError('Each message must have a supported role and text content.', 'invalid_request')
    }
    return total + message.content.length
  }, 0)
  if (promptCharacters > 160_000) {
    throw new KiloGatewayError('The combined prompt exceeds the 160,000-character safety limit.', 'prompt_too_large')
  }
  if (!Number.isInteger(input.maxTokens) || input.maxTokens < 1) {
    throw new KiloGatewayError('maxTokens must be a positive integer.', 'invalid_request')
  }

  const outputTokenLimit = positiveInteger(
    process.env.KILO_MAX_OUTPUT_TOKENS,
    DEFAULT_MAX_OUTPUT_TOKENS,
    16_384,
  )
  if (input.maxTokens > outputTokenLimit) {
    throw new KiloGatewayError(
      `This request exceeds the configured output-token limit of ${outputTokenLimit}.`,
      'token_limit_exceeded',
    )
  }

  const model = input.model?.trim() || getKiloDefaultModel()
  if (!model || model.length > 200 || /[\\s\\u0000-\\u001f]/.test(model)) {
    throw new KiloGatewayError('The configured Kilo model ID is invalid.', 'invalid_model')
  }
  const temperature = input.temperature ?? 0.2
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new KiloGatewayError('temperature must be between 0 and 2.', 'invalid_request')
  }

  const timeoutMs = Math.min(
    positiveInteger(String(input.timeoutMs ?? DEFAULT_TIMEOUT_MS), DEFAULT_TIMEOUT_MS, 120_000),
    120_000,
  )
  const startedAt = Date.now()
  let response: Response

  try {
    response = await fetch(`${KILO_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: input.messages,
        max_tokens: input.maxTokens,
        temperature,
        stream: false,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new KiloGatewayError('Kilo request timed out. No automatic retry was attempted.', 'timeout')
    }
    throw new KiloGatewayError('Could not reach Kilo Gateway. Check the deployment network and try again.', 'network_error')
  }

  const bodyText = await response.text()
  let payload: KiloChatResponse | null = null
  try {
    payload = bodyText ? (JSON.parse(bodyText) as KiloChatResponse) : null
  } catch {
    payload = null
  }

  if (!response.ok) {
    const errorType = payload && typeof payload.error_type === 'string' ? payload.error_type : undefined
    const safeErrorType = errorType && /^[a-z0-9_.-]{1,64}$/i.test(errorType) ? errorType : undefined
    const mapped = messageForFailure(response.status, safeErrorType)
    const providerDetail = safeProviderErrorDetail(payload?.error)
      ?? safeProviderErrorDetail(payload?.message)
    const diagnostics = [
      safeErrorType ? `Kilo error type: ${safeErrorType}.` : null,
      providerDetail ? `Provider detail: ${providerDetail}` : null,
    ].filter(Boolean).join(' ')
    const message = diagnostics ? `${mapped.message} ${diagnostics}` : mapped.message
    throw new KiloGatewayError(message, mapped.code, response.status)
  }
  if (!payload || !Array.isArray(payload.choices) || !payload.choices[0]) {
    throw new KiloGatewayError('Kilo returned an invalid chat-completion response.', 'invalid_response', response.status)
  }

  const content = payload.choices[0].message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new KiloGatewayError('Kilo returned no text content for this request.', 'empty_response', response.status)
  }

  const usage = payload.usage ?? {}
  const costMicrodollars = safeCostMicrodollars(usage.cost_microdollars)
  const inputTokens = safeInteger(usage.prompt_tokens)
  const outputTokens = safeInteger(usage.completion_tokens)
  const provider = (payload.model || model).split('/')[0] || 'kilo'

  return {
    requestId: typeof payload.id === 'string' ? payload.id : null,
    model: typeof payload.model === 'string' ? payload.model : model,
    provider,
    text: content,
    inputTokens,
    outputTokens,
    totalTokens: safeInteger(usage.total_tokens) || inputTokens + outputTokens,
    costUsd: costMicrodollars == null ? null : costMicrodollars / 1_000_000,
    costMicrodollars,
    latencyMs: Math.max(0, Date.now() - startedAt),
    finishReason: typeof payload.choices[0].finish_reason === 'string'
      ? payload.choices[0].finish_reason
      : null,
    cacheWriteTokens: safeInteger(usage.cache_write_tokens),
    cacheHitTokens: safeInteger(usage.cache_hit_tokens),
    isByok: typeof usage.is_byok === 'boolean' ? usage.is_byok : null,
  }
}
