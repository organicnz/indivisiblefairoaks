// @vitest-environment node

import { describe, expect, it } from 'vitest';

describe('ice watchdog workflow', () => {
  it('keeps a drill on the scheduled freshness definition', async () => {
    // The drill exists to exercise the alert channel without waking the
    // scanner. Dropping --require-runs along with --trigger would also drop the
    // scan-freshness check, letting a drill close the pipeline issue while the
    // scanner was stale. Only the wake may differ between the two paths.
    const workflow = await Bun.file('.github/workflows/ice-scan-watchdog.yml').text();

    // Read the base array as a whole. Order may change; each freshness flag
    // must be present, and the base must not carry the wake or a skip flag.
    // Matching the flags independently is what makes both directions true: a
    // reordered base passes, and a base with --trigger/--no-alerts/
    // --install-only fails.
    const base = workflow.match(/SCAN_ARGS=\(([^)]*)\)/)?.[1] ?? '';
    expect(base).toContain('--require-runs');
    expect(base).toMatch(/--max-age-min 60/);
    expect(base).toMatch(/--crawl-age-min 45/);
    expect(base).toMatch(/--discovery-age-min 60/);
    expect(base).not.toContain('--trigger');
    expect(base).not.toContain('--no-alerts');
    expect(base).not.toContain('--install-only');
    // The wake is added only inside the trigger conditional, not to the base
    // array. Read the block rather than pinning its whitespace or order.
    const triggerBlock =
      workflow.match(/if \[\[ .*SCAN_TRIGGER.*\]\]; then([\s\S]*?)fi/)?.[1] ?? '';
    expect(triggerBlock).toContain('--trigger');
    expect(triggerBlock).toContain('SCAN_ARGS');
    // The array must actually reach the script. Defining it and invoking the
    // script without it would pass the definition checks above while silently
    // dropping --require-runs and every threshold.
    expect(workflow).toMatch(
      /bun scripts\/check-ice-scan-health\.mjs\s+"\$\{SCAN_ARGS\[@\]\}"/
    );
    // Status 2 is the one status that unambiguously means an owner action; the
    // channel must not depend on the summary file being readable.
    expect(workflow).toContain('if [[ -z "$OWNER" && "$STATUS" == "2" ]]; then OWNER=1; fi');
  });
});
