// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useVisualEditPublication,
  type VisualEditPublicationOptions,
} from '@/components/visual-edit/useVisualEditPublication';
import type { ImageEditSession } from '@/components/visual-edit/visual-edit-types';
import type { Block } from '@/lib/blocks';
import type { VisualContentRow } from '@/types/unified';

const setContentStatus = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('@/lib/actions/content', () => ({ setContentStatus }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const block: Block = { id: 'block-1', type: 'paragraph', html: 'Text' };

describe('useVisualEditPublication', () => {
  let container: HTMLDivElement;
  let root: Root;
  let toggle: (options?: { allowBrokenLinks?: boolean }) => Promise<void>;
  let options: VisualEditPublicationOptions;
  let handlePersistBlocks: ReturnType<
    typeof vi.fn<
      (
        blocks: Block[],
        successMessage?: string,
        toastOptions?: { action?: { label: string; onClick: () => void } },
        status?: 'publish' | 'draft'
      ) => Promise<{ success: boolean }>
    >
  >;

  beforeEach(() => {
    setContentStatus.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
    handlePersistBlocks = vi.fn(async () => ({ success: true }));
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    options = {
      contentRow: {
        id: 7,
        status: 'draft',
        updated_at: '2026-12-01T00:00:00Z',
      } as VisualContentRow,
      refuseDocumentMutation: () => false,
      inlineSessionRef: { current: null },
      imageSessionRef: { current: null },
      isComposerOpen: () => false,
      dirtyRef: { current: false },
      blocksRef: { current: [block] },
      handlePersistBlocks,
      setSavingBackend: vi.fn(),
      setContentRow: vi.fn(),
      setPageStatus: vi.fn(),
      router: { refresh: vi.fn() },
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ value }: { value: VisualEditPublicationOptions }) {
    toggle = useVisualEditPublication(value);
    return null;
  }

  const render = () => {
    act(() => {
      root.render(<Probe value={options} />);
    });
  };

  it('writes only the status for a clean page and adopts the new version', async () => {
    setContentStatus.mockResolvedValue({
      success: true,
      data: { updatedAt: '2026-12-02T00:00:00Z', publishedAt: '2026-12-02T00:00:00Z' },
    });
    render();
    await act(async () => {
      await toggle();
    });

    expect(setContentStatus).toHaveBeenCalledWith(7, 'publish', undefined);
    expect(handlePersistBlocks).not.toHaveBeenCalled();
    expect(options.setPageStatus).toHaveBeenCalledWith('publish');
    expect(options.setContentRow).toHaveBeenCalled();
    expect(options.router.refresh).toHaveBeenCalled();
  });

  it('publishes the whole dirty document with the new status', async () => {
    options.dirtyRef = { current: true };
    render();
    await act(async () => {
      await toggle();
    });

    expect(setContentStatus).not.toHaveBeenCalled();
    expect(handlePersistBlocks).toHaveBeenCalledWith(
      [block],
      'Page marked as publish',
      undefined,
      'publish',
      undefined
    );
  });

  it('carries the banner override through a dirty publish-toggle write', async () => {
    options.dirtyRef = { current: true };
    render();
    await act(async () => {
      await toggle({ allowBrokenLinks: true });
    });

    // The override travels as the optional argument the shared save path
    // already takes; the operator's decision is not dropped on the way.
    expect(handlePersistBlocks).toHaveBeenCalledWith(
      [block],
      'Page marked as publish',
      undefined,
      'publish',
      { allowBrokenLinks: true }
    );
  });

  it('carries the banner override through the narrow status write', async () => {
    setContentStatus.mockResolvedValue({
      success: true,
      data: { updatedAt: '2026-12-02T00:00:00Z', publishedAt: '2026-12-02T00:00:00Z' },
    });
    render();
    await act(async () => {
      await toggle({ allowBrokenLinks: true });
    });

    expect(setContentStatus).toHaveBeenCalledWith(7, 'publish', { allowBrokenLinks: true });
  });

  it('refuses while an inline edit owns the text on screen', async () => {
    options.inlineSessionRef = {
      current: {
        element: document.createElement('p'),
        initialHtml: '',
        dataPointKey: null,
        copyRegionId: null,
        blockIndex: 0,
        href: null,
        top: 0,
        left: 0,
      },
    };
    render();
    await act(async () => {
      await toggle();
    });

    expect(setContentStatus).not.toHaveBeenCalled();
    expect(handlePersistBlocks).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the inline text edit before changing publication status.'
    );
  });

  it('refuses while an image edit is uncommitted', async () => {
    options.imageSessionRef = { current: {} as ImageEditSession };
    render();
    await act(async () => {
      await toggle();
    });

    expect(setContentStatus).not.toHaveBeenCalled();
    expect(handlePersistBlocks).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the image edit before changing publication status.'
    );
  });

  it('refuses while the composer owns an open draft', async () => {
    options.isComposerOpen = () => true;
    render();
    await act(async () => {
      await toggle();
    });

    expect(setContentStatus).not.toHaveBeenCalled();
    expect(handlePersistBlocks).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      'Close the composer before changing publication status.'
    );
  });
});
