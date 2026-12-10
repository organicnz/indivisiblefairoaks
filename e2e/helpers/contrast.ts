/**
 * WCAG contrast helpers for the browser gates.
 *
 * `getComputedStyle` can return `rgb()`/`rgba()` or, after a `color-mix()`,
 * `color(srgb ...)`. Both forms reach these helpers, so the parser normalises
 * the second to 0..255 instead of reading 0.95 as a near-black channel.
 */
export function parseRgb(value: string): [number, number, number] {
  const channels = (value.match(/\d+(?:\.\d+)?/g) ?? []).slice(0, 3).map(Number);
  const [r = 0, g = 0, b = 0] = channels;
  if (value.trimStart().startsWith('color(srgb')) {
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }
  return [r, g, b];
}

export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(parseRgb(foreground));
  const second = relativeLuminance(parseRgb(background));
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}
