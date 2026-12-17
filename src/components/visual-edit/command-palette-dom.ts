import type { VisualEditLiveDataPoint } from './command-palette-catalog';

/**
 * Visual editor command palette DOM helpers.
 *
 * Owns two browser-facing effects for the palette: scanning the live DOM for
 * `[data-data-point]` nodes into one entry per key (the first occurrence wins
 * and its trimmed text is clipped to 48 characters), and spotlighting a
 * DataPoint by scrolling it into view and clicking it after the palette's
 * 300 ms close delay. It does not own command construction, filtering,
 * grouping, query/selection state, rendering or the palette's action
 * callbacks.
 */
export function scanLiveVisualDataPoints(root: ParentNode = document): VisualEditLiveDataPoint[] {
  const points: VisualEditLiveDataPoint[] = [];
  const elements = root.querySelectorAll<HTMLElement>('[data-data-point]');
  const seen = new Set<string>();
  for (const el of Array.from(elements)) {
    const name = el.getAttribute('data-data-point');
    if (name && !seen.has(name)) {
      seen.add(name);
      const text = el.textContent?.trim().slice(0, 48) || '';
      points.push({ name, preview: text });
    }
  }
  return points;
}

export function spotlightVisualDataPoint(name: string, root: ParentNode = document): void {
  const el = root.querySelector<HTMLElement>(`[data-data-point="${name}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }, 300);
}
