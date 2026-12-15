// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  editorialBodyPlainText,
  editorialBodyToEditorHtml,
  isBlockHtml,
} from '@/lib/editorial-body';

describe('isBlockHtml', () => {
  it('recognises the block tags the shared editor serializes', () => {
    expect(isBlockHtml('<p>One</p>')).toBe(true);
    expect(isBlockHtml('<h2>Heading</h2>')).toBe(true);
    expect(isBlockHtml('<ul><li>One</li></ul>')).toBe(true);
    expect(isBlockHtml('<figure><img src="/photo.jpg" alt=""></figure>')).toBe(true);
  });

  it('leaves ordinary prose and comparisons as text', () => {
    expect(isBlockHtml('First paragraph.\n\nSecond paragraph.')).toBe(false);
    expect(isBlockHtml('We need 2 < 3 volunteers.')).toBe(false);
    expect(isBlockHtml('<3 the chapter')).toBe(false);
    expect(isBlockHtml('<pricing update>')).toBe(false);
    expect(isBlockHtml('Email <a@example.org> today.')).toBe(false);
    expect(isBlockHtml('Read <a href="/events">the events page</a>.')).toBe(false);
  });
});

describe('editorialBodyToEditorHtml', () => {
  it('turns a legacy plain-text issue into one block per paragraph', () => {
    expect(editorialBodyToEditorHtml('First paragraph.\n\nSecond paragraph.')).toBe(
      '<p>First paragraph.</p><p>Second paragraph.</p>'
    );
  });

  it('escapes text and keeps a single newline inside a paragraph', () => {
    expect(editorialBodyToEditorHtml('One\nline & <tag>')).toBe(
      '<p>One<br>line &amp; &lt;tag&gt;</p>'
    );
  });

  it('leaves an existing block body unchanged', () => {
    expect(editorialBodyToEditorHtml('<h2>This month</h2><p>Body.</p>')).toBe(
      '<h2>This month</h2><p>Body.</p>'
    );
  });
});

describe('editorialBodyPlainText', () => {
  it('reduces block HTML to readable paragraphs', () => {
    const text = editorialBodyPlainText(
      '<h2>This month</h2><p>First <strong>important</strong> update.</p><p>Second<br>line.</p>'
    );

    expect(text).toBe('This month\n\nFirst important update.\n\nSecond\nline.');
  });

  it('turns list items into separate lines and decodes entities', () => {
    const text = editorialBodyPlainText('<ul><li>One &amp; two</li><li>Three &lt; four</li></ul>');

    expect(text).toContain('One & two');
    expect(text).toContain('Three < four');
    expect(text).not.toContain('<li>');
  });

  it('does not turn a legacy script or style block into email copy', () => {
    const text = editorialBodyPlainText(
      '<p>Visible copy.</p><script>alert("secret")</script><style>.hidden{}</style>'
    );

    expect(text).toBe('Visible copy.');
    expect(text).not.toContain('secret');
    expect(text).not.toContain('hidden');
  });

  it('decodes named entities and drops unclosed scripts in email copy', () => {
    expect(editorialBodyPlainText('<p>It&rsquo;s here &mdash; Caf&eacute;</p>')).toBe(
      'It\u2019s here \u2014 Caf\u00E9'
    );
    expect(editorialBodyPlainText('<p>Before<script>alert(1)')).toBe('Before');
  });

  it('keeps table cells and link destinations in email copy', () => {
    const table = editorialBodyPlainText('<table><tr><td>One</td><td>Two</td></tr></table>');
    expect(table).toContain('One | Two');

    expect(editorialBodyPlainText('<p>Read <a href="/events">the events page</a>.</p>')).toBe(
      'Read the events page (/events).'
    );
  });

  it('keeps legacy plain text byte-for-byte apart from trimming', () => {
    expect(editorialBodyPlainText('  First paragraph.\n\nSecond paragraph.  ')).toBe(
      'First paragraph.\n\nSecond paragraph.'
    );
    expect(editorialBodyPlainText('   ')).toBe('');
  });
});
