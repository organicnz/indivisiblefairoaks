/**
 * One provider chain with a cooldown gate, extracted so it can be tested
 * without a network or a Supabase client.
 *
 * `ice-source-refine` used to inline this loop, which meant the only way to see
 * whether a cooling provider was actually skipped was to run the deployed
 * function against a real 429. The loop is the part that spends quota, so it is
 * the part worth pinning: given a cooldown in the future, `fetch` must not be
 * called at all; given an expired one, it must be called once.
 *
 * The callbacks are the persistence seam. The edge function writes the cooldown
 * row and deletes it on success; the tests record what they were told. A
 * failure to persist is the caller's to log — this module never swallows it,
 * but it also never turns a provider answer into a thrown exception.
 */

import {
  activeCooldownMap,
  nextProviderCooldown,
  parseRetryAfterSeconds,
  providerCooldownMs,
  providerThrottleKind,
  type ProviderCooldown,
  type ProviderThrottle,
} from './ice-provider-cooldown.ts';

export type RefineProvider = {
  name: string;
  key: string;
  endpoint: string;
  model: string;
  zai: boolean;
};

/**
 * The part of `fetch` this module uses. Narrower than Bun's global on purpose:
 * the tests can supply a plain function without a `preconnect` member, and the
 * edge function's real `fetch` still satisfies it.
 */
export type ProviderFetch = (url: string, init: RequestInit) => Promise<Response>;

export type ProviderChainResult<T> = {
  value: T | null;
  attempts: string[];
  /** Every provider was skipped or refused; nothing else was tried. */
  throttled: boolean;
};

type ProviderCall =
  | { ok: true; content: string }
  | { ok: false; kind: 'http'; status: number; retryAfterSeconds: number | null; body: string }
  | { ok: false; kind: 'error'; error: string };

const MAX_ERROR_BODY_CHARS = 2_000;
const MAX_ATTEMPT_CHARS = 120;

function attemptText(value: string) {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_ATTEMPT_CHARS);
}

async function callProvider(
  provider: RefineProvider,
  messages: unknown,
  options: { fetchImpl: ProviderFetch; timeoutMs: number },
): Promise<ProviderCall> {
  let response: Response;
  try {
    response = await options.fetchImpl(provider.endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${provider.key}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: provider.model,
        messages,
        temperature: 0,
        max_tokens: 4_096,
        stream: false,
        ...(provider.zai ? { thinking: { type: 'disabled' } } : {}),
      }),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (error) {
    return {
      ok: false,
      kind: 'error',
      error: error instanceof Error ? error.message : 'network-error',
    };
  }

  const text = await response.text().catch(() => '');
  if (!response.ok) {
    return {
      ok: false,
      kind: 'http',
      status: response.status,
      retryAfterSeconds: parseRetryAfterSeconds(response.headers.get('retry-after')),
      body: text.slice(0, MAX_ERROR_BODY_CHARS),
    };
  }
  try {
    const data = JSON.parse(text) as { choices?: Array<{ message?: { content?: unknown } }> };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return { ok: false, kind: 'error', error: 'empty-provider-response' };
    }
    return { ok: true, content: content.trim() };
  } catch {
    return { ok: false, kind: 'error', error: 'unparseable-provider-response' };
  }
}

/**
 * Try each provider once, skipping any whose cooldown has not expired.
 *
 * `throttled` is true only when *every* configured provider was skipped or
 * refused — that is the signal the caller uses to hold the whole batch. One
 * provider cooling while the other answers is a normal fallback, not a batch
 * deferral.
 */
export async function runProviderChain<T>(input: {
  messages: unknown;
  parse: (raw: string) => T | null;
  providers: readonly RefineProvider[];
  cooldowns?: readonly ProviderCooldown[];
  now?: number;
  timeoutMs?: number;
  fetchImpl?: ProviderFetch;
  onThrottle?: (
    provider: RefineProvider,
    throttle: ProviderThrottle,
    cooldown: ProviderCooldown,
  ) => void | Promise<void>;
  onSuccess?: (provider: RefineProvider) => void | Promise<void>;
}): Promise<ProviderChainResult<T>> {
  const now = input.now ?? Date.now();
  const fetchImpl: ProviderFetch = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? 25_000;
  const cooling = activeCooldownMap(input.cooldowns ?? [], now);
  const attempts: string[] = [];
  let throttledCount = 0;

  for (const provider of input.providers) {
    const cooldown = cooling.get(provider.name);
    if (cooldown) {
      attempts.push(attemptText(`${provider.name}: cooling down until ${cooldown.until}`));
      throttledCount += 1;
      continue;
    }

    const outcome = await callProvider(provider, input.messages, { fetchImpl, timeoutMs });
    if (!outcome.ok && outcome.kind === 'http') {
      const isThrottle = outcome.status === 429 || outcome.status === 402;
      if (isThrottle) {
        const throttle: ProviderThrottle = {
          status: outcome.status,
          retryAfterSeconds: outcome.retryAfterSeconds,
          body: outcome.body,
        };
        const next = nextProviderCooldown({
          provider: provider.name,
          previous: cooldown ?? input.cooldowns?.find((row) => row.provider === provider.name),
          throttle,
          now,
        });
        cooling.set(provider.name, next);
        await input.onThrottle?.(provider, throttle, next);
        const retrySeconds = Math.round(
          (Date.parse(next.until) - now) / 1_000,
        );
        const kind = providerThrottleKind(outcome.status, outcome.body);
        attempts.push(
          attemptText(
            `${provider.name}: provider-${outcome.status}${kind === 'quota' ? ' quota' : ''}${
              Number.isFinite(retrySeconds) ? ` (retry ${retrySeconds}s)` : ''
            }`,
          ),
        );
        throttledCount += 1;
        continue;
      }
      attempts.push(attemptText(`${provider.name}: provider-${outcome.status}`));
      continue;
    }
    if (!outcome.ok) {
      attempts.push(attemptText(`${provider.name}: ${outcome.error}`));
      continue;
    }


    await input.onSuccess?.(provider);
    const parsed = input.parse(outcome.content);
    if (parsed) return { value: parsed, attempts, throttled: false };
    attempts.push(attemptText(`${provider.name}: unusable response`));
  }

  return {
    value: null,
    attempts,
    throttled: input.providers.length > 0 && throttledCount === input.providers.length,
  };
}

/** The wait a cooldown row represents, for reporting. */
export function cooldownRemainingSeconds(row: ProviderCooldown, now = Date.now()) {
  const until = Date.parse(row.until);
  if (Number.isNaN(until)) return null;
  return Math.max(0, Math.round((until - now) / 1_000));
}

/** Re-exported so callers do not import the same math from two places. */
export { providerCooldownMs };
