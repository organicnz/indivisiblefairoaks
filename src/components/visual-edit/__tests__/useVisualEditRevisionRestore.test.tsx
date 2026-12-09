// @vitest-environment jsdom-same-realm
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VisualEditDocumentLoadApi } from '@/components/visual-edit/useVisualEditDocumentLoad';
import { useVisualEditRevisionRestore } from '@/components/visual-edit/useVisualEditRevisionRestore';
import { restoreContentRevision } from '@/lib/actions/content';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/actions/content', () => ({ restoreContentRevision: vi.fn() }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function makeScope() {
  return {
    contentRow: { id: 7 } as never,
    revisionsContentId: 7,
    documentReadRefusal: () => null,
    isDirty: () => false,
    refuseOpenDraftReplacement: () => false,
    setSavingBackend: vi.fn(),
    setIsRevisionsOpen: vi.fn(),
    setRevisions: vi.fn(),
    setRevisionsContentId: vi.fn(),
    load: {
      allowSameDocumentReload: vi.fn(),
      load: vi.fn(async () => {}),
    } as unknown as VisualEditDocumentLoadApi,
    refresh: vi.fn(),
  };
}

describe('useVisualEditRevisionRestore', () => {
  beforeEach(() => vi.clearAllMocks());

  it('refuses while the page is dirty and does not call the server', async () => {
    const scope = { ...makeScope(), isDirty: () => true };
    let restore!: ReturnType<typeof useVisualEditRevisionRestore>;
    function Host() {
      restore = useVisualEditRevisionRestore(scope);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Host)));
    await act(async () => restore(3));

    expect(restoreContentRevision).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      'Save or discard the current page changes before restoring a revision.'
    );
    act(() => root.unmount());
  });

  it('reloads the acknowledged body after a successful restore', async () => {
    vi.mocked(restoreContentRevision).mockResolvedValue({ success: true } as never);
    const scope = makeScope();
    let restore!: ReturnType<typeof useVisualEditRevisionRestore>;
    function Host() {
      restore = useVisualEditRevisionRestore(scope);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Host)));
    await act(async () => restore(3));

    expect(restoreContentRevision).toHaveBeenCalledWith(7, 3);
    expect(scope.load.allowSameDocumentReload).toHaveBeenCalled();
    expect(scope.load.load).toHaveBeenCalled();
    expect(scope.refresh).toHaveBeenCalled();
    expect(scope.setIsRevisionsOpen).toHaveBeenCalledWith(false);
    act(() => root.unmount());
  });

  it('closes revisions from another row instead of restoring', async () => {
    const scope = { ...makeScope(), revisionsContentId: 8 };
    let restore!: ReturnType<typeof useVisualEditRevisionRestore>;
    function Host() {
      restore = useVisualEditRevisionRestore(scope);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Host)));
    await act(async () => restore(3));

    expect(restoreContentRevision).not.toHaveBeenCalled();
    expect(scope.setIsRevisionsOpen).toHaveBeenCalledWith(false);
    expect(scope.setRevisions).toHaveBeenCalledWith([]);
    act(() => root.unmount());
  });
});
