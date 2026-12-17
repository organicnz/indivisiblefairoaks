// @vitest-environment jsdom-same-realm
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  scanLiveVisualDataPoints,
  spotlightVisualDataPoint,
} from '@/components/visual-edit/command-palette-dom';

describe('scanLiveVisualDataPoints', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('returns no entries when the root has no data points', () => {
    const root = document.createElement('div');
    root.innerHTML = '<span>Plain text</span><span data-other="ignored">Other</span>';

    expect(scanLiveVisualDataPoints(root)).toEqual([]);
  });

  it('dedupes by key, skips blank keys, trims previews and clips to 48 characters', () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <span data-data-point="gallery.hero.headline">  Democracy In Full View  </span>
      <span data-data-point="gallery.hero.headline">Second occurrence</span>
      <span data-data-point="">Empty key</span>
      <span data-data-point>Missing attribute value</span>
      <span data-data-point="long.label">${'x'.repeat(60)}</span>
      <span data-data-point="empty.label"></span>
      <span data-data-point="short.label">  trimmed  </span>
    `;

    expect(scanLiveVisualDataPoints(root)).toEqual([
      { name: 'gallery.hero.headline', preview: 'Democracy In Full View' },
      { name: 'long.label', preview: 'x'.repeat(48) },
      { name: 'empty.label', preview: '' },
      { name: 'short.label', preview: 'trimmed' },
    ]);
  });
});

describe('spotlightVisualDataPoint', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('scrolls the matching element and dispatches one click after the 300 ms delay', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    const target = document.createElement('button');
    target.setAttribute('data-data-point', 'gallery.hero.headline');
    target.textContent = 'Democracy';
    const scrollIntoView = vi.fn();
    Object.defineProperty(target, 'scrollIntoView', { value: scrollIntoView, configurable: true });
    const click = vi.fn();
    target.addEventListener('click', click);
    root.appendChild(target);
    document.body.appendChild(root);

    spotlightVisualDataPoint('gallery.hero.headline', root);

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(click).not.toHaveBeenCalled();
    vi.advanceTimersByTime(299);
    expect(click).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(click).toHaveBeenCalledTimes(1);
    const event = click.mock.calls[0][0] as MouseEvent;
    expect(event.bubbles).toBe(true);
    expect(event.cancelable).toBe(true);
  });

  it('does nothing for a missing element and stays inside the supplied root', () => {
    vi.useFakeTimers();
    const outside = document.createElement('button');
    outside.setAttribute('data-data-point', 'gallery.hero.headline');
    const outsideScroll = vi.fn();
    Object.defineProperty(outside, 'scrollIntoView', {
      value: outsideScroll,
      configurable: true,
    });
    document.body.appendChild(outside);
    const otherRoot = document.createElement('div');
    document.body.appendChild(otherRoot);

    spotlightVisualDataPoint('gallery.hero.headline', otherRoot);
    spotlightVisualDataPoint('not.present', otherRoot);

    expect(outsideScroll).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
