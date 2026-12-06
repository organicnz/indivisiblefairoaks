// @vitest-environment node

import { describe, expect, it } from 'vitest';

describe('ice watchdog workflow', () => {
  it('keeps a drill on the scheduled freshness definition', async () => {
    // The drill exists to exercise the alert channel without waking the
    // scanner. Dropping --require-runs along with --trigger would also drop the
    // scan-freshness check, letting a drill close the pipeline issue while the
    // scanner was stale. Only the wake may differ between the two paths.
    const workflow = await Bun.file('.github/workflows/ice-scan-watchdog.yml').text();

    // Order may change; the presence of the freshness flags in the base array
    // and the wake in the conditional may not.
    expect(workflow).toMatch(
      /SCAN_ARGS=\([^)]*--require-runs[^)]*--max-age-min 60[^)]*--crawl-age-min 45[^)]*--discovery-age-min 60[^)]*\)/
    );
    // The wake is added only inside the trigger conditional, not to the base
    // array. Read the block rather than pinning its whitespace or order.
    const triggerBlock =
      workflow.match(/if \[\[ .*SCAN_TRIGGER.*\]\]; then([\s\S]*?)fi/)?.[1] ?? '';
    expect(triggerBlock).toContain('--trigger');
    expect(triggerBlock).toContain('SCAN_ARGS');
    // Status 2 is the one status that unambiguously means an owner action; the
    // channel must not depend on the summary file being readable.
    expect(workflow).toContain('if [[ -z "$OWNER" && "$STATUS" == "2" ]]; then OWNER=1; fi');
  });
});
