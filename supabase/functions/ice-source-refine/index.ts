// @deno-types="npm:@supabase/supabase-js@^2.0.0"
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  buildChunkMessages,
  buildMessages,
  buildSynthesisMessages,
  chunkSourceText,
  parseChunkNotes,
  parseRefineResponse,
  MAX_CHUNKS,
  MAX_SOURCE_CHARS,
  SINGLE_CALL_CHARS,
  CHUNK_OVERLAP_CHARS,
  type ChunkNotes,
  type RefineInput,
  type RefineMode,
  type RefineResult,
} from './logic.ts'
import { readTextBody, RequestBodyTooLargeError } from '../_shared/request-body.ts'
import {
  cooldownActive,
  describeProviderCooldowns,
  type ProviderCooldown,
} from '../_shared/ice-provider-cooldown.ts'
import { runProviderChain, type RefineProvider } from '../_shared/ice-refine-attempts.ts'

const APP_URL = Deno.env.get('APP_URL') ?? 'https://indivisiblefairoaks.org'
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const ZAI_API_KEY = Deno.env.get('ZAI_API_KEY') ?? ''
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY') ?? ''
const ZAI_MODEL = Deno.env.get('ICE_ZAI_MODEL') ?? 'glm-4.5-flash'
const GROQ_MODEL = Deno.env.get('ICE_GROQ_MODEL') ?? 'llama-3.3-70b-versatile'
// The crawler can refine dozens of pages in one run, so this needs a higher
// ceiling than the interactive ICE case-brief endpoint. It stays per-IP and
// bounded; a single crawl otherwise exhausts the bucket partway through.
const RATE_MAX = positiveInt(Deno.env.get('ICE_REFINE_RATE_LIMIT_MAX'), 120, 500)
const RATE_MIN = positiveInt(Deno.env.get('ICE_REFINE_RATE_LIMIT_WINDOW_MIN'), 10, 60)
// 500k characters can be up to 2 MB in UTF-8; leave room for JSON metadata.
const MAX_REQUEST_BYTES = 2_500_000
const MAX_TEXT = MAX_SOURCE_CHARS
const MAX_TITLE = 300
const MAX_PARALLEL_PROVIDER_CALLS = 4
const PROVIDER_TIMEOUT_MS = 25_000
const ZAI_ENDPOINT = 'https://api.z.ai/api/paas/v4/chat/completions'
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'

type AnyClient = SupabaseClient<any>

function positiveInt(value: string | undefined, fallback: number, max: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  return Math.min(Math.floor(parsed), max)
}

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })

function corsHeaders(): HeadersInit {
  return {
    'access-control-allow-origin': APP_URL,
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'origin',
  }
}

function noStore(headers: HeadersInit): HeadersInit {
  return { ...headers, 'cache-control': 'no-store' }
}

function requestIp(request: Request): string {
  const real = request.headers.get('x-real-ip')?.trim()
  if (real) return real
  const forwarded = request.headers
    .get('x-forwarded-for')
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  return forwarded?.[forwarded.length - 1] ?? 'unknown'
}

function parsePayload(raw: unknown): RefineInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const body = raw as Record<string, unknown>
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  if (text.length < 20 || text.length > MAX_TEXT) return null

  let sourceUrl: string | null = null
  if (typeof body.sourceUrl === 'string' && body.sourceUrl.trim()) {
    try {
      const url = new URL(body.sourceUrl.trim())
      if (url.protocol !== 'https:') return null
      sourceUrl = url.toString().slice(0, 500)
    } catch {
      return null
    }
  }

  const sourceTitle =
    typeof body.sourceTitle === 'string'
      ? body.sourceTitle.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE) || null
      : null

  const mode: RefineMode = body.mode === 'refine' ? 'refine' : 'clean'

  return { text, sourceUrl, sourceTitle, mode }
}

async function checkRateLimit(client: AnyClient, ip: string): Promise<boolean> {
  const key = `refine:${ip}`
  const cutoff = new Date(Date.now() - RATE_MIN * 60_000).toISOString()
  const { error: insertError } = await client.from('search_rate_limit').insert({ ip: key })
  if (insertError) throw insertError
  const { count, error } = await client
    .from('search_rate_limit')
    .select('id', { count: 'exact', head: true })
    .eq('ip', key)
    .gt('created_at', cutoff)
  if (error) throw error
  return (count ?? 0) <= RATE_MAX
}

/**
 * Provider cooldowns for one request.
 *
 * Loaded before the first provider call and mutated as calls fail or succeed.
 * The map is per-request on purpose: two chunks inside one refine call must see
 * each other's 429 immediately, while the next cron tick reads the same facts
 * from `ice_provider_cooldowns` instead of a process-local cache that a cold
 * isolate would lose.
 *
 * Expired rows are loaded too. The gate ignores them (`cooldownActive` is the
 * only thing that skips a call), but the row is the only record of how many
 * consecutive refusals a provider has given. Filtering on `until > now()` here
 * would drop that history the moment a cooldown lapsed, so the next 429 would
 * start again at the 30-second floor instead of backing off further — the one
 * moment the escalation exists for.
 */
