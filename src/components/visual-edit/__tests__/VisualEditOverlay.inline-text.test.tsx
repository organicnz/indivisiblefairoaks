// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { EditorialBody } from '@/components/editorial/EditorialBody';
import { parseHtml, serializeBlocks } from '@/lib/blocks';
import {
  container,
  getContentBySlugForEdit,
  mount,
  recreateRoot,
  renderPage,
  root,
  saveContent,
  toast,
  withPage,
} from './VisualEditOverlay.harness';
import { type OverlayMediaSelection, overlayMocks } from './VisualEditOverlay.mocks';

vi.mock('@/lib/actions/content', async () => {
  const { overlayMocks } = await import('./VisualEditOverlay.mocks');
  return overlayMocks.content;
});
vi.mock('@/lib/actions/crm', async () => {
  const { overlayMocks } = await import('./VisualEditOverlay.mocks');
  return overlayMocks.crm;
});
vi.mock('../CRMPanel', () => ({ CRMPanel: () => null }));
vi.mock('@/lib/actions/visual', async () => {
  const { overlayMocks } = await import('./VisualEditOverlay.mocks');
  return overlayMocks.visual;
});
vi.mock('sonner', async () => {
  const { overlayMocks } = await import('./VisualEditOverlay.mocks');
  return { toast: overlayMocks.toast };
});
vi.mock('@/components/layout/useEditContext', () => ({
  useEditContext: () => overlayMocks.editContext,
}));
vi.mock('@/components/admin/crm/composer/CRMMediaLibraryModal', () => ({
  CRMMediaLibraryModal: (props: {
    isOpen: boolean;
    onSelectMedia: (media: OverlayMediaSelection) => void | Promise<void>;
  }) => {
    if (props.isOpen) overlayMocks.mediaLibrary.onSelectMedia = props.onSelectMedia;
    return null;
  },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => overlayMocks.router,
  usePathname: () => overlayMocks.pathname.value,
}));
vi.mock('@/components/layout/visual-edit-store', () => ({
  registerVisualEditExitGuard: vi.fn(),
  useVisualEditMode: () => ({
    enabled: overlayMocks.visualMode.enabled,
    toggle: () => {
      overlayMocks.visualMode.enabled = !overlayMocks.visualMode.enabled;
    },
  }),
}));

