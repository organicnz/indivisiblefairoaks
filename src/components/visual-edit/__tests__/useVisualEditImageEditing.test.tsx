// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useVisualEditImageEditing,
  type VisualEditImageEditing,
  type VisualEditImageEditingScope,
} from '@/components/visual-edit/useVisualEditImageEditing';
import type { Block } from '@/lib/blocks';
import { EMPTY_HISTORY } from '@/lib/editor-history';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useVisualEditImageEditing', () => {
  let container: HTMLDivElement;
  let root: Root;
  let api: VisualEditImageEditing;
  let scope: VisualEditImageEditingScope;
  let image: HTMLImageElement;
  let imageBlock: Extract<Block, { type: 'image' }>;

  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
    container = document.createElement('div');
    container.innerHTML =
      '<div id="block-root"><img src="https://old.example/a.png" alt="Old" /></div>';
    document.body.appendChild(container);
    image = container.querySelector('img') as HTMLImageElement;
    imageBlock = {
      id: 'block-image',
      type: 'image',
      src: 'https://old.example/a.png',
      alt: 'Old',
      caption: '',
      width: null,
      height: null,
    };
    root = createRoot(document.createElement('div'));
    scope = {
      sessions: {
        imageSessionRef: { current: null },
        setImageSession: vi.fn(),
        setIsUploadingImage: vi.fn(),
        altTextModal: null,
        setAltTextModal: vi.fn(),
        isSavingAlt: false,
        setIsSavingAlt: vi.fn(),
      },
      model: {
        blocksRef: { current: [imageBlock] },
        historyRef: { current: EMPTY_HISTORY },
        setHistory: vi.fn(),
        commitBlocks: vi.fn(),
        setBlocks: vi.fn(),
        refreshSections: vi.fn(),
        locate: () => container.firstElementChild as HTMLElement,
      },
      write: {
        writeToBlock: vi.fn(async () => true),
        writeToCopyRegion: vi.fn(async () => true),
        inlineEditOpen: () => false,
        documentReadRefusal: () => null,
      },
      focusFallback: vi.fn(),
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ value }: { value: VisualEditImageEditingScope }) {
    api = useVisualEditImageEditing(value);
    return null;
  }

  const render = () =>
    act(() => {
      root.render(<Probe value={scope} />);
    });

  const session = () => ({
    element: image,
    initialSrc: 'https://old.example/a.png',
    initialAlt: 'Old',
    copyRegionId: null,
    blockIndex: 0,
    blockId: imageBlock.id,
    imageOrdinal: 0,
    historyKey: 'image-1',
    writeCount: 1,
    failureKey: null,
    failedImages: [],
    baseSrc: 'https://old.example/a.png',
    baseAlt: 'Old',
  });

  it('rolls the DOM and the image block back to the session baseline', () => {
    image.src = 'https://new.example/b.png';
    image.alt = 'New';
    scope.model.blocksRef.current = [{ ...imageBlock, src: image.src, alt: 'New' }];
    render();
    act(() => api.restoreImageSession(session()));

    expect(image.src).toBe('https://old.example/a.png');
    expect(image.alt).toBe('Old');
    expect(scope.model.commitBlocks).toHaveBeenCalledWith(
      [expect.objectContaining({ src: 'https://old.example/a.png', alt: 'Old' })],
      null
    );
  });

  it('repairs the failed history run when a failed session is cancelled', () => {
    image.src = 'https://new.example/b.png';
    image.alt = 'New';
    scope.model.blocksRef.current = [{ ...imageBlock, src: image.src, alt: 'New' }];
    scope.model.historyRef.current = {
      past: [
        { snapshot: '<img src="https://new.example/b.png" alt="New">', key: 'image-1:1', at: 1 },
      ],
      future: [],
    };
    const failed = {
      ...session(),
      failureKey: 'image-1:1',
      failedImages: [{ src: 'https://new.example/b.png', alt: 'New' }],
    };
    render();
    act(() => api.restoreImageSession(failed));

    expect(image.src).toBe('https://old.example/a.png');
    expect(scope.model.setHistory).toHaveBeenCalledWith({ past: [], future: [] });
    expect(scope.model.setBlocks).toHaveBeenCalledWith([
      expect.objectContaining({ src: 'https://old.example/a.png', alt: 'Old' }),
    ]);
    expect(scope.model.commitBlocks).not.toHaveBeenCalled();
  });

  it('keeps a transient failed preview so Save can retry the same image', async () => {
    vi.mocked(scope.write.writeToBlock).mockResolvedValue(false);
    render();
    image.src = 'https://new.example/b.png';
    const outcome = await act(async () =>
      api.persistImageEdit(session(), (block) => ({ ...block, src: 'https://new.example/b.png' }), {
        successMessage: 'Saved',
        errorMessage: 'Failed',
      })
    );

    expect(outcome).toBe('failed');
    expect(image.src).toBe('https://new.example/b.png');
    expect(scope.write.writeToBlock).toHaveBeenCalledWith(
      expect.objectContaining({ blockIndex: 0, coalesceKey: 'image-1:2' })
    );
  });

  it('refuses an image write while an inline text edit is open', async () => {
    scope.write.inlineEditOpen = () => true;
    render();
    const outcome = await act(async () =>
      api.persistImageEdit(session(), (block) => block, {
        successMessage: 'Saved',
        errorMessage: 'Failed',
      })
    );

    expect(outcome).toBe('failed');
    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the inline text edit before changing this image.'
    );
    expect(scope.write.writeToBlock).not.toHaveBeenCalled();
    expect(scope.write.writeToCopyRegion).not.toHaveBeenCalled();
  });

  it('returns unsupported without writing when the image has no block target', async () => {
    scope.model.blocksRef.current = [];
    render();
    const outcome = await act(async () =>
      api.persistImageEdit(session(), (block) => block, {
        successMessage: 'Saved',
        errorMessage: 'Failed',
      })
    );

    expect(outcome).toBe('unsupported');
    expect(scope.write.writeToBlock).not.toHaveBeenCalled();
  });

  it('saves the copy region and refreshes its baseline instead of the block model', async () => {
    render();
    const copySession = { ...session(), copyRegionId: 'home-hero' };
    const outcome = await act(async () =>
      api.persistImageEdit(copySession, (block) => block, {
        successMessage: 'Saved',
        copyRegionSuccessMessage: 'Region saved',
        errorMessage: 'Failed',
      })
    );

    expect(outcome).toBe('saved');
    expect(scope.write.writeToCopyRegion).toHaveBeenCalledWith({
      copyRegionId: 'home-hero',
      successMessage: 'Region saved',
      errorMessage: 'Failed',
    });
    expect(scope.write.writeToBlock).not.toHaveBeenCalled();
    expect(copySession.baseSrc).toBe(image.src);
  });
});
