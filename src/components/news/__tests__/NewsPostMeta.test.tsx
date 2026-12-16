// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PostDate } from '@/components/news/NewsPostMeta';
import { CARD_POST as POST } from '@/lib/__tests__/fixtures/card-fixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('NewsPostMeta PostDate', () => {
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

  const renderPostDate = (overrides: Partial<typeof POST>) => {
    act(() => {
      root.render(<PostDate post={{ ...POST, ...overrides }} />);
    });
    return container.querySelector('time');
  };

  it('formats published_at in Pacific even when UTC is the next calendar day', () => {
    const time = renderPostDate({ published_at: '2026-10-10T02:00:00.000Z' });

    expect(time?.textContent).toBe('Oct 9, 2026');
    expect(time?.getAttribute('datetime')).toBe('2026-10-10T02:00:00.000Z');
  });

  it('falls back to created_at only when published_at is missing', () => {
    const time = renderPostDate({
      published_at: null,
      created_at: '2026-10-09T19:00:00.000Z',
    });

    expect(time?.textContent).toBe('Oct 9, 2026');
    expect(time?.getAttribute('datetime')).toBe('2026-10-09T19:00:00.000Z');
  });

  it('renders nothing when published_at is invalid instead of falling back', () => {
    const time = renderPostDate({
      published_at: 'not-a-date',
      created_at: '2026-10-09T19:00:00.000Z',
    });

    expect(time).toBeNull();
    expect(container.textContent).toBe('');
  });

  it('renders nothing when published_at is missing and created_at is invalid or empty', () => {
    let time = renderPostDate({ published_at: null, created_at: 'not-a-date' });
    expect(time).toBeNull();

    time = renderPostDate({ published_at: null, created_at: '' });
    expect(time).toBeNull();
  });

  it('renders nothing for an empty published_at instead of falling back to created_at', () => {
    const time = renderPostDate({
      published_at: '',
      created_at: '2026-10-09T19:00:00.000Z',
    });

    expect(time).toBeNull();
    expect(container.textContent).toBe('');
  });
});