describe('VisualEditOverlay — inline text and link editing', () => {
  it('toggles responsive viewport modes (desktop, tablet, mobile) and constrains layout', async () => {
    await withPage();

    const tabletBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Tablet viewport"]'
    );
    const mobileBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mobile viewport"]'
    );
    const desktopBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Desktop viewport"]'
    );

    expect(tabletBtn).not.toBeNull();
    expect(mobileBtn).not.toBeNull();
    expect(desktopBtn).not.toBeNull();
    expect(desktopBtn?.getAttribute('aria-pressed')).toBe('true');

    const main = document.querySelector('main');
    expect(main).not.toBeNull();

    await act(async () => {
      tabletBtn?.click();
    });

    expect(tabletBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(main?.style.maxWidth).toBe('768px');

    await act(async () => {
      mobileBtn?.click();
    });

    expect(mobileBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(main?.style.maxWidth).toBe('390px');

    await act(async () => {
      desktopBtn?.click();
    });

    expect(desktopBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(main?.style.maxWidth).toBe('');
  });

  it('renders rich in-place formatting toolbar on clicking editable text element', async () => {
    await withPage();

    const heading = document.querySelector('h2');
    expect(heading).not.toBeNull();

    await act(async () => {
      heading?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    const toolbar = container.querySelector('[data-inline-toolbar="true"]');
    expect(toolbar).not.toBeNull();

    // Check formatting buttons
    expect(toolbar?.querySelector('button[aria-label="Bold"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Italic"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Underline"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Strikethrough"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Inline Code"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Highlight"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Bullet list"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Numbered list"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Insert link"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Remove link"]')).toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Clear formatting"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Heading 2"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Heading 3"]')).not.toBeNull();
    expect(toolbar?.querySelector('button[aria-label="Paragraph"]')).not.toBeNull();

    // Word and character count badge
    expect(toolbar?.textContent).toMatch(/\d+w · \d+c/);
  });

  /**
   * A page whose only block is a paragraph containing a link.
   *
   * This is the shape that made a destination-only edit invisible: the session
   * element is the `<a>`, so `innerHTML` serializes "the guide" and says
   * nothing about where it points — and the paragraph, not the anchor, is the
   * block the model has to persist.
   */
  const linkedBody = '<p>Read <a href="/guide">the guide</a> today.</p>';

  const withLinkedPage = async () => {
    renderPage(linkedBody);
    getContentBySlugForEdit.mockResolvedValue({
      id: 7,
      title: 'About Us',
      slug: 'about',
      excerpt: null,
      type: 'page',
      status: 'publish',
      body: linkedBody,
      featured_image: null,
      metadata: {},
      updated_at: '2026-10-09T00:00:00Z',
    });
    await mount();
  };

  /** The link dialog is the same form for insert and edit; open it once here. */
  const openLinkDialogFromToolbar = async () => {
    const linkBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Insert link"]');
    await act(async () => {
      linkBtn?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const input = dialog?.querySelector<HTMLInputElement>('#link-url');
    if (!dialog || !input) throw new Error('expected the link dialog');
    return { dialog, input };
  };

  const activateHeading = async () => {
    const heading = document.querySelector<HTMLElement>('h2');
    if (!heading) throw new Error('expected the editable heading');
    await act(async () => {
      heading.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    return heading;
  };

  const openInlineLinkDialog = async () => {
    const heading = await activateHeading();
    return { heading, ...(await openLinkDialogFromToolbar()) };
  };

  const openExistingLinkDialog = async () => {
    const anchor = document.querySelector<HTMLAnchorElement>('main a');
    if (!anchor) throw new Error('expected the linked anchor');
    await act(async () => {
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    const range = document.createRange();
    range.selectNodeContents(anchor);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    const editLink = container.querySelector<HTMLButtonElement>('button[aria-label="Edit link"]');
    expect(editLink?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      editLink?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const input = dialog?.querySelector<HTMLInputElement>('#link-url');
    if (!dialog || !input) throw new Error('expected the edit-link dialog');
    return { anchor, dialog, input };
  };

  const selectHeadingText = (heading: HTMLElement) => {
    const text = heading.firstChild;
    if (!text) throw new Error('expected the heading text');
    const range = document.createRange();
    range.selectNodeContents(text);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const cancelLinkDialog = async (dialog: HTMLElement) => {
    const cancel = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Cancel'
    );
    if (!cancel) throw new Error('expected the link dialog cancel button');
    await act(async () => {
      cancel.click();
      // The overlay restores focus after Radix's focus scope releases.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };

  /** A DOM paste event with a clipboard, without constructing a DataTransfer. */
  const clipboardPaste = (html: string, text: string) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        getData: (type: string) => (type === 'text/html' ? html : text),
      },
    });
    return event;
  };

  const placeCaretInText = (element: HTMLElement, needle: string, offset: number) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const index = node.textContent?.indexOf(needle) ?? -1;
      if (index >= 0) {
        const range = document.createRange();
        range.setStart(node, index + offset);
        range.collapse(true);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        return;
      }
      node = walker.nextNode();
    }
    throw new Error(`expected to find "${needle}"`);
  };

  const placeCaretAtEnd = (element: HTMLElement) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const saveWithShortcut = async () => {
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true })
      );
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    });
  };

  const renderPublicBody = async (body: string) => {
    const publicContainer = document.createElement('div');
    document.body.appendChild(publicContainer);
    const publicRoot = createRoot(publicContainer);
    await act(async () => {
      publicRoot.render(<EditorialBody body={body} />);
    });
    return {
      publicContainer,
      cleanup: () => {
        act(() => publicRoot.unmount());
        publicContainer.remove();
      },
    };
  };

  const typeLinkValue = async (input: HTMLInputElement, value: string) => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setValue?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  const pressLinkEnter = async (input: HTMLInputElement) => {
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      input.dispatchEvent(enter);
    });
    return enter;
  };

  it('keeps the toolbar Inline Code command inline instead of converting the block', async () => {
    await withPage();
    const heading = await activateHeading();
    selectHeadingText(heading);
    const inlineCode = container.querySelector<HTMLButtonElement>(
      '[data-inline-toolbar="true"] button[aria-label="Inline Code"]'
    );
    expect(inlineCode).not.toBeNull();
    await act(async () => {
      inlineCode?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });

    expect(heading.innerHTML).toBe('<code>Mission</code>');
    saveContent.mockClear();
    await saveWithShortcut();
    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0]?.[0]?.body as string;
    expect(written).toContain('<h2 class="cw cw--h2"><code>Mission</code></h2>');
    expect(written).not.toContain('<pre');
  });

  it('converts a heading to a code block from the slash menu', async () => {
    await withPage();
    const heading = await activateHeading();
    selectHeadingText(heading);

    const slashButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Slash Commands"]'
    );
    expect(slashButton).not.toBeNull();
    await act(async () => {
      slashButton?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    await act(async () => {
      slashButton?.click();
    });
    window.getSelection()?.removeAllRanges();

    const codeCommand = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[role="option"]')
    ).find((button) => button.textContent?.includes('Code'));
    expect(codeCommand).toBeDefined();

    await act(async () => {
      codeCommand?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written).toContain('<pre class="cw-code"><code>Mission</code></pre>');
    expect(written).not.toContain('cw--h2');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('saves a highlight mark, reloads the stored body, and renders it in the public reader', async () => {
    const pageBody = '<h2 class="cw cw--h2">Mission</h2>';
    await withPage({ body: pageBody, rendered: pageBody });
    const heading = await activateHeading();
    selectHeadingText(heading);
    const highlight = container.querySelector<HTMLButtonElement>(
      '[data-inline-toolbar="true"] button[aria-label="Highlight"]'
    );
    expect(highlight).not.toBeNull();
    await act(async () => {
      highlight?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });

    expect(heading.innerHTML).toBe('<mark>Mission</mark>');
    saveContent.mockClear();
    await saveWithShortcut();
    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0]?.[0]?.body as string;
    expect(written).toContain('<h2 class="cw cw--h2"><mark>Mission</mark></h2>');
    expect(written).not.toContain('contenteditable');
    expect(written).not.toContain('visual-inline-active');

    // Reopen the overlay from the saved row, as a page reload does.
    await act(async () => {
      root.unmount();
    });
    document.querySelector('main')?.remove();
    renderPage(written);
    getContentBySlugForEdit.mockResolvedValue({
      id: 7,
      title: 'About Us',
      slug: 'about',
      excerpt: null,
      type: 'page',
      status: 'publish',
      body: written,
      featured_image: null,
      metadata: {},
      updated_at: '2026-10-10T00:00:00Z',
    });
    recreateRoot();
    await mount();
    const reopenedHeading = document.querySelector<HTMLElement>('h2');
    expect(reopenedHeading?.innerHTML).toBe('<mark>Mission</mark>');
    await act(async () => {
      reopenedHeading?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(reopenedHeading?.innerHTML).toBe('<mark>Mission</mark>');

    // Reload the stored body through the block parser/serializer, then render
    // it through the public reader used by pages and newsletters.
    const reloadedBody = serializeBlocks(parseHtml(written));
    expect(reloadedBody).toContain('<mark>Mission</mark>');
    const { publicContainer, cleanup } = await renderPublicBody(reloadedBody);
    try {
      const surface = publicContainer.querySelector('.cw.site-copy');
      expect(surface).not.toBeNull();
      expect(publicContainer.querySelector('h2')?.innerHTML).toBe('<mark>Mission</mark>');
      expect(publicContainer.querySelector('[contenteditable]')).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('derives pressed mark state from the shared selection format and hides highlight at a caret', async () => {
    const markedBody = '<h2 class="cw cw--h2"><mark>Mission</mark></h2>';
    await withPage({ body: markedBody, rendered: markedBody });
    const heading = await activateHeading();
    const highlight = () =>
      container.querySelector<HTMLButtonElement>(
        '[data-inline-toolbar="true"] button[aria-label="Highlight"]'
      );

    placeCaretInText(heading, 'Mission', 2);
    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(highlight()?.getAttribute('aria-pressed')).toBe('false');

    selectHeadingText(heading);
    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(highlight()?.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the surrounding marks when highlight is removed from a partial selection', async () => {
    const markedBody = '<h2 class="cw cw--h2"><mark>Hello</mark></h2>';
    await withPage({ body: markedBody, rendered: markedBody });

    const heading = await activateHeading();
    const text = heading.querySelector('mark')?.firstChild;
    if (!text) throw new Error('expected the highlighted heading text');
    const range = document.createRange();
    range.setStart(text, 1);
    range.setEnd(text, 4);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    expect(selection?.toString()).toBe('ell');

    const highlight = container.querySelector<HTMLButtonElement>(
      '[data-inline-toolbar="true"] button[aria-label="Highlight"]'
    );
    expect(highlight).not.toBeNull();
    await act(async () => {
      highlight?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });

    expect(heading.innerHTML).toBe('<mark>H</mark>ell<mark>o</mark>');
    expect(selection?.toString()).toBe('ell');

    saveContent.mockClear();
    await saveWithShortcut();
    expect(saveContent).toHaveBeenCalledTimes(1);
    const savedBody = saveContent.mock.calls[0]?.[0]?.body as string;
    expect(savedBody).toContain('<h2 class="cw cw--h2"><mark>H</mark>ell<mark>o</mark></h2>');
    expect(savedBody).not.toContain('contenteditable');
    expect(savedBody).not.toContain('visual-inline-active');

    const reloadedBody = serializeBlocks(parseHtml(savedBody));
    const { publicContainer, cleanup } = await renderPublicBody(reloadedBody);
    try {
      expect(publicContainer.querySelector('h2')?.innerHTML).toBe(
        '<mark>H</mark>ell<mark>o</mark>'
      );
    } finally {
      cleanup();
    }
  });

  it('pastes only sanitized inline runs into live page text and saves that shape', async () => {
    await withPage();

    const paragraph = document.querySelector<HTMLElement>('[data-visual-edit-root] p');
    if (!paragraph) throw new Error('expected the rendered paragraph');
    await act(async () => {
      paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(paragraph.contentEditable).toBe('true');
    placeCaretAtEnd(paragraph);

    const paste = clipboardPaste(
      '<h2 style="font-size:40px" class="leak" onclick="steal()">Heading <b>bold</b></h2>' +
        '<p>Para <span style="color:red">styled</span> ' +
        '<a href="https://indivisible.org/events">trusted</a> ' +
        '<a href="https://example.org/x">outside</a> ' +
        '<a href="javascript:alert(1)">bad</a></p>' +
        '<ul><li>One</li><li>Two</li></ul>' +
        '<script>alert(1)</script><style>p{display:none}</style>',
      'Heading bold Para styled trusted outside bad One Two'
    );
    await act(async () => {
      paragraph.dispatchEvent(paste);
    });

    // The browser must not insert its own markup; the shared pipeline does.
    expect(paste.defaultPrevented).toBe(true);
    const pasted = paragraph.innerHTML;
    expect(pasted).toContain('Heading <strong>bold</strong>');
    expect(pasted).toContain('<a href="https://indivisible.org/events">trusted</a>');
    expect(pasted).toContain('Para styled');
    expect(pasted).toContain('outside');
    expect(pasted).toContain('bad');
    // A block boundary is a blank line, including between list items; this is
    // one editable region, not a new block list.
    expect(pasted).toContain('One<br><br>Two');
    expect(paragraph.querySelector('h2, p, ul, li')).toBeNull();
    for (const forbidden of [
      'style=',
      'class="leak"',
      'onclick',
      '<script',
      '<style',
      'example.org',
      'javascript:',
    ]) {
      expect(pasted).not.toContain(forbidden);
    }

    saveContent.mockClear();
    await saveWithShortcut();

    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written).toContain('Heading <strong>bold</strong>');
    expect(written).toContain('href="https://indivisible.org/events"');
    expect(written).not.toContain('example.org');
    expect(written).not.toContain('javascript:');
    expect(written).not.toContain('font-size');
    expect(written).not.toContain('<script');
  });

  it('does not nest a pasted link inside a link in the paragraph', async () => {
    await withLinkedPage();

    const paragraph = document.querySelector<HTMLElement>('[data-visual-edit-root] p');
    if (!paragraph) throw new Error('expected the rendered paragraph');
    await act(async () => {
      paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(paragraph.contentEditable).toBe('true');
    placeCaretInText(paragraph, 'the guide', 3);

    const paste = clipboardPaste(
      '<p>Visit <a href="https://indivisible.org/events">events</a> today</p>',
      'Visit events today'
    );
    await act(async () => {
      paragraph.dispatchEvent(paste);
    });

    // The session started on the paragraph, but the caret is inside its link.
    expect(paste.defaultPrevented).toBe(true);
    expect(paragraph.querySelectorAll('a')).toHaveLength(1);
    expect(paragraph.querySelector('a a')).toBeNull();
    expect(paragraph.querySelector('a')?.getAttribute('href')).toBe('/guide');
    expect(paragraph.querySelector('a')?.textContent).toContain('Visit events today');

    await saveWithShortcut();
    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written.match(/<a /g)).toHaveLength(1);
    expect(written).not.toContain('indivisible.org');
  });

  it('pastes literal text into a code block', async () => {
    const codeBody = '<pre><code>const x = 1;</code></pre>';
    await withPage({ body: codeBody, rendered: codeBody });

    const pre = document.querySelector<HTMLElement>('[data-visual-edit-root] pre');
    if (!pre) throw new Error('expected the rendered code block');
    const code = pre.querySelector('code') ?? pre;
    await act(async () => {
      code.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(code.contentEditable).toBe('true');
    placeCaretAtEnd(code);

    const paste = clipboardPaste('<p><b>bold</b></p>', 'line one\nline two');
    await act(async () => {
      code.dispatchEvent(paste);
    });

    // A code block's model is text: the clipboard's marks must not enter it.
    expect(paste.defaultPrevented).toBe(true);
    expect(code.querySelector('strong, b')).toBeNull();
    expect(code.textContent).toContain('line one\nline two');

    saveContent.mockClear();
    await saveWithShortcut();
    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written).toContain('line one');
    expect(written).toContain('line two');
    expect(written).not.toContain('<strong>');
  });

  it('pastes into a link as inline marks only, without nesting another anchor', async () => {
    await withLinkedPage();

    const anchor = document.querySelector<HTMLAnchorElement>('main a');
    if (!anchor) throw new Error('expected the linked anchor');
    await act(async () => {
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(anchor.contentEditable).toBe('true');
    placeCaretAtEnd(anchor);

    const paste = clipboardPaste(
      '<p>Visit <b>now</b> <a href="https://indivisible.org/events">events</a> ' +
        '<a href="/donate">donate</a></p>',
      'Visit now events donate'
    );
    await act(async () => {
      anchor.dispatchEvent(paste);
    });

    expect(paste.defaultPrevented).toBe(true);
    // The edit is inside an existing anchor: links become their words, and the
    // original destination is the only anchor left.
    expect(anchor.querySelector('a')).toBeNull();
    expect(anchor.innerHTML).toContain('Visit <strong>now</strong> events donate');
    expect(anchor.getAttribute('href')).toBe('/guide');

    await saveWithShortcut();

    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written).toContain('href="/guide"');
    expect(written).toContain('<strong>now</strong>');
    expect(written).toContain('events donate');
    expect(written).not.toContain('indivisible.org/events');
    expect(written).not.toContain('/donate');
    expect(written.match(/<a /g)).toHaveLength(1);
  });

  it('removes the paste rule when the inline edit closes', async () => {
    await withPage();

    const paragraph = document.querySelector<HTMLElement>('[data-visual-edit-root] p');
    if (!paragraph) throw new Error('expected the rendered paragraph');
    await act(async () => {
      paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(paragraph.contentEditable).toBe('true');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(paragraph.contentEditable).not.toBe('true');

    // A closed session must not keep editing the page through a stale listener.
    const before = paragraph.innerHTML;
    const paste = clipboardPaste('<p>After close</p>', 'After close');
    await act(async () => {
      paragraph.dispatchEvent(paste);
    });

    expect(paste.defaultPrevented).toBe(false);
    expect(paragraph.innerHTML).toBe(before);
  });

  it('makes a link inside the page editable instead of following it', async () => {
    await withLinkedPage();

    const anchor = document.querySelector<HTMLAnchorElement>('main a');
    expect(anchor).not.toBeNull();

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    await act(async () => {
      anchor?.dispatchEvent(click);
    });

    // Navigation is an anchor's default action. Preventing it is what keeps the
    // organiser on the page they are editing rather than on its destination.
    expect(click.defaultPrevented).toBe(true);
    expect(anchor?.contentEditable).toBe('true');

    const toolbar = container.querySelector('[data-inline-toolbar="true"]');
    expect(toolbar).not.toBeNull();

    const range = document.createRange();
    range.selectNodeContents(anchor as Node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    const editLink = toolbar?.querySelector<HTMLButtonElement>('button[aria-label="Edit link"]');
    expect(editLink).not.toBeNull();
    expect(editLink?.getAttribute('aria-pressed')).toBe('true');
    expect(toolbar?.querySelector('button[aria-label="Remove link"]')).not.toBeNull();
  });

  it('makes a header navigation link editable without navigating', async () => {
    await withLinkedPage();

    const header = document.createElement('header');
    const nav = document.createElement('nav');
    const tab = document.createElement('a');
    tab.href = '/events';
    tab.textContent = 'Events';
    nav.appendChild(tab);
    header.appendChild(nav);
    document.body.insertBefore(header, document.body.firstChild);

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    await act(async () => {
      tab.dispatchEvent(click);
    });

    expect(click.defaultPrevented).toBe(true);
    expect(tab.contentEditable).toBe('true');

    const range = document.createRange();
    range.selectNodeContents(tab);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    await act(async () => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    const editLink = container.querySelector<HTMLButtonElement>(
      '[data-inline-toolbar="true"] button[aria-label="Edit link"]'
    );
    expect(editLink).not.toBeNull();
    expect(editLink?.getAttribute('aria-pressed')).toBe('true');

    // Header links are outside the saved block document. A commit must not
    // report a success the next render will erase.
    toast.error.mockClear();
    await act(async () => {
      tab.textContent = 'Events edited';
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true })
      );
    });

    expect(toast.error).toHaveBeenCalledWith(
      'This text is outside the saved page document, so it cannot be saved.'
    );
    expect(tab.textContent).toBe('Events');
    expect(tab.contentEditable).toBe('false');
  });

  it('commits an inline edit once when saved with the keyboard shortcut', async () => {
    /*
     * Cmd+S used to start `commitInlineEdit` and then immediately persist the
     * pre-edit `blocks` array. That second write raced the inline commit on the
     * same row version, so the text on screen could lose to the body behind it.
     */
    await withPage();

    const paragraph = document.querySelector<HTMLElement>('[data-visual-edit-root] p');
    if (!paragraph) throw new Error('expected the rendered paragraph');
    await act(async () => {
      paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(paragraph.classList.contains('visual-inline-active')).toBe(true);
    saveContent.mockClear();

    await act(async () => {
      paragraph.innerHTML = 'Intro copy, shortcut saved.';
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true })
      );
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    });

    expect(saveContent).toHaveBeenCalledTimes(1);
    expect(saveContent.mock.calls[0]?.[0]?.body).toContain('Intro copy, shortcut saved.');
  });

  it('leaves header controls functional so the editorial toggle still works', async () => {
    await withLinkedPage();

    const header = document.createElement('header');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = 'Editorial';
    header.appendChild(toggle);
    document.body.insertBefore(header, document.body.firstChild);

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    await act(async () => {
      toggle.dispatchEvent(click);
    });

    // The mode toggle, theme switch and menu are <button>s in the header.
    // Intercepting them would leave the editor unable to turn itself off.
    expect(click.defaultPrevented).toBe(false);
    expect(toggle.contentEditable).not.toBe('true');
    expect(container.querySelector('[data-inline-toolbar="true"]')).toBeNull();
  });

  it('persists an edited link destination to the paragraph that contains it', async () => {
    await withLinkedPage();

    const { dialog, input } = await openExistingLinkDialog();
    expect(dialog?.textContent).toContain('Edit link');
    expect(input.value).toBe('/guide');

    await typeLinkValue(input, 'https://indivisible.org/new-guide');

    const save = dialog?.querySelector<HTMLButtonElement>('button[data-confirm]');
    await act(async () => {
      save?.click();
    });

    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written).toContain('href="https://indivisible.org/new-guide"');
    // The block is the paragraph. Persisting the anchor's own innerHTML would
    // replace the paragraph with "the guide".
    expect(written).toContain('Read ');
    expect(written).toContain('today.');
  });

  it('refuses to edit a link whose anchor was replaced while the dialog was open', async () => {
    await withLinkedPage();

    const { anchor, dialog, input } = await openExistingLinkDialog();
    await typeLinkValue(input, 'https://indivisible.org/new-guide');

    // A page refresh or re-render can replace the anchor that opened this
    // dialog. The dialog must not write to the detached node or a new session.
    const replacement = document.createElement('a');
    replacement.href = '/guide';
    replacement.textContent = 'the guide';
    await act(async () => {
      anchor.replaceWith(replacement);
    });
    expect(anchor.isConnected).toBe(false);

    const save = dialog?.querySelector<HTMLButtonElement>('button[data-confirm]');
    expect(save).not.toBeNull();
    await act(async () => {
      save?.click();
    });

    expect(anchor.getAttribute('href')).toBe('/guide');
    expect(replacement.getAttribute('href')).toBe('/guide');
    expect(saveContent).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      'This link is no longer editable. Select it again to change its destination.'
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const fallback = document.querySelector<HTMLElement>('[data-editor-focus-fallback]');
    expect(fallback).not.toBeNull();
    expect(document.activeElement).toBe(fallback);
  });

  it('renders image action pill when clicking an image element instead of making it contentEditable', async () => {
    await withPage();

    const img = document.createElement('img');
    img.src = 'https://example.com/photo.jpg';
    img.alt = 'Protest photo';
    document.querySelector('main')?.appendChild(img);

    await act(async () => {
      img.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    expect(img.contentEditable).not.toBe('true');

    const imageToolbar = container.querySelector('[aria-label="Image asset controls"]');
    expect(imageToolbar).not.toBeNull();
    expect(imageToolbar?.textContent).toContain('Replace');
    expect(imageToolbar?.textContent).toContain('Upload');
    expect(imageToolbar?.textContent).toContain('Alt Text');
  });

  it('opens a link insert dialog instead of browser prompt when clicking the inline toolbar link button', async () => {
    await withPage();

    const { dialog } = await openInlineLinkDialog();
    expect(dialog.textContent).toContain('Insert link');
    expect(dialog.querySelector('input[type="url"]')).not.toBeNull();
    expect(dialog.querySelector('button[data-confirm]')).not.toBeNull();
  });

  it('keeps the link dialog open and reports an unsafe destination', async () => {
    await withPage();
    saveContent.mockClear();

    const { dialog, input } = await openInlineLinkDialog();
    await typeLinkValue(input, 'javascript:alert(1)');
    const enter = await pressLinkEnter(input);

    expect(enter.defaultPrevented).toBe(true);
    expect(dialog.textContent).toContain('Only http and https links are allowed');
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(saveContent).not.toHaveBeenCalled();
  });

  it('keeps the link dialog open and refuses an external host the sanitizer would delete', async () => {
    await withPage();
    saveContent.mockClear();

    const { heading, dialog, input } = await openInlineLinkDialog();
    await typeLinkValue(input, 'https://example.org/new-guide');
    const enter = await pressLinkEnter(input);

    expect(enter.defaultPrevented).toBe(true);
    expect(dialog.textContent).toContain(
      'Links to other sites are removed when the page is published. Link to a page on this site instead.'
    );
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(heading?.innerHTML).not.toContain('example.org');
    expect(saveContent).not.toHaveBeenCalled();
  });

  it('restores the inline selection before creating a link', async () => {
    await withPage();

    const heading = document.querySelector('h2');
    expect(heading).not.toBeNull();
    await act(async () => {
      heading?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(heading?.contentEditable).toBe('true');

    const text = heading?.firstChild;
    expect(text).not.toBeNull();
    const range = document.createRange();
    range.selectNodeContents(text as Node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    expect(selection?.toString()).toBe('Mission');

    const linkBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Insert link"]');
    await act(async () => {
      linkBtn?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });

    // The dialog has focus now. A real browser may drop the page selection;
    // the editor must have cloned it before that happened.
    selection?.removeAllRanges();
    expect(selection?.toString()).toBe('');

    const dialog = document.querySelector('[role="dialog"]');
    const input = dialog?.querySelector<HTMLInputElement>('#link-url');
    expect(input).not.toBeNull();
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setValue?.call(input, 'https://indivisible.org');
      input?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(input?.value).toBe('https://indivisible.org');

    const save = dialog?.querySelector<HTMLButtonElement>('button[data-confirm]');
    expect(save).not.toBeNull();
    expect(save?.disabled).toBe(false);

    await act(async () => {
      save?.click();
    });

    const anchor = heading?.querySelector<HTMLAnchorElement>('a');
    expect(anchor?.getAttribute('href')).toBe('https://indivisible.org');
    expect(anchor?.textContent).toBe('Mission');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(saveContent).toHaveBeenCalledTimes(1);
    expect(saveContent.mock.calls[0]?.[0]?.body).toContain(
      '<a href="https://indivisible.org">Mission</a>'
    );
  });

  it('refuses a stale link range instead of creating a link elsewhere', async () => {
    await withPage();

    const heading = await activateHeading();
    selectHeadingText(heading);
    const { dialog, input } = await openLinkDialogFromToolbar();
    await typeLinkValue(input, 'https://indivisible.org');

    // Removing the edited element detaches the captured range and takes the
    // inline session's element out of the document while the dialog is open.
    await act(async () => {
      heading.remove();
    });
    expect(heading.isConnected).toBe(false);

    const execCommand = vi.fn();
    const originalExecCommand = document.execCommand;
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    });

    try {
      const save = dialog?.querySelector<HTMLButtonElement>('button[data-confirm]');
      expect(save).not.toBeNull();
      await act(async () => {
        save?.click();
      });
    } finally {
      if (originalExecCommand) {
        Object.defineProperty(document, 'execCommand', {
          configurable: true,
          value: originalExecCommand,
        });
      }
    }

    expect(execCommand).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      'The selected text is no longer editable. Select it again to add a link.'
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const fallback = document.querySelector<HTMLElement>('[data-editor-focus-fallback]');
    expect(fallback).not.toBeNull();
    expect(document.activeElement).toBe(fallback);
  });

  it('restores the inline selection when the link dialog is cancelled', async () => {
    await withPage();

    const heading = await activateHeading();
    // jsdom only treats tabindex >= 0 as focusable; a browser also focuses
    // the live contentEditable heading with its default tabIndex of -1.
    heading.tabIndex = 0;
    selectHeadingText(heading);
    const { dialog } = await openLinkDialogFromToolbar();
    window.getSelection()?.removeAllRanges();
    await cancelLinkDialog(dialog);
    // The overlay restores focus after the modal's focus scope releases.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(window.getSelection()?.toString()).toBe('Mission');
    expect(document.activeElement).toBe(heading);
  });

  it('inserts an emoji at the remembered inline caret from the shared sidebar picker', async () => {
    await withPage();

    const heading = await activateHeading();
    heading.tabIndex = 0;
    placeCaretAtEnd(heading);
    await act(async () => {
      heading.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="Insert emoji"]');
    if (!trigger) throw new Error('expected the sidebar emoji trigger');
    await act(async () => {
      trigger.click();
    });
    const option = document.querySelector<HTMLButtonElement>(
      '[data-emoji-option][aria-label="grinning face emoji"]'
    );
    if (!option) throw new Error('expected the shared emoji picker');
    // A real browser drops the page selection when the search field takes
    // focus; the region must insert at the caret it remembered.
    act(() => {
      window.getSelection()?.removeAllRanges();
    });
    await act(async () => {
      option.click();
    });

    expect(heading.textContent).toBe('Mission😀');
    const badge = container.querySelector('[data-inline-toolbar="true"]')?.textContent ?? '';
    const count = badge.match(/(\d+)w · (\d+)c/);
    expect(count?.[2]).toBe(String('Mission😀'.length));
  });

  it('returns focus to the editor fallback when a cancelled link range is stale', async () => {
    await withPage();

    const heading = await activateHeading();
    selectHeadingText(heading);
    const { dialog } = await openLinkDialogFromToolbar();

    await act(async () => {
      heading.remove();
    });
    await cancelLinkDialog(dialog);

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const fallback = document.querySelector<HTMLElement>('[data-editor-focus-fallback]');
    expect(fallback).not.toBeNull();
    expect(document.activeElement).toBe(fallback);
  }, 90_000);

  it('restores the inline selection before a slash block command converts the model', async () => {
    await withPage();

    const heading = document.querySelector('h2');
    await act(async () => {
      heading?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    const text = heading?.firstChild;
    expect(text).not.toBeNull();
    const range = document.createRange();
    range.selectNodeContents(text as Node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    const slashButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Slash Commands"]'
    );
    expect(slashButton).not.toBeNull();
    const mouseDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    await act(async () => {
      slashButton?.dispatchEvent(mouseDown);
    });
    expect(mouseDown.defaultPrevented).toBe(true);

    await act(async () => {
      slashButton?.click();
    });
    selection?.removeAllRanges();
    expect(selection?.toString()).toBe('');

    const h3Command = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.includes('Heading 3')
    );
    expect(h3Command).toBeDefined();

    const execCommand = vi.fn(() => true);
    const originalExecCommand = document.execCommand;
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });

    try {
      await act(async () => {
        h3Command?.click();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    } finally {
      if (originalExecCommand) {
        Object.defineProperty(document, 'execCommand', {
          configurable: true,
          value: originalExecCommand,
        });
      } else {
        Reflect.deleteProperty(document, 'execCommand');
      }
    }

    expect(execCommand).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written).toContain('<h3 class="cw cw--h3">Mission</h3>');
    expect(written).not.toContain('<h2');
    expect(container.querySelector('[data-inline-toolbar="true"]')).toBeNull();
  }, 90_000);

  it('refuses a slash command after the captured text is removed', async () => {
    await withPage();

    const heading = document.querySelector('h2');
    expect(heading).not.toBeNull();
    if (!heading) throw new Error('expected the heading');
    await act(async () => {
      heading.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    const text = heading.firstChild;
    expect(text).not.toBeNull();
    const range = document.createRange();
    range.selectNodeContents(text as Node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    const slashButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Slash Commands"]'
    );
    expect(slashButton).not.toBeNull();
    await act(async () => {
      slashButton?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    await act(async () => {
      slashButton?.click();
    });
    selection?.removeAllRanges();

    await act(async () => {
      heading.remove();
    });
    expect(heading.isConnected).toBe(false);

    const h2Command = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.includes('Heading 2')
    );
    expect(h2Command).toBeDefined();

    await act(async () => {
      h2Command?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(saveContent).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      'The selected text is no longer editable. Select it again and retry.'
    );
    const fallback = document.querySelector<HTMLElement>('[data-editor-focus-fallback]');
    expect(fallback).not.toBeNull();
    expect(document.activeElement).toBe(fallback);
  });

  it('converts the edited inline block from the toolbar into the model with its typed text', async () => {
    await withPage();

    const heading = await activateHeading();
    await act(async () => {
      heading.innerHTML = 'Mission updated';
      heading.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const paragraphCommand = container.querySelector<HTMLButtonElement>(
      '[data-inline-toolbar="true"] button[aria-label="Paragraph"]'
    );
    expect(paragraphCommand).not.toBeNull();

    await act(async () => {
      paragraphCommand?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written).toContain('<p>Mission updated</p>');
    expect(written).not.toContain('cw--h2');
    expect(written).toContain('<form>');
    expect(toast.error).not.toHaveBeenCalled();
    expect(container.querySelector('[data-inline-toolbar="true"]')).toBeNull();
    expect(heading.contentEditable).not.toBe('true');
  });

  it('converts a heading to a quote block from the slash menu without nesting markup', async () => {
    await withPage();

    const heading = await activateHeading();
    selectHeadingText(heading);

    const slashButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Open Slash Commands"]'
    );
    expect(slashButton).not.toBeNull();
    await act(async () => {
      slashButton?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    await act(async () => {
      slashButton?.click();
    });
    window.getSelection()?.removeAllRanges();

    const quoteCommand = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[role="option"]')
    ).find((button) => button.textContent?.includes('Quote'));
    expect(quoteCommand).toBeDefined();

    await act(async () => {
      quoteCommand?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(saveContent).toHaveBeenCalledTimes(1);
    const written = saveContent.mock.calls[0][0].body as string;
    expect(written).toContain('<blockquote class="cw-quote"><p>Mission</p></blockquote>');
    expect(written).not.toContain('cw--h2');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('rolls back a failed conversion while keeping the typed text in the original block', async () => {
    await withPage();

    const heading = await activateHeading();
    await act(async () => {
      heading.innerHTML = 'Mission draft';
      heading.dispatchEvent(new Event('input', { bubbles: true }));
    });
    saveContent.mockResolvedValueOnce({ success: false, error: 'database offline' });

    const paragraphCommand = container.querySelector<HTMLButtonElement>(
      '[data-inline-toolbar="true"] button[aria-label="Paragraph"]'
    );
    expect(paragraphCommand).not.toBeNull();
    await act(async () => {
      paragraphCommand?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(toast.error).toHaveBeenCalledWith('Convert rolled back: could not sync with backend.');
    expect(saveContent.mock.calls[0][0].body as string).toContain('<p>Mission draft</p>');

    await saveWithShortcut();
    expect(saveContent).toHaveBeenCalledTimes(2);
    const restored = saveContent.mock.calls[1][0].body as string;
    expect(restored).toContain('<h2 class="cw cw--h2">Mission draft</h2>');
    expect(restored).not.toContain('<p>Mission draft</p>');
  });
});
