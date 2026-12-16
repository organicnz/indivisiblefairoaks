// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ContentPageHeader } from '@/components/content/ContentPageHeader';

const DATA_POINTS = {
  'content.published_prefix': 'Published',
};

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ContentPageHeader actions', () => {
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

  const renderHeader = ({
    createdAt,
    showPublishedDate = false,
  }: {
    createdAt: string | null;
    showPublishedDate?: boolean;
  }) => {
    act(() => {
      root.render(
        <ContentPageHeader
          title="Chapter dispatch"
          createdAt={createdAt}
          dataPoints={DATA_POINTS}
          showPublishedDate={showPublishedDate}
          actions={
            <button type="button" aria-label="Share Chapter dispatch">
              Share
            </button>
          }
        />
      );
    });
  };

  it('renders actions when the published date is off', () => {
    renderHeader({ createdAt: '2026-12-01T00:00:00.000Z', showPublishedDate: false });

    expect(container.querySelector('button')?.textContent).toBe('Share');
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Share Chapter dispatch'
    );
    expect(container.querySelector('time')).toBeNull();
  });

  it('renders actions when the published date is enabled but missing', () => {
    renderHeader({ createdAt: null, showPublishedDate: true });

    expect(container.querySelector('button')?.textContent).toBe('Share');
    expect(container.querySelector('time')).toBeNull();
  });
});
