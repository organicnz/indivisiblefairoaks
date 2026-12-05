/**
 * Persisted AI-provider cooldowns.
 *
 * The refine function used to treat every provider failure the same way: log
 * it, try the next provider, return 502. That is right for a timeout or a 500
 * and wrong for a 429, because a 429 says *when* trying again is pointless.
 * During the 2026-12 outage both providers were rate-limited for hours and the
 * five-minute intake asked them again on every tick — two called per candidate,
 * nine candidates per run, thirteen runs an hour — to re-learn the same answer.
 *
 * A cooldown is a timestamp, not a sleep. Each cron tick is a fresh edge
 * isolate, so an in-process timer would die with the request that set it; the
 * row lives in `ice_provider_cooldowns` and the next invocation reads it before
 * issuing anything. That is what makes "skip while cooling" true across
 * invocations rather than just within one.
 *
 * The duration has three inputs, in order of authority:
 *
 *   1. `Retry-After`, when the provider sends it — it is the provider's own
 *      statement of when it will answer again, and second-guessing it is how a
 *      client turns a rate limit into a longer ban.
 *   2. Consecutive failures, so a limit that does not clear backs off instead of
 *      probing every five minutes forever. The first refusal honours the header
 *      (or waits the 30s floor); from the second it is 5m, 10m, 20m, 40m ...
 *      capped at 6h. Escalation starts at the second refusal on purpose: the
 *      first is the provider stating a window, and second-guessing a 20-second
 *      Retry-After with a five-minute wait wastes most of it. A provider that
 *      keeps refusing gets the longer wait without being asked twice.
 *   3. A quota refusal (a 429 whose body says the account's quota is spent, or
 *      a 402) starts at 30 minutes rather than 5, because a request-pacing
 *      window is measured in seconds and a spent quota is measured in hours.
 *
 * The escalation state is the `failures` column, so it survives a cold isolate
 * too. A successful call deletes the row, which resets the escalation.
 */

export type ProviderThrottleKind = 'rate-limit' | 'quota';

export type ProviderCooldown = {
  provider: string;
  failures: number;
  kind: ProviderThrottleKind;
  reason: string;
  /** ISO timestamp; the provider is not called again before this. */
  until: string;
};

export type ProviderThrottle = {
  status: number;
  retryAfterSeconds: number | null;
  body: string;
};

/** A provider is never skipped for less than this after a refusal. */
export const PROVIDER_MIN_COOLDOWN_MS = 30_000;
export const PROVIDER_COOLDOWN_BASE_MS = 5 * 60_000;
export const PROVIDER_COOLDOWN_MAX_MS = 6 * 60 * 60_000;
export const PROVIDER_QUOTA_COOLDOWN_BASE_MS = 30 * 60_000;

/** A provider error body is for the operator, not an unbounded log line. */
export const MAX_PROVIDER_REASON_CHARS = 240;

/** `Retry-After` is either delta-seconds or an HTTP date. */
export function parseRetryAfterSeconds(value: string | null | undefined): number | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const seconds = Number(raw);
    return Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : null;
  }
  const date = Date.parse(raw);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.ceil((date - Date.now()) / 1_000));
}

/**
 * A spent quota is not a request-pacing window.
 *
 * Providers use 429 for both, and the actionable difference is in the body:
 * "rate limit reached ... try again in 20s" is pacing, while
 * `insufficient_quota`, "exceeded your current quota", Z.AI's "Insufficient
 * balance or no resource package. Please recharge." and Groq's "tokens per day
 * (TPD)" cap need a plan change and no amount of waiting inside the hour fixes
 * them. Only the body decides; a 429 with no body stays pacing, which is the
 * conservative reading (a shorter cooldown, so recovery is noticed sooner).
 *
 * The Z.AI and Groq messages are here because they were observed live on
 * 2026-12-05: both providers answered 429 for account reasons, not request
 * pacing, and calling that 'rate-limit' would have told the operator to wait
 * for a window that never opens.
 */
