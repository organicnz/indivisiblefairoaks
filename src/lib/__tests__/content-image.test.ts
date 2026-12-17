// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  CONTENT_IMAGE_ACCEPT,
  CONTENT_IMAGE_ERROR_COPY,
  CONTENT_IMAGE_TYPES,
  contentImageExtension,
  contentImageFileError,
  contentImageRuleError,
  MAX_CONTENT_IMAGE_BYTES,
} from '@/lib/content-image';

/**
 * The shared upload rule.
 *
 * These assertions are deliberately about the *contract* rather than one
 * surface's copy, because the whole point of the module is that the inline
 * editor, the visual composer and the two server actions read it instead of
 * keeping their own version of the allowlist.
 */
describe('content image upload rules', () => {
  it('accepts exactly the four raster types', () => {
    expect(CONTENT_IMAGE_TYPES).toEqual(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    expect(CONTENT_IMAGE_ACCEPT).toBe('image/jpeg,image/png,image/webp,image/gif');

    for (const type of CONTENT_IMAGE_TYPES) {
      expect(contentImageFileError({ type, size: 1 })).toBeNull();
    }
  });

  it('refuses SVG even though the type starts with image/', () => {
    expect(contentImageFileError({ type: 'image/svg+xml', size: 100 })).toBe(
      'Image must be JPEG, PNG, WebP or GIF. SVG is not allowed.'
    );
    expect(contentImageFileError({ type: 'application/pdf', size: 100 })).toContain(
      'SVG is not allowed'
    );
  });

  it('refuses one byte over the limit and accepts the limit itself', () => {
    expect(contentImageFileError({ type: 'image/png', size: MAX_CONTENT_IMAGE_BYTES + 1 })).toBe(
      'Image must be 5MB or smaller.'
    );
    expect(contentImageFileError({ type: 'image/png', size: MAX_CONTENT_IMAGE_BYTES })).toBeNull();
  });

  it('keeps both established copy profiles under the same rules', () => {
    expect(CONTENT_IMAGE_ERROR_COPY.content).toEqual({
      type: 'Image must be JPEG, PNG, WebP or GIF. SVG is not allowed.',
      size: 'Image must be 5MB or smaller.',
    });
    expect(CONTENT_IMAGE_ERROR_COPY.crm).toEqual({
      type: 'Image must be JPEG, PNG, WebP or GIF. SVG is prohibited to prevent stored XSS.',
      size: 'Image must be 5MB or smaller',
    });
    expect(contentImageFileError({ type: 'image/svg+xml', size: 100 }, 'crm')).toBe(
      'Image must be JPEG, PNG, WebP or GIF. SVG is prohibited to prevent stored XSS.'
    );
    expect(
      contentImageFileError({ type: 'image/png', size: MAX_CONTENT_IMAGE_BYTES + 1 }, 'crm')
    ).toBe('Image must be 5MB or smaller');
    expect(
      contentImageFileError({ type: 'image/png', size: MAX_CONTENT_IMAGE_BYTES }, 'crm')
    ).toBeNull();
    expect(contentImageRuleError('type')).toBe(CONTENT_IMAGE_ERROR_COPY.content.type);
    expect(contentImageRuleError('size', 'crm')).toBe(CONTENT_IMAGE_ERROR_COPY.crm.size);
  });

  it('derives the stored extension from the MIME type, never the file name', () => {
    expect(contentImageExtension('image/jpeg')).toBe('jpg');
    expect(contentImageExtension('image/png')).toBe('png');
    expect(contentImageExtension('image/webp')).toBe('webp');
    expect(contentImageExtension('image/gif')).toBe('gif');
    // Unreachable behind the allowlist; still must not produce `svg`.
    expect(contentImageExtension('image/svg+xml')).toBe('png');
  });
});
