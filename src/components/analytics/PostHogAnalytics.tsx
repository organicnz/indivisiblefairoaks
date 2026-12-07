'use client';

import { useEffect } from 'react';
import { initAnalytics } from '@/lib/posthog';

/**
 * Initialises PostHog for the named journey events captured by
 * `captureAnalyticsEvent`.
 *
 * Pageviews are not captured at all: the product records named journey events
 * only. Sending `$pageview` here would add a per-navigation third-party request
 * for data nothing consumes.
 *
 * There is no session replay: the SDK is initialised with recording disabled,
 * and no code path starts it. Do Not Track and Global Privacy Control are
 * checked before the SDK loads in `@/lib/posthog`; no other analytics beacon is
 * mounted.
 *
 * It renders nothing. It sits in the root layout inside the `NEXT_E2E_BUILD`
 * guard, so a bundle built to be tested in a browser files no events against the
 * PostHog project.
 */
export function PostHogAnalytics() {
  useEffect(() => {
    void initAnalytics();
  }, []);

  return null;
}

export default PostHogAnalytics;
