// @vitest-environment jsdom-same-realm
import type { ReactNode } from 'react';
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
    actions = (
      <button type="button" aria-label="Share Chapter dispatch">
        Share
      </button>
    ),
  }: {
    createdAt: string | null;
    showPublishedDate?: boolean;
    actions?: ReactNode;
  }) => {
    act(() => {
      root.render(
        <ContentPageHeader
          title="Chapter dispatch"
          createdAt={createdAt}
          dataPoints={DATA_POINTS}
          showPublishedDate={showPublishedDate}
          actions={actions}
        />
      );
    });
  };

  it('renders actions when the published date is off', () => {
    renderHeader({ createdAt: '2026-12-01T12:00:00.000Z', showPublishedDate: false });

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

  it('renders the published date when the date is on and actions are omitted', () => {
    renderHeader({
      createdAt: '2026-10-01T12:00:00.000Z',
      showPublishedDate: true,
      actions: null,
    });

    const time = container.querySelector('time');
    expect(time?.getAttribute('datetime')).toBe('2026-10-01T12:00:00.000Z');
    expect(time?.textContent).toBe('Published October 1, 2026');
    expect(container.querySelector('button')).toBeNull();
  });

  it('renders the published date and actions together when both are present', () => {
    renderHeader({ createdAt: '2026-10-01T12:00:00.000Z', showPublishedDate: true });

    expect(container.querySelector('time')?.textContent).toBe('Published October 1, 2026');
    expect(container.querySelector('button')?.textContent).toBe('Share');
  });

  it('renders no meta row when both the date and actions are absent', () => {
    renderHeader({
      createdAt: '2026-10-01T12:00:00.000Z',
      showPublishedDate: false,
      actions: null,
    });

    expect(container.querySelector('time')).toBeNull();
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('.flex.flex-wrap')).toBeNull();
  });

  it('keeps no meta row when the date is enabled but empty', () => {
    renderHeader({ createdAt: '', showPublishedDate: true, actions: null });

    expect(container.querySelector('time')).toBeNull();
    expect(container.querySelector('.flex.flex-wrap')).toBeNull();
  });

  it('preserves the legacy Invalid Date label for an unparseable createdAt', () => {
    renderHeader({
      createdAt: 'not-a-date',
      showPublishedDate: true,
      actions: null,
    });

    const time = container.querySelector('time');
    expect(time?.getAttribute('datetime')).toBe('not-a-date');
    expect(time?.textContent).toBe('Published Invalid Date');
  });
});
