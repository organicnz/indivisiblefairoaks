/**
 * Draining one bounded intake batch without spending quota on a provider that
 * has already refused.
 *
 * The previous loop processed every candidate even after the first candidate
 * came back with `provider-429`. With nine candidates and two providers that is
 * eighteen rejected calls per run, every five minutes, for as long as the
 * limiter lasts. Rotating the candidates was correct — a provider fault must
 * not exhaust them — but rotation alone still asks the provider again on the
 * next candidate in the same batch.
 *
 * So the batch degrades in two steps:
 *
 *   1. If the whole provider chain was cooling when the run started, no
 *      candidate is touched at all; every one is `deferred` and stays pending.
 *   2. Otherwise the batch runs until a candidate reports a throttle. From that
 *      moment the candidates that have not started are `deferred` without a
 *      provider call. Candidates already in flight (at most `concurrency`)
 *      finish, because a request cannot be un-sent.
 *
 * A `deferred` candidate is not written, not charged and not hidden: it stays
 * `pending`, which is what "kept for the next run" means. That is why the
 * deferral path returns before the database work rather than recording a
 * decision.
 *
 * The classification is here too, next to the loop, because the two must agree:
 * a batch where the only attempted candidates were throttled is `deferred`, not
 * `failed`, and a batch where every attempted candidate failed for a reason
 * that is *not* throttling is still a failure. Collapsing those two is how a
 * provider quota became a red run every five minutes.
 */

import { mapWithConcurrency } from './ice-scan-http.ts';

export type IntakeBatchOutcome = {
  id: string;
  status: string;
  reason: string;
  reportId?: string;
  images?: number;
  imageErrors?: string[];
  aiUnavailable?: boolean;
  /** Set on a candidate the throttle gate skipped, so the summary can count it. */
  throttled?: boolean;
};

export type IntakeBatchOptions<T extends { id: string }> = {
  concurrency: number;
  deadline: number;
  /** The whole provider chain is cooling; no candidate may be attempted. */
  cooling?: boolean;
  coolingReason?: string;
  now?: () => number;
  process: (item: T) => Promise<IntakeBatchOutcome>;
};

export type IntakeBatchResult = {
  outcomes: IntakeBatchOutcome[];
  /** A throttle was observed (or the batch started cooling). */
  throttled: boolean;
  /** Candidates that reached the processor, including ones that failed. */
  attempted: number;
};

export const THROTTLE_DEFERRAL_REASON =
  'AI providers are rate-limited; candidate kept for the next run';
export const DEADLINE_DEFERRAL_REASON =
  'run deadline reached before this candidate started';

/**
 * Does this failure name a provider that refused for load/quota reasons?
 *
 * The refine function reports `primary: provider-429` / `primary: provider-402`
 * and, when a cooldown was already active, `primary: cooling down until ...`.
 * Any of those must trip the batch gate. A timeout (`provider-500`,
 * `empty-provider-response`, a socket error) must not: that is an outage, and
 * holding the batch for it would hide a real failure behind a deferral.
 */
export function isProviderThrottleReason(reason: string): boolean {
  return /provider-(?:402|429)\b|cooling down|providers? (?:are|is) rate-limited/i.test(reason);
}

export async function drainIntake<T extends { id: string }>(
  items: readonly T[],
  options: IntakeBatchOptions<T>,
): Promise<IntakeBatchResult> {
  const now = options.now ?? Date.now;
  let throttled = Boolean(options.cooling);

  const outcomes = await mapWithConcurrency(items, options.concurrency, async (item) => {
    if (now() >= options.deadline - 6_000) {
      return {
        id: item.id,
        status: 'deferred',
        reason: DEADLINE_DEFERRAL_REASON,
      } satisfies IntakeBatchOutcome;
    }
    if (throttled) {
      return {
        id: item.id,
        status: 'deferred',
        reason: options.coolingReason ?? THROTTLE_DEFERRAL_REASON,
        throttled: true,
      } satisfies IntakeBatchOutcome;
    }

    const outcome = await options.process(item);
    if (outcome.aiUnavailable && isProviderThrottleReason(outcome.reason)) {
      throttled = true;
    }
    return outcome;
  });

  return {
    outcomes,
    throttled,
    attempted: outcomes.filter((outcome) => outcome.status !== 'deferred').length,
  };
}

export type IntakePhaseStatus = 'ok' | 'degraded' | 'deferred' | 'failed';

export type IntakeSummary = {
  processed: number;
  reports: number;
  duplicates: number;
  rejected: number;
  retried: number;
  exhausted: number;
  deferred: number;
  throttleDeferred: number;
  images: number;
  throttled: boolean;
  throttleReason: string;
  fatal: string | null;
  status: IntakePhaseStatus;
};

const DECIDED_STATUSES = new Set(['report', 'duplicate', 'rejected', 'exhausted']);

/**
 * Count a batch and decide what it was.
 *
 * `failed` is reserved for the case where the batch tried and every attempt was
 * an AI outage that is **not** throttling — a 500, a timeout, an unparseable
 * reply. A throttle is `deferred` when nothing was decided, `degraded` when
 * some candidates were decided before it tripped, and never `failed`. That is
 * the distinction the run row, the watchdog and the issue body all read.
 */
export function summarizeIntake(
  outcomes: readonly IntakeBatchOutcome[],
  options: { throttled?: boolean; throttleReason?: string } = {},
): IntakeSummary {
  const count = (status: string) =>
    outcomes.filter((outcome) => outcome.status === status).length;
  const attempted = outcomes.filter((outcome) => outcome.status !== 'deferred');
  const decided = outcomes.filter((outcome) => DECIDED_STATUSES.has(outcome.status));
  const aiOutages = outcomes.filter((outcome) => outcome.aiUnavailable);
  const throttleOutcomes = outcomes.filter(
    (outcome) =>
      outcome.throttled === true ||
      (outcome.aiUnavailable && isProviderThrottleReason(outcome.reason)),
  );
  const throttled = Boolean(options.throttled) || throttleOutcomes.length > 0;
  const fatal =
    attempted.length > 0 &&
    decided.length === 0 &&
    aiOutages.length === attempted.length &&
    !throttled
      ? 'AI screen unavailable for every attempted candidate'
      : null;

  const status: IntakePhaseStatus = fatal
    ? 'failed'
    : // An empty batch has nothing to defer: the gate was closed, but no work
      // was waiting behind it.
      outcomes.length === 0
      ? 'ok'
      : throttled && decided.length === 0 && attempted.length === aiOutages.length
        ? 'deferred'
        : throttled
          ? 'degraded'
          : 'ok';

  const throttleReason =
    options.throttleReason ??
    throttleOutcomes.find((outcome) => outcome.reason)?.reason ??
    (throttled ? THROTTLE_DEFERRAL_REASON : '');

  return {
    processed: attempted.length,
    reports: count('report'),
    duplicates: count('duplicate'),
    rejected: count('rejected'),
    retried: count('retry'),
    exhausted: count('exhausted'),
    deferred: count('deferred'),
    throttleDeferred: outcomes.filter(
      (outcome) => outcome.status === 'deferred' && outcome.throttled,
    ).length,
    images: outcomes.reduce((total, outcome) => total + (outcome.images ?? 0), 0),
    throttled,
    throttleReason: throttleReason.slice(0, 300),
    fatal,
    status,
  };
}
