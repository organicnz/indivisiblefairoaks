// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useVisualEditMediaSelection,
  type VisualEditMediaSelectionOptions,
  type VisualMediaSelection,
} from '@/components/visual-edit/useVisualEditMediaSelection';
import type { ImageEditSession } from '@/components/visual-edit/visual-edit-types';
import type { Block } from '@/lib/blocks';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useVisualEditMediaSelection', () => {
  let container: HTMLDivElement;
  let root: Root;
  let options: VisualEditMediaSelectionOptions;
  let selectMedia: (item: VisualMediaSelection) => Promise<void>;

  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    options = {
      mediaTarget: 'featured',
      imageSession: null,
      imageSessionRef: { current: null },
      setImageSession: vi.fn(),
      vcBlockIndex: null,
      blocksRef: { current: [] },
      commitBlocks: vi.fn(),
      setPageFeaturedImage: vi.fn(),
      describeUnsaveableDocument: () => null,
      documentReadRefusal: () => null,
      persistImageEdit: vi.fn(async () => 'saved' as const),
      setMediaModalOpen: vi.fn(),
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ value }: { value: VisualEditMediaSelectionOptions }) {
    selectMedia = useVisualEditMediaSelection(value);
    return null;
  }

  const render = () => {
    act(() => {
      root.render(<Probe value={options} />);
    });
  };

  it('selects a featured image without touching the block document', async () => {
    render();
    await act(async () => {
      await selectMedia({ url: '/hero.jpg', name: 'hero.jpg', alt: 'Hero' });
    });
    expect(options.setPageFeaturedImage).toHaveBeenCalledWith('/hero.jpg');
    expect(options.commitBlocks).not.toHaveBeenCalled();
    expect(options.setMediaModalOpen).toHaveBeenCalledWith(false);
  });

  it('inserts a selected image as a new image block', async () => {
    options.mediaTarget = 'section';
    render();
    await act(async () => {
      await selectMedia({ url: '/new.jpg', name: 'new.jpg', width: 800, height: 600 });
    });
    expect(options.commitBlocks).toHaveBeenCalledTimes(1);
    const nextBlocks = vi.mocked(options.commitBlocks).mock.calls[0][0] as Block[];
    expect(nextBlocks).toHaveLength(1);
    expect(nextBlocks[0]).toMatchObject({
      type: 'image',
      src: '/new.jpg',
      alt: 'new.jpg',
      width: 800,
      height: 600,
    });
  });

  it('replaces an open image session and closes it only after a saved write', async () => {
    const image = document.createElement('img');
    image.src = '/old.jpg';
    image.alt = 'Old';
    const session = { element: image } as ImageEditSession;
    options.mediaTarget = 'image-replace';
    options.imageSession = session;
    render();

    await act(async () => {
      await selectMedia({ url: '/new.jpg', name: 'new.jpg', alt: 'New' });
    });

    expect(image.src).toContain('/new.jpg');
    expect(options.persistImageEdit).toHaveBeenCalledTimes(1);
    expect(options.setImageSession).toHaveBeenCalledWith(null);
    expect(options.setMediaModalOpen).toHaveBeenCalledWith(false);
  });

  it('refuses a selection when the saved document cannot be read', async () => {
    options.documentReadRefusal = () => 'The saved document could not be read.';
    render();
    await act(async () => {
      await selectMedia({ url: '/hero.jpg', name: 'hero.jpg' });
    });
    expect(options.setPageFeaturedImage).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('The saved document could not be read.');
  });
});
