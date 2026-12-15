// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminRowEditorDialog } from '@/components/admin/content/AdminRowEditorDialog';
import { ContentEditor } from '@/components/admin/content/ContentEditor';
import { parseHtml } from '@/lib/blocks';
import { sanitizeWPContent } from '@/lib/sanitize';

const saveContent = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock('@/lib/actions/content', () => ({ saveContent }));
vi.mock('sonner', () => ({ toast }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * A row is a layout, not a leaf. The content editor edits it through the same
 * `BlockContentStudio` row surface the visual composer uses, and the save path
 * must receive the edited structure.
 *
 * The previous behaviour made the row a read-only summary whose only route was
 * the composer. These tests drive the admin path: open the row, add a column,
 * add a leaf, insert a row starter from the shared registry, and assert the
 * body that reaches `saveContent` keeps the row and survives the sanitizer.
 */
describe('ContentEditor row editing', () => {
  let container: HTMLDivElement;
  let root: Root;

  const rowBody =
    '<div class="cw-row cw-row--2">' +
    '<div class="cw-column"><h2 class="cw cw--h2">Agenda</h2><p>Doors at nine.</p></div>' +
    '<div class="cw-column"><p>Right copy</p></div>' +
    '</div>';

  const initial = {
    id: 7,
    slug: 'meeting-notes',
    title: 'Meeting notes',
    body: rowBody,
    excerpt: '',
    type: 'post',
    status: 'publish' as const,
    featuredImage: '',
    publishedAt: null as string | null,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    saveContent.mockReset();
    saveContent.mockResolvedValue({ success: true, data: { id: 7 } });
    toast.error.mockReset();
    toast.success.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const setNativeValue = (el: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const saveAfterTitleChange = async (title: string) => {
    const titleInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    act(() => setNativeValue(titleInput, title));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    return saveContent.mock.calls.at(-1)?.[0];
  };

  it('seeds the document from the stored HTML, not a second serialization', () => {
    // Canonicalizing the body before the document parses it is lossy: an
    // empty heading is dropped, so the author loses a block the stored row
    // still has. The editor must seed the document from its one body value and
    // parse it once.
    act(() => {
      root.render(
        <ContentEditor
          initial={{ ...initial, body: '<h2></h2><p>Body</p>' }}
          siteHost="indivisiblefairoaks.org"
        />
      );
    });

    const blocks = [...container.querySelectorAll('[data-block-type]')];
    expect(blocks.map((block) => block.getAttribute('data-block-type'))).toEqual([
      'heading',
      'paragraph',
    ]);
  });

  it('persists an empty heading and a nested table row through a title-only save', async () => {
    const stored =
      '<h2></h2><p>Body</p>' +
      '<table><thead><tr><th>Outer</th></tr></thead><tbody><tr><td>' +
      '<table><tbody><tr><td>Nested cell</td></tr></tbody></table>' +
      '</td></tr></tbody></table>';
    act(() => {
      root.render(
        <ContentEditor initial={{ ...initial, body: stored }} siteHost="indivisiblefairoaks.org" />
      );
    });

    const payload = await saveAfterTitleChange('Meeting notes revised');

    expect(payload.title).toBe('Meeting notes revised');
    expect(payload.body).toBe(stored);
    expect(payload.body).toContain('<h2></h2>');
    expect(payload.body).toContain('<td>Nested cell</td>');
  });

  it('keeps a row intact through a title-only save', async () => {
    act(() => {
      root.render(<ContentEditor initial={initial} siteHost="indivisiblefairoaks.org" />);
    });

    const rowCard = container.querySelector('[data-block-type="row"]');
    expect(rowCard?.textContent).toContain('Row · 2 columns');
    expect(rowCard?.textContent).toContain('Doors at nine.');
    expect(rowCard?.querySelector('[aria-label="Insert or change block"]')).toBeNull();
    expect(rowCard?.querySelector('[aria-expanded]')).toBeNull();
    expect(rowCard?.querySelector('a[href="/compose/7"]')?.textContent).toContain(
      'Edit in Composer'
    );

    const payload = await saveAfterTitleChange('Meeting notes revised');

    expect(payload.title).toBe('Meeting notes revised');
    expect(payload.body).toBe(rowBody);
  });

  it('edits a row through the shared studio and saves the new structure', async () => {
    act(() => {
      root.render(<ContentEditor initial={initial} siteHost="indivisiblefairoaks.org" />);
    });

    const rowCard = container.querySelector('[data-block-type="row"]');
    const editButton = rowCard?.querySelector<HTMLButtonElement>('button[aria-label^="Edit row"]');
    expect(editButton).not.toBeNull();

    await act(async () => {
      editButton?.click();
    });

    const modal = document.querySelector<HTMLElement>('[data-testid="admin-row-editor"]');
    expect(modal).not.toBeNull();
    expect(modal?.querySelector('[data-testid="row-editor-canvas"]')).not.toBeNull();

    const addColumn = modal?.querySelector<HTMLButtonElement>('button[aria-label="Add column"]');
    expect(addColumn).not.toBeNull();
    await act(async () => {
      addColumn?.click();
    });

    expect(rowCard?.textContent).toContain('Row · 3 columns');
    expect(modal?.querySelector('[data-testid="row-column-2"]')).not.toBeNull();

    const addBlock = modal?.querySelector<HTMLSelectElement>('select');
    expect(addBlock).not.toBeNull();
    await act(async () => {
      if (addBlock) {
        addBlock.value = 'paragraph';
        addBlock.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    expect(rowCard?.textContent).toContain('Add section copy here...');

    const done = Array.from(modal?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Done'
    );
    await act(async () => {
      done?.click();
    });
    expect(document.querySelector('[data-testid="admin-row-editor"]')).toBeNull();

    const payload = await saveAfterTitleChange('Meeting notes revised');

    expect(payload.title).toBe('Meeting notes revised');
    expect(payload.body).toContain('cw-row--3');
    expect(payload.body.match(/cw-column/g)).toHaveLength(3);

    const sanitized = sanitizeWPContent(payload.body);
    expect(sanitized).toContain('cw-row--3');
    expect(sanitized.match(/cw-column/g)).toHaveLength(3);
  });

  it('forwards nested rich leaf intent: typing coalesces and toolbar commands are discrete', async () => {
    const row = parseHtml(rowBody)[0];
    if (!row || row.type !== 'row') throw new Error('expected a row block');
    const leaf = row.columns[0]?.blocks[1];
    if (!leaf) throw new Error('expected the nested paragraph');
    const onUpdate = vi.fn();

    act(() => {
      root.render(<AdminRowEditorDialog row={row} onUpdate={onUpdate} onClose={vi.fn()} />);
    });
    const modal = document.querySelector<HTMLElement>('[data-testid="admin-row-editor"]');
    if (!modal) throw new Error('expected the row editor dialog');

    const leafButton = [...modal.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.getAttribute('aria-label')?.includes('Doors at nine.')
    );
    if (!leafButton) throw new Error('expected the nested paragraph disclosure');
    await act(async () => {
      leafButton.click();
    });

    const editable = modal.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]');
    if (!editable) throw new Error('expected the nested rich editor');

    // Plain typing falls back to the leaf-scoped coalescing key.
    await act(async () => {
      editable.innerHTML = 'Doors at ten.';
      editable.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onUpdate).toHaveBeenLastCalledWith(expect.anything(), `type:${leaf.id}`);
    onUpdate.mockClear();

    // A rich toolbar command passes `null` through the adapter, never the
    // typing key, so undo removes the mark without removing the sentence.
    editable.focus();
    const range = document.createRange();
    range.selectNodeContents(editable);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    await act(async () => {
      editable.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    const bold = [...modal.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.getAttribute('aria-label') === 'Bold'
    );
    if (!bold) throw new Error('expected the nested Bold command');
    await act(async () => {
      bold.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(onUpdate).toHaveBeenLastCalledWith(expect.anything(), null);
  });

  it('inserts a three-column row starter from the shared registry', async () => {
    act(() => {
      root.render(<ContentEditor initial={initial} siteHost="indivisiblefairoaks.org" />);
    });

    const starter = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Three-Column Row'
    );
    expect(starter).not.toBeNull();

    await act(async () => {
      starter?.click();
    });

    const rows = container.querySelectorAll('[data-block-type="row"]');
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain('Row · 3 columns');

    const modal = document.querySelector<HTMLElement>('[data-testid="admin-row-editor"]');
    expect(modal).not.toBeNull();
    expect(modal?.querySelectorAll('[data-testid^="row-column-"]')).toHaveLength(3);

    const done = Array.from(modal?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Done'
    );
    await act(async () => {
      done?.click();
    });

    const payload = await saveAfterTitleChange('Meeting notes with a new row');

    expect(payload.body.match(/cw-row--2/g)).toHaveLength(1);
    expect(payload.body.match(/cw-row--3/g)).toHaveLength(1);
    expect(payload.body.match(/cw-column/g)).toHaveLength(5);

    const sanitized = sanitizeWPContent(payload.body);
    expect(sanitized).toContain('cw-row--3');
    expect(sanitized.match(/cw-column/g)).toHaveLength(5);
  });
});
