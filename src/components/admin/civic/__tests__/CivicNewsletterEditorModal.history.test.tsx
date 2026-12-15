// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CivicNewsletterEditorModal } from '@/components/admin/civic/CivicNewsletterEditorModal';
import { newsletterDraftFrom } from '@/components/admin/news/newsletter-editor-model';
import { newsletterRecoveryScope } from '@/components/admin/news/useNewsletterEditor';
import { type CivicNewsletterRecord, saveCivicNewsletter } from '@/lib/actions/civic';
import { sendCivicNewsletterTest } from '@/lib/actions/civic-newsletter-broadcast';
import { readDraft, writeDraft } from '@/lib/draft-recovery';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const checkContentLinks = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/actions/civic', () => ({ saveCivicNewsletter: vi.fn() }));
vi.mock('@/lib/actions/civic-newsletter-broadcast', () => ({ sendCivicNewsletterTest: vi.fn() }));
vi.mock('@/lib/actions/content-links', () => ({ checkContentLinks }));
vi.mock('sonner', () => ({ toast }));

const newsletter: CivicNewsletterRecord = {
  slug: 'summer-bulletin',
  title: 'Summer Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing update.',
  body: '<p>Original body.</p>',
  pdf_url: null,
  archive_url: null,
  topics: ['Election Defense'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00Z',
};

function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const propsKey = Object.keys(input).find((key) => key.startsWith('__reactProps$'));
  if (!propsKey) throw new Error('React props were not attached to the input');
  const props = (
    input as unknown as Record<
      string,
      { onChange?: (event: { target: { value: string } }) => void }
    >
  )[propsKey];
  if (!props?.onChange) throw new Error('input has no onChange handler');
  props.onChange({ target: { value } });
}

const blockList = () =>
  document.querySelector<HTMLElement>('ul[aria-label="Full issue content blocks"]');

const firstEditable = () => {
  const list = blockList();
  const editable = list?.querySelector<HTMLElement>('[contenteditable="true"]');
  if (!editable) throw new Error('expected a newsletter block editable');
  return editable;
};

const titleInput = () => {
  const input = document.querySelector<HTMLInputElement>('#civic-news-title');
  if (!input) throw new Error('expected a bulletin title input');
  return input;
};

const footerButton = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

