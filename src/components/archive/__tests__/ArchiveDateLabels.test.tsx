// @vitest-environment jsdom-same-realm
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArchiveArticle } from '@/components/archive/ArchiveArticle';
import { ArchiveMasthead } from '@/components/archive/ArchiveMasthead';
import type { LegacyPageRow } from '@/lib/queries/legacy';

vi.mock('@/components/cms/CopyRegion', () => ({
  CopyRegion: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function page(overrides: Partial<LegacyPageRow> = {}): LegacyPageRow {
  return {
    id: 'page-1',
    source_path: '/voter-information',
    source_url: 'https://example.test/voter-information',
    title: 'Voter Information',
    page_kind: 'guide',
    destination: '',
    summary: '',
    body_text: '',
    captured_at: '2026-10-01T12:00:00.000Z',
    sort_order: 0,
    ...overrides,
  };
}

describe('archive date label wiring', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (node: ReactNode) => {
    act(() => {
      root.render(node);
    });
  };

  it('renders ArchiveMasthead capture dates and falls back for an invalid one', () => {
    render(
      <ArchiveMasthead
        pages={[page()]}
        documents={[]}
        imageCount={0}
        videoCount={0}
        lastCaptured="2026-10-01T12:00:00.000Z"
      />
    );
    expect(container.textContent).toContain('Captured October 1, 2026');

    render(
      <ArchiveMasthead
        pages={[page()]}
        documents={[]}
        imageCount={0}
        videoCount={0}
        lastCaptured="not-a-date"
      />
    );
    expect(container.textContent).toContain('Captured Date not recorded');

    render(
      <ArchiveMasthead
        pages={[page()]}
        documents={[]}
        imageCount={0}
        videoCount={0}
        lastCaptured={undefined}
      />
    );
    expect(container.textContent).not.toContain('Captured');
  });

  it('renders ArchiveArticle capture dates and falls back for missing or invalid ones', () => {
    render(<ArchiveArticle page={page()} pageIndex={0} assets={[]} links={[]} documents={[]} />);
    expect(container.querySelector('article')?.textContent).toContain('October 1, 2026');

    render(
      <ArchiveArticle
        page={page({ captured_at: 'not-a-date' })}
        pageIndex={0}
        assets={[]}
        links={[]}
        documents={[]}
      />
    );
    expect(container.querySelector('article')?.textContent).toContain('Date not recorded');

    render(
      <ArchiveArticle
        page={page({ captured_at: null })}
        pageIndex={0}
        assets={[]}
        links={[]}
        documents={[]}
      />
    );
    expect(container.querySelector('article')?.textContent).toContain('Date not recorded');

    render(
      <ArchiveArticle
        page={page({ captured_at: '' })}
        pageIndex={0}
        assets={[]}
        links={[]}
        documents={[]}
      />
    );
    expect(container.querySelector('article')?.textContent).toContain('Date not recorded');
  });
});
