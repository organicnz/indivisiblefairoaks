// @vitest-environment jsdom-same-realm
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useInitializeVisualPage } from '@/components/visual-edit/useVisualEditBackend';
import type { VisualEditDocumentLoadApi } from '@/components/visual-edit/useVisualEditDocumentLoad';
import type { Block } from '@/lib/blocks';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/lib/actions/content', () => ({ saveContent: vi.fn() }));
vi.mock('@/lib/actions/crm', () => ({ getCRMEdgeFunctionHealth: vi.fn() }));
vi.mock('@/lib/actions/visual', () => ({ getVisualPageContext: vi.fn() }));

const block: Block = { id: 'block-1', type: 'paragraph', html: 'Home copy.' };

describe('useInitializeVisualPage', () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
    document.body.innerHTML = '<p>Home copy.</p>';
  });

  it('uses the local home slug and shared fallback title when no document slug exists', async () => {
    const save = vi.fn(async () => ({
      success: true as const,
      data: { id: 1, updatedAt: '2026-12-02T00:00:00Z', publishedAt: null },
    }));
    const load = {
      allowSameDocumentReload: vi.fn(),
      load: vi.fn(async () => {}),
    } as unknown as VisualEditDocumentLoadApi;
    const scope = {
      documentSlug: null,
      activeRegionId: null,
      activeRegionLabel: null,
      targetLabel: null,
      blocks: [block],
      rootRef: { current: null },
      findRoot: () => null,
      describeUnsaveable: () => null,
      refuseOpenDraftReplacement: () => false,
      setSaving: vi.fn(),
      save,
      load,
      refresh: vi.fn(),
    };

    await useInitializeVisualPage(scope)();

    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Home',
        slug: 'home',
        type: 'page',
        status: 'publish',
      }),
      undefined
    );
    expect(load.allowSameDocumentReload).toHaveBeenCalled();
    expect(load.load).toHaveBeenCalled();
    expect(scope.refresh).toHaveBeenCalled();
  });
});
