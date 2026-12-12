'use client';

import { useEffect, useRef, useState } from 'react';
import { isOwnImageUrl } from '@/lib/own-media';

export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * How long a typed URL must sit still before it is probed.
 *
 * Long enough that a pasted URL is measured once rather than once per
 * character, and short enough that the author has not moved on before the
 * dimensions land.
 */
const URL_PROBE_DEBOUNCE_MS = 600;

/** An absolute http(s) URL with a path — not a half-typed scheme or a bare host. */
const ABSOLUTE_IMAGE_URL = /^https?:\/\/[^\s/]+\/\S*$/i;

/**
 * The intrinsic size of an image already on the internet, or `null`.
 *
 * This path has no bytes — only a URL the author typed — and without a
 * measurement the block emits no `width` / `height`, so the image shifts the
 * page as it arrives. Probing with a detached `Image` closes that.
 *
 * `naturalWidth` / `naturalHeight` are metadata, not pixels, so this works for
 * a cross-origin URL without a CORS header — unlike reading the image into a
 * canvas, which would taint. The request is one the page was going to make
 * anyway to display the image, and the browser serves the second from cache.
 *
 * Deliberately `window.Image`: a module-level `Image` could be `next/image`.
 */
export function probeRemoteImageSize(url: string): Promise<ImageDimensions | null> {
  return new Promise((resolve) => {
    const probe = new window.Image();
    // Both outcomes are settled exactly once because a promise can only settle
    // once — that, and not the detachment below, is what stops a late second
    // event producing a second edit. Dropping the handlers releases the two
    // closures so they do not outlive the probe element.
    const settle = (result: ImageDimensions | null) => {
      probe.onload = null;
      probe.onerror = null;
      resolve(result);
    };
    probe.onload = () => {
      const { naturalWidth: width, naturalHeight: height } = probe;
      // A zero means a degenerate image, and `width="0"` renders nothing.
      settle(width > 0 && height > 0 ? { width, height } : null);
    };
    probe.onerror = () => settle(null);
    probe.src = url;
  });
}

/**
 * Measures an image URL after the author stops typing, once per URL.
 *
 * Shared by the inline image field and the visual composer's image inspector so
 * both write the same `width` / `height` metadata, from the same rule. Our own
 * uploads are already measured server-side from the bytes, so they are skipped.
 *
 * `onMeasured` is read through a ref: callers pass an inline arrow, and keying
 * the effect on it would re-run the probe on every parent render.
 */
export function useImageDimensionsProbe(
  value: string,
  onMeasured: (url: string, dimensions: ImageDimensions) => void
): void {
  const onMeasuredRef = useRef(onMeasured);
  useEffect(() => {
    onMeasuredRef.current = onMeasured;
  }, [onMeasured]);

  /** The URL most recently handed to the probe, so each one is tried once. */
  const [probed, setProbed] = useState<string | null>(null);

  useEffect(() => {
    // Our own uploads are already measured from the bytes, so probing them
    // would spend a request to learn what we already know.
    if (isOwnImageUrl(value)) return;
    if (!ABSOLUTE_IMAGE_URL.test(value)) return;
    if (probed === value) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void probeRemoteImageSize(value).then((dimensions) => {
        if (cancelled) return;
        setProbed(value);
        // A failed probe emits nothing: the block already holds `null` for both
        // dimensions, and writing `null` again would be a second undo step that
        // changes nothing.
        if (dimensions) onMeasuredRef.current(value, dimensions);
      });
    }, URL_PROBE_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, probed]);
}
