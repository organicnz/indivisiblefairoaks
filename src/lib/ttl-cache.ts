/**
 * A single-flight, time-bounded memo.
 *
 * The one caller is `/api/health`, whose crawl segment reads a view with seven
 * scalar subqueries. Uptime monitors can poll that anchor far more often than
 * the crawler it reports on can change — the jobs run every five to fifteen
 * minutes — so executing the view once per request spends database work to
 * re-derive the same answer. This keeps the answer for a few seconds, which is
 * invisible against the jobs' own cadence.
 *
 * Two properties are deliberate:
 *
 *   - **Single flight.** Concurrent callers share one in-progress load rather
 *     than each starting their own. A monitor burst is one query, not ten.
 *   - **A failure is not cached.** Rejecting resets the in-flight slot and
 *     leaves no value, so the next call retries instead of pinning an error for
 *     the whole TTL. For a health route that is the difference between a blip
 *     and a five-second outage that outlives its cause.
 */
export type TtlCache<T> = {
  get(): Promise<T>;
  clear(): void;
};

export function createTtlCache<T>(
  load: () => Promise<T>,
  ttlMs: number,
  now: () => number = Date.now
): TtlCache<T> {
  let cached: { at: number; value: T } | null = null;
  let inFlight: Promise<T> | null = null;

  return {
    get() {
      if (cached && now() - cached.at < ttlMs) return Promise.resolve(cached.value);
      if (!inFlight) {
        inFlight = load().then(
          (value) => {
            cached = { at: now(), value };
            inFlight = null;
            return value;
          },
          (error: unknown) => {
            inFlight = null;
            throw error;
          }
        );
      }
      return inFlight;
    },
    clear() {
      cached = null;
      inFlight = null;
    },
  };
}
