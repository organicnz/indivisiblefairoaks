import { untrustedLinkReason } from '@/lib/trusted-links';

/**
 * The one copy and rule set for the text fields a block editor shows.
 *
 * The inline editor and the visual composer's inspector edit the same block
 * model but present it differently. Their labels are allowed to differ; the
 * field's meaning, placeholder and validation are not. Keeping all three here
 * means a change to what "Destination" accepts reaches both surfaces without
 * either one growing its own copy of the rule.
 */
export const BLOCK_TEXT_FIELD_SPECS = {
  'button-label': {
    label: 'Label',
    inspectorLabel: 'Button Label',
    placeholder: undefined,
    inspectorPlaceholder: undefined,
  },
  'button-destination': {
    label: 'Destination',
    inspectorLabel: 'Destination URL',
    placeholder: '/contact',
    inspectorPlaceholder: '/contact',
  },
  'image-alt': {
    label: 'Alt text',
    inspectorLabel: 'Alt Text',
    placeholder: 'Describe the image for screen readers',
    inspectorPlaceholder: 'Describe image for accessibility',
  },
  'image-caption': {
    label: 'Caption',
    inspectorLabel: 'Caption',
    placeholder: 'Optional',
    inspectorPlaceholder: 'Optional image caption',
  },
} as const;

export type BlockTextFieldName = keyof typeof BLOCK_TEXT_FIELD_SPECS;

/** The labels the media field uses on both surfaces. */
export const BLOCK_IMAGE_FIELD_COPY = {
  label: 'Image',
  inspectorLabel: 'Image URL',
  hint: 'JPEG, PNG, WebP or GIF, up to 5MB',
  urlPlaceholder: 'https://...',
} as const;

/**
 * Why a button destination would not survive publishing, or `null` when it
 * will. The sanitizer and this check share `isTrustedLinkHref` through
 * `untrustedLinkReason`, so the warning can never be stricter than the publish
 * step that removes the link.
 */
export function buttonHrefWarning(href: string): string | null {
  if (!href.trim()) return null;
  return untrustedLinkReason(href);
}

/**
 * Why an image without alt text needs it, or `null` when the block is fine.
 *
 * A nudge rather than a block: the serializer is shared with content the editor
 * did not author, and a legacy image must still round-trip.
 */
export function imageAltWarning(src: string, alt: string): string | null {
  return src.trim() && !alt.trim()
    ? 'Add alt text so this image is described to screen reader users.'
    : null;
}