describe('CivicNewsletterEditorModal history and recovery', () => {
  let container: HTMLDivElement;
  let root: Root;
  const saveNewsletter = vi.mocked(saveCivicNewsletter);
  const sendTest = vi.mocked(sendCivicNewsletterTest);

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    saveNewsletter.mockReset();
    saveNewsletter.mockResolvedValue({ success: true, data: newsletter });
    sendTest.mockReset();
    sendTest.mockResolvedValue({ success: true, testRecipient: 'admin@example.org' });
    checkContentLinks.mockReset();
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [], checked: 0 } });
    toast.success.mockReset();
    toast.error.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.localStorage.clear();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  const render = async (row: CivicNewsletterRecord | null, onClose = vi.fn()) => {
    await act(async () => {
      root.render(
        <CivicNewsletterEditorModal
          isOpen={true}
          onClose={onClose}
          newsletter={row}
          onSaved={vi.fn()}
        />
      );
    });
    return onClose;
  };

  const typeTitle = async (value: string) => {
    await act(async () => {
      setInputValue(titleInput(), value);
    });
  };

  const typeBody = async (html: string) => {
    const editable = firstEditable();
    await act(async () => {
      editable.focus();
      editable.innerHTML = html;
      editable.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Let the shared block bridge commit the typed burst to the document.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
  };

  const pressShortcut = async (key: string, shiftKey = false) => {
    await act(async () => {
      firstEditable().dispatchEvent(
        new KeyboardEvent('keydown', {
          key,
          ctrlKey: true,
          shiftKey,
          bubbles: true,
          cancelable: true,
        })
      );
    });
  };

  it('undoes and redoes title and rich body edits from the keyboard, footer and shared toolbar', async () => {
    await render(newsletter);

    await typeTitle('Updated bulletin');
    expect(titleInput().value).toBe('Updated bulletin');

    const footerUndo = footerButton('Undo last bulletin change');
    const footerRedo = footerButton('Redo last undone bulletin change');
    expect(footerUndo?.disabled).toBe(false);
    expect(footerRedo?.disabled).toBe(true);

    await act(async () => {
      footerUndo?.click();
    });
    expect(titleInput().value).toBe('Summer Bulletin');
    expect(footerRedo?.disabled).toBe(false);

    await act(async () => {
      footerRedo?.click();
    });
    expect(titleInput().value).toBe('Updated bulletin');

    await typeBody('Edited body.');
    const undoButton = blockList()?.querySelector<HTMLButtonElement>('button[aria-label="Undo"]');
    expect(undoButton).not.toBeNull();
    expect(undoButton?.disabled).toBe(false);

    // Keyboard history inside the contenteditable addresses the bulletin draft,
    // not the browser's DOM history.
    await pressShortcut('z');
    expect(firstEditable().textContent).toContain('Original body.');
    expect(titleInput().value).toBe('Updated bulletin');

    await pressShortcut('z', true);
    expect(firstEditable().textContent).toContain('Edited body.');

    // The shared rich toolbar inherits the same controls through the provider.
    // Re-query after an external replacement: restoring blocks may remount the
    // block's DOM, including its toolbar buttons.
    await act(async () => {
      blockList()
        ?.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')
        ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(firstEditable().textContent).toContain('Original body.');
    const redoButton = blockList()?.querySelector<HTMLButtonElement>('button[aria-label="Redo"]');
    expect(redoButton?.disabled).toBe(false);
    await act(async () => {
      blockList()
        ?.querySelector<HTMLButtonElement>('button[aria-label="Redo"]')
        ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(firstEditable().textContent).toContain('Edited body.');
  });

  it('keeps an emoji insertion as its own undo step at the remembered caret', async () => {
    await render(newsletter);
    const editable = firstEditable();
    await typeBody('Join us');
    // Flush the typing burst before picking an emoji.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });

    await act(async () => {
      editable.focus();
      const range = document.createRange();
      range.selectNodeContents(editable);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    const trigger = blockList()?.querySelector<HTMLButtonElement>(
      'button[aria-label="Insert emoji"]'
    );
    await act(async () => {
      trigger?.click();
    });
    const picker = document.querySelector<HTMLElement>('[data-emoji-picker="true"]');
    if (!picker) throw new Error('emoji picker did not open');
    const search = picker.querySelector<HTMLInputElement>('input[aria-label="Search emoji"]');
    if (!search) throw new Error('emoji picker search did not render');
    await act(async () => {
      setInputValue(search, 'grinning face');
    });
    const option = picker.querySelector<HTMLButtonElement>(
      'button[aria-label="grinning face emoji"]'
    );
    if (!option) throw new Error('emoji picker did not render the grinning face option');
    await act(async () => {
      option.click();
    });
    // Let the block bridge commit the discrete emoji update.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
    expect(firstEditable().textContent).toBe('Join us😀');
    expect(document.activeElement).toBe(firstEditable());

    await pressShortcut('z');
    expect(firstEditable().textContent).toBe('Join us');
    await pressShortcut('z', true);
    expect(firstEditable().textContent).toBe('Join us😀');
  });

  it('offers a stored draft without applying it, restores on accept, and clears on save', async () => {
    const scope = newsletterRecoveryScope(newsletter.slug);
    const stored = {
      ...newsletterDraftFrom(newsletter),
      title: 'Recovered bulletin',
      body: '<p>Recovered body.</p>',
    };
    writeDraft(scope, JSON.stringify(stored));

    await render(newsletter);

    const notice = document.querySelector<HTMLElement>('[data-testid="draft-recovery-notice"]');
    expect(notice).not.toBeNull();
    expect(notice?.textContent).toContain('Unsaved changes from');
    // Offered, never auto-applied.
    expect(titleInput().value).toBe('Summer Bulletin');
    expect(firstEditable().textContent).toContain('Original body.');
    expect(readDraft(scope)?.snapshot).toBe(JSON.stringify(stored));

    const restore = Array.from(notice?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Restore them'
    );
    await act(async () => {
      restore?.click();
    });
    expect(titleInput().value).toBe('Recovered bulletin');
    expect(firstEditable().textContent).toContain('Recovered body.');
    expect(document.querySelector('[data-testid="draft-recovery-notice"]')).toBeNull();

    await act(async () => {
      document.querySelector('form')?.requestSubmit();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(saveNewsletter).toHaveBeenCalledTimes(1);
    expect(readDraft(scope)).toBeNull();
    expect(document.querySelector('[data-testid="draft-recovery-notice"]')).toBeNull();
  });

  it('clears a stored draft on the notice discard and on confirmed close discard', async () => {
    const scope = newsletterRecoveryScope(newsletter.slug);
    const stored = { ...newsletterDraftFrom(newsletter), title: 'Recovered bulletin' };
    writeDraft(scope, JSON.stringify(stored));
    await render(newsletter);

    const notice = document.querySelector<HTMLElement>('[data-testid="draft-recovery-notice"]');
    const discard = Array.from(notice?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Discard'
    );
    await act(async () => {
      discard?.click();
    });
    expect(document.querySelector('[data-testid="draft-recovery-notice"]')).toBeNull();
    expect(readDraft(scope)).toBeNull();
    expect(titleInput().value).toBe('Summer Bulletin');

    // An explicit close discard must clear a dirty local copy too.
    await typeTitle('Dirty draft');
    writeDraft(scope, JSON.stringify({ ...stored, title: 'Dirty draft' }));
    const onClose = vi.fn();
    await act(async () => {
      root.render(
        <CivicNewsletterEditorModal
          isOpen={true}
          onClose={onClose}
          newsletter={newsletter}
          onSaved={vi.fn()}
        />
      );
    });
    await typeTitle('Cancelled draft');
    const cancel = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Cancel'
    );
    await act(async () => {
      cancel?.click();
    });
    const prompt = document.querySelector<HTMLElement>('[role="alertdialog"]');
    expect(prompt).not.toBeNull();
    const confirmDiscard = Array.from(prompt?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Discard'
    );
    await act(async () => {
      confirmDiscard?.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(readDraft(scope)).toBeNull();
  });
});
