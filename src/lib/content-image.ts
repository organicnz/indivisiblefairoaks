/**
 * The one set of rules for a raster image upload.
 *
 * Three surfaces upload an image — the inline block editor, the visual
 * composer's image inspector and the overlay media panel — and two server
 * actions accept one. The client checks first so the author gets an immediate
 * message; each action checks again, because a client check is a convenience,
 * not a control. Both read this module, so the allowlist, the byte limit, the
 * stored extension and the words cannot drift apart.
 *
 * SVG is excluded deliberately: it is active content that executes on the
 * storage origin under the site's own CSP, so an uploaded SVG is stored XSS
 * against every page that references it. There is no sanitiser here that would
 * make an SVG safe to serve from the site's own domain.
 */

export const CONTENT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

type ContentImageType = (typeof CONTENT_IMAGE_TYPES)[number];

/** The `accept` attribute for a file input, derived from the allowlist. */
export const CONTENT_IMAGE_ACCEPT = CONTENT_IMAGE_TYPES.join(',');

export const MAX_CONTENT_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * The one refusal message per rule.
 *
 * A surface may add its own framing, but the reason a file was refused is the
 * same sentence everywhere — screen reader, inline editor and composer.
 */
const CONTENT_IMAGE_TYPE_ERROR = 'Image must be JPEG, PNG, WebP or GIF. SVG is not allowed.';
const CONTENT_IMAGE_SIZE_ERROR = 'Image must be 5MB or smaller.';

/** The stored extension for each allowed type. Never taken from the file name. */
const CONTENT_IMAGE_EXT: Readonly<Record<ContentImageType, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/**
 * Why this file cannot be uploaded, or `null` when it can.
 *
 * Takes the two fields it reads rather than a `File`, so the server actions,
 * the client controller and a test can all call it with the same rule.
 */
export function contentImageFileError(file: { type: string; size: number }): string | null {
  if (!CONTENT_IMAGE_TYPES.includes(file.type as ContentImageType)) {
    return CONTENT_IMAGE_TYPE_ERROR;
  }
  if (file.size > MAX_CONTENT_IMAGE_BYTES) return CONTENT_IMAGE_SIZE_ERROR;
  return null;
}

/**
 * The extension to write for a validated type.
 *
 * Derived from the MIME type, not the file name: a PNG called `photo.svg` must
 * not be stored as an SVG, and the bucket's own policy is the second line of
 * defence rather than the first. An unknown type falls back to `png`; it is
 * unreachable behind `contentImageFileError`, but a path builder should not
 * throw on it.
 */
export function contentImageExtension(type: string): string {
  return CONTENT_IMAGE_EXT[type as ContentImageType] ?? 'png';
}