type CooldownState = {
  client: AnyClient
  rows: Map<string, ProviderCooldown>
}

async function loadCooldowns(client: AnyClient): Promise<CooldownState> {
  const state: CooldownState = { client, rows: new Map() }
  const { data, error } = await client
    .from('ice_provider_cooldowns')
    .select('provider, failures, kind, reason, until')
  if (error) {
    // Fail open: a missing table (migration not yet applied) or a read blip
    // must not stop the screen. The worst case is the old behaviour.
    console.error('[ice-source-refine] cooldown read failed', error.message)
    return state
  }
  for (const row of (data ?? []) as ProviderCooldown[]) {
    if (row?.provider) state.rows.set(row.provider, row)
  }
  return state
}

async function persistCooldown(state: CooldownState, row: ProviderCooldown) {
  state.rows.set(row.provider, row)
  const { error } = await state.client.from('ice_provider_cooldowns').upsert(
    {
      provider: row.provider,
      failures: row.failures,
      kind: row.kind,
      reason: row.reason,
      until: row.until,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'provider' }
  )
  if (error) console.error('[ice-source-refine] cooldown write failed', error.message)
}

/** A success anywhere in the chain retires both that provider and the batch gate. */
async function clearCooldown(state: CooldownState, provider: string) {
  state.rows.delete(provider)
  state.rows.delete('all')
  const { error } = await state.client
    .from('ice_provider_cooldowns')
    .delete()
    .in('provider', [provider, 'all'])
  if (error) console.error('[ice-source-refine] cooldown clear failed', error.message)
}

/**
 * The batch gate is derived, not counted: `all` is exactly the latest expiry
 * among the providers that are still cooling, so it cannot drift past a
 * provider that recovered and it cannot outlive the longest real cooldown.
 */
async function recordBatchCooldown(state: CooldownState) {
  const now = Date.now()
  const active = [...state.rows.values()].filter(
    (row) => row.provider !== 'all' && cooldownActive(row, now)
  )
  if (active.length === 0) return
  const latest = active.reduce((left, right) =>
    Date.parse(left.until) >= Date.parse(right.until) ? left : right
  )
  await persistCooldown(state, {
    provider: 'all',
    failures: Math.max(...active.map((row) => row.failures)),
    kind: active.some((row) => row.kind === 'quota') ? 'quota' : latest.kind,
    reason: describeProviderCooldowns(active, now).slice(0, 300),
    until: latest.until,
  })
}

function configuredProviders(): RefineProvider[] {
  return [
    {
      name: 'primary',
      key: ZAI_API_KEY,
      endpoint: ZAI_ENDPOINT,
      model: ZAI_MODEL,
      zai: true,
    },
    {
      name: 'fallback',
      key: GROQ_API_KEY,
      endpoint: GROQ_ENDPOINT,
      model: GROQ_MODEL,
      zai: false,
    },
  ].filter((provider) => Boolean(provider.key))
}

async function callWithFallback<T>(
  messages: ReturnType<typeof buildMessages>,
  parse: (raw: string) => T | null,
  // One entry per provider attempt. The caller has to tell a quota rejection
  // from a timeout from an unparseable reply; all three used to become the
  // same sentence, which left a standing outage with nothing to act on.
  attempts: string[],
  cooldowns: CooldownState
): Promise<T | null> {
  const result = await runProviderChain({
    messages,
    parse,
    providers: configuredProviders(),
    cooldowns: [...cooldowns.rows.values()],
    timeoutMs: PROVIDER_TIMEOUT_MS,
    onThrottle: async (provider, throttle, cooldown) => {
      console.error(
        `[ice-source-refine] ${provider.name} provider throttled`,
        `provider-${throttle.status}`,
        cooldown.kind,
        cooldown.reason
      )
      await persistCooldown(cooldowns, cooldown)
    },
    onSuccess: async (provider) => {
      await clearCooldown(cooldowns, provider.name)
    },
  })
  attempts.push(...result.attempts)
  if (result.throttled) await recordBatchCooldown(cooldowns)
  return result.value
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      while (true) {
        const index = next
        next += 1
        if (index >= items.length) return
        results[index] = await task(items[index], index)
      }
    }
  )
  await Promise.all(workers)
  return results
}

async function refineSingle(
  input: RefineInput,
  attempts: string[],
  cooldowns: CooldownState
): Promise<RefineResult | null> {
  return callWithFallback(
    buildMessages(input),
    (raw) => parseRefineResponse(raw, input.text, input.mode ?? 'clean', input.sourceTitle),
    attempts,
    cooldowns
  )
}

