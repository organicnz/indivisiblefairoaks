// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { describeContentSaveValidation } from '@/components/admin/content/content-editor-model';

describe('content editor model', () => {
  it('names the content type in the missing-title refusal', () => {
    expect(describeContentSaveValidation({ title: '  ', type: 'post' }, false)).toBe(
      'Give the post a title before saving.'
    );
    expect(describeContentSaveValidation({ title: '', type: 'page' }, false)).toBe(
      'Give the page a title before saving.'
    );
  });

  it('refuses the placeholder document before the server is called', () => {
    expect(describeContentSaveValidation({ title: 'A title', type: 'post' }, true)).toBe(
      'Add some content before saving.'
    );
  });

  it('accepts a titled document with content', () => {
    expect(describeContentSaveValidation({ title: 'A title', type: 'post' }, false)).toBeNull();
  });
});