export function providerThrottleKind(status: number, body: string): ProviderThrottleKind {
  if (status === 402) return 'quota';
  if (
    /insufficient[_\s-]?(?:quota|balance)|exceeded\s+your\s+current\s+quota|quota\s+(?:has\s+been\s+)?exceeded|no\s+resource\s+package|please\s+recharge|billing|daily\s+limit|monthly\s+limit|tokens?\s+per\s+day|\(tpd\)|credit\s+balance|out\s+of\s+credits/i.test(
      body,
    )
  ) {
    return 'quota';
  }
  return 'rate-limit';
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** The wait a refusal buys, from its own header and the consecutive count. */
export function providerCooldownMs(input: {
  failures: number;
  retryAfterSeconds?: number | null;
  kind?: ProviderThrottleKind;
}): number {
  const failures = Math.max(1, Math.floor(input.failures));
  const base =
    input.kind === 'quota' ? PROVIDER_QUOTA_COOLDOWN_BASE_MS : PROVIDER_COOLDOWN_BASE_MS;
  // The first refusal waits the floor (or Retry-After); the exponential starts
  // at the second. The exponent is capped before the multiply so a corrupt
  // failure count cannot overflow into `Infinity` (which `clamp` would turn
  // into the max).
  const backoff =
    failures <= 1
      ? input.kind === 'quota'
        ? PROVIDER_QUOTA_COOLDOWN_BASE_MS
        : PROVIDER_MIN_COOLDOWN_MS
      : base * 2 ** Math.min(8, failures - 2);
  const retryMs =
    input.retryAfterSeconds === null || input.retryAfterSeconds === undefined
      ? 0
      : input.retryAfterSeconds * 1_000;
  // `max` rather than "retry-after wins": a provider that sends 2s while its
  // escalation says 40m is not a reason to probe it every two seconds.
  return clamp(
    Math.max(backoff, retryMs),
    PROVIDER_MIN_COOLDOWN_MS,
    PROVIDER_COOLDOWN_MAX_MS,
  );
}

export function nextProviderCooldown(input: {
  provider: string;
  previous?: ProviderCooldown;
  throttle: ProviderThrottle;
  now?: number;
}): ProviderCooldown {
  const now = input.now ?? Date.now();
  const failures = (input.previous?.failures ?? 0) + 1;
  const kind = providerThrottleKind(input.throttle.status, input.throttle.body);
  const wait = providerCooldownMs({
    failures,
    retryAfterSeconds: input.throttle.retryAfterSeconds,
    kind,
  });
  const detail = input.throttle.body
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_PROVIDER_REASON_CHARS);
  const reason = `provider-${input.throttle.status} ${kind}${
    detail ? `: ${detail}` : ''
  }`.slice(0, MAX_PROVIDER_REASON_CHARS);
  return {
    provider: input.provider,
    failures,
    kind,
    reason,
    until: new Date(now + wait).toISOString(),
  };
}

/**
 * The batch gate implied by the provider rows.
 *
 * `all` means "no provider can answer". Its expiry is the **earliest**
 * recovery among the cooling providers, not the latest: the first provider to
 * come back is the one the next run can use. Deriving it from the slowest left
 * a healthy fallback idle for the whole of a six-hour quota block on the
 * primary — measured live, a 22-minute gap between the fallback's expiry and
 * the gate opening.
 */
export function batchCooldownFrom(
  rows: readonly ProviderCooldown[],
  now = Date.now(),
): ProviderCooldown | null {
  const active = rows.filter((row) => row.provider !== 'all' && cooldownActive(row, now));
  if (active.length === 0) return null;
  const earliest = active.reduce((left, right) =>
    Date.parse(left.until) <= Date.parse(right.until) ? left : right,
  );
  return {
    provider: 'all',
    failures: Math.max(...active.map((row) => row.failures)),
    // One exhausted account makes the batch worth reporting as a quota even
    // when the other is merely pacing; the watchdog reads this kind.
    kind: active.some((row) => row.kind === 'quota') ? 'quota' : earliest.kind,
    // Provider names and windows, not raw provider bodies: this is the batch
    // line an operator reads, and the per-provider rows keep the detail.
    reason: active
      .map((row) => `${row.provider} ${row.kind} until ${row.until}`)
      .join('; ')
      .slice(0, 300),
    until: earliest.until,
  };
}

/** An unreadable `until` is not a reason to skip forever; it is not a cooldown. */
export function cooldownActive(row: ProviderCooldown | undefined, now = Date.now()): boolean {
  if (!row) return false;
  const until = Date.parse(row.until);
  return !Number.isNaN(until) && until > now;
}

export function activeCooldownMap(
  rows: readonly ProviderCooldown[],
  now = Date.now(),
): Map<string, ProviderCooldown> {
  const active = new Map<string, ProviderCooldown>();
  for (const row of rows) {
    if (cooldownActive(row, now)) active.set(row.provider, row);
  }
  return active;
}

/** The one-line summary the run detail and the watchdog print. */
export function describeProviderCooldowns(
  rows: readonly ProviderCooldown[],
  now = Date.now(),
): string {
  const active = [...activeCooldownMap(rows, now).values()].sort((left, right) =>
    left.until.localeCompare(right.until),
  );
  if (active.length === 0) return '';
  return active
    .map((row) => `${row.provider} until ${row.until} (${row.reason || row.kind})`)
    .join('; ');
}
