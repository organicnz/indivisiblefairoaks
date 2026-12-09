// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CivicNewsletterEditorModal } from '@/components/admin/civic/CivicNewsletterEditorModal';

/**
 * The bulletin is the one document surface that is not a ContentEditor. This
 * test proves it consumes the same save lifecycle instead of keeping its own
 * dirty/saving/beforeunload copy.
 */
const useDocumentSession = vi.hoisted(() => vi.fn());

vi.mock('@/components/admin/editorial/useDocumentSession', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/components/admin/editorial/useDocumentSession')>();
  useDocumentSession.mockImplementation(actual.useDocumentSession);
  return { ...actual, useDocumentSession };
});

vi.mock('@/lib/actions/civic', () => ({ saveCivicNewsletter: vi.fn() }));
vi.mock('@/lib/actions/civic-newsletter-broadcast', () => ({
  sendCivicNewsletterTest: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('CivicNewsletterEditorModal shared document session', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    useDocumentSession.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('consumes useDocumentSession with the document, not a surface snapshot', () => {
    act(() => {
      root.render(
        <CivicNewsletterEditorModal
          isOpen={true}
          onClose={vi.fn()}
          newsletter={null}
          onSaved={vi.fn()}
        />
      );
    });

    expect(useDocumentSession).toHaveBeenCalledWith(
      expect.objectContaining({ document: expect.objectContaining({ title: '' }) })
    );
    expect(useDocumentSession.mock.calls[0]?.[0]).not.toHaveProperty('snapshot');
  });
});