async function refineChunked(
  input: RefineInput,
  attempts: string[],
  cooldowns: CooldownState
): Promise<RefineResult | null> {
  const mode = input.mode ?? 'clean'
  const chunks = chunkSourceText(input.text, {
    overlap: mode === 'clean' ? 0 : CHUNK_OVERLAP_CHARS,
    lineSafe: mode === 'clean',
    maxChunks: MAX_CHUNKS,
  })
  if (!chunks || chunks.length === 0) return null

  if (mode === 'clean') {
    const results = await mapWithConcurrency(
      chunks,
      MAX_PARALLEL_PROVIDER_CALLS,
      (chunk) =>
        callWithFallback(
          buildMessages({ ...input, text: chunk, mode: 'clean' }),
                      (raw) => parseRefineResponse(raw, chunk, 'clean'),
            attempts,
            cooldowns
          )
    )
    // A single failed chunk means the endpoint did not read the whole page.
    // Fail instead of caching a clean extract that silently lost its tail.
    if (results.some((result) => result === null)) return null

    const selected = results
      .filter((result): result is RefineResult => Boolean(result?.isReport && result.text))
      .map((result) => result.text)
    if (selected.length === 0) return { isReport: false, text: '' }
    const text = selected.join('\n').trim()
    return text.length >= 40 ? { isReport: true, text } : null
  }

  const notes = await mapWithConcurrency(
    chunks,
    MAX_PARALLEL_PROVIDER_CALLS,
    (chunk, index) =>
      callWithFallback(
        buildChunkMessages(input, chunk, index, chunks.length),
        // The title is part of the prompt context, so a date or count repeated
        // from it is grounded even when that exact text is not in this chunk.
        (raw) => parseChunkNotes(raw, `${input.sourceTitle ?? ''}\n${chunk}`),
        attempts,
        cooldowns
      )
  )
  // Do not synthesize from a partial set of chunks. A summary that silently
  // omits the end of a long report is worse than no summary at all.
  if (notes.some((note) => note === null)) return null

  const reportNotes = notes
    .filter((note): note is ChunkNotes => Boolean(note?.isReport && note.notes))
    .map((note) => note.notes)
  if (reportNotes.length === 0) return { isReport: false, text: '' }

  return callWithFallback(
    buildSynthesisMessages(input, reportNotes),
    (raw) => parseRefineResponse(raw, input.text, 'refine', input.sourceTitle),
    attempts,
    cooldowns
  )
}

async function refine(
  input: RefineInput,
  attempts: string[],
  cooldowns: CooldownState
): Promise<{ text: string; isReport: boolean; mode: RefineMode } | null> {
  const mode = input.mode ?? 'clean'
  const result =
    input.text.length <= SINGLE_CALL_CHARS
      ? await refineSingle(input, attempts, cooldowns)
      : await refineChunked(input, attempts, cooldowns)
  return result ? { ...result, mode } : null
}

Deno.serve(async (request) => {
  const headers = corsHeaders()
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405, headers)

  const responseHeaders = noStore(headers)
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return json({ error: 'Source refinement is temporarily unavailable.' }, 503, responseHeaders)
  }

  let payload: unknown
  try {
    payload = JSON.parse(await readTextBody(request, MAX_REQUEST_BYTES))
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return json({ error: 'Invalid request.' }, 413, responseHeaders)
    }
    return json({ error: 'Invalid request.' }, 400, responseHeaders)
  }

  const input = parsePayload(payload)
  if (!input) return json({ error: 'Invalid source text.' }, 400, responseHeaders)

  // The scan calls this function server-to-server on every admitted batch.
  // Its requests arrive from the edge runtime's shared egress address, so the
  // per-IP bucket would treat one scheduled batch as one abusive client and
  // throttle the pipeline. A caller that already presents the service-role
  // key has passed the gateway's JWT verification and is the trusted scan.
  const authorization = request.headers.get('authorization') ?? ''
  const apikey = request.headers.get('apikey') ?? ''
  const serviceCall =
    Boolean(SERVICE_KEY) && (authorization === `Bearer ${SERVICE_KEY}` || apikey === SERVICE_KEY)

  const ip = requestIp(request).slice(0, 80)
  const client = createClient<any>(SUPABASE_URL, SERVICE_KEY)
  try {
    if (!serviceCall && !(await checkRateLimit(client, ip))) {
      return json({ error: 'Too many requests. Please try again later.' }, 429, responseHeaders)
    }
  } catch (error) {
    console.error(
      '[ice-source-refine] rate-limit check failed',
      error instanceof Error ? error.message : 'unknown-error'
    )
    return json({ error: 'Source refinement is temporarily unavailable.' }, 503, responseHeaders)
  }

  const attempts: string[] = []
  const cooldowns = await loadCooldowns(client)
  const result = await refine(input, attempts, cooldowns)
  if (!result) {
    // The caller is the scanner, already authenticated as the service role, so
    // the provider attempt list is not a public disclosure — and without it a
    // quota rejection, a timeout and an unparseable reply are one sentence.
    return json(
      {
        error: 'Source refinement is temporarily unavailable.',
        attempts: [...new Set(attempts)].slice(0, 6),
      },
      502,
      responseHeaders
    )
  }

  return json(
    {
      isReport: result.isReport,
      text: result.text,
      generatedBy: 'ai' as const,
      mode: result.mode,
      sourceUrl: input.sourceUrl,
    },
    200,
    responseHeaders
  )
})
