// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type StudioSubTab,
  StudioSubTabs,
  useStudioSubTabs,
} from '@/components/visual-edit/composer/ui/StudioSubTabs';
import {
  FILTER_ACTIVE_CLASS,
  FILTER_INACTIVE_CLASS,
  FILTER_STRIP_CLASS,
  STICKY_ACTIVE_CLASS,
  STICKY_INACTIVE_CLASS,
  STICKY_STRIP_CLASS,
} from './studio-sub-tabs-fixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type TabId = 'all' | 'alpha' | 'beta';

const TABS: readonly StudioSubTab<TabId>[] = [
  { id: 'all', label: 'All Controls' },
  { id: 'alpha', label: 'Alpha Block' },
  { id: 'beta', label: 'Beta Block' },
];

describe('StudioSubTabs', () => {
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

  const render = async (node: ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };

  const strip = () => container.firstElementChild as HTMLElement;
  const buttons = () =>
    Array.from(strip().children).filter(
      (child): child is HTMLButtonElement => child.tagName === 'BUTTON'
    );

  it('renders the sticky strip by default with exact active and inactive classes', async () => {
    const onTabChange = vi.fn();

    await render(<StudioSubTabs tabs={TABS} activeTab="alpha" onTabChange={onTabChange} />);

    expect(strip().className).toBe(STICKY_STRIP_CLASS);
    const tabButtons = buttons();
    expect(tabButtons).toHaveLength(3);
    expect(tabButtons.map((button) => button.textContent)).toEqual(TABS.map((tab) => tab.label));
    expect(tabButtons.map((button) => button.getAttribute('type'))).toEqual([
      'button',
      'button',
      'button',
    ]);
    expect(tabButtons.map((button) => button.className)).toEqual([
      STICKY_INACTIVE_CLASS,
      STICKY_ACTIVE_CLASS,
      STICKY_INACTIVE_CLASS,
    ]);
    expect(onTabChange).not.toHaveBeenCalled();

    for (const [index, tab] of TABS.entries()) {
      await act(async () => {
        tabButtons[index].click();
      });
      expect(onTabChange).toHaveBeenLastCalledWith(tab.id);
      expect(onTabChange).toHaveBeenCalledTimes(index + 1);
    }
  });

  it('honours an explicit sticky variant with the same markup as the default', async () => {
    await render(
      <StudioSubTabs tabs={TABS} activeTab="beta" onTabChange={vi.fn()} variant="sticky" />
    );

    expect(strip().className).toBe(STICKY_STRIP_CLASS);
    expect(buttons().map((button) => button.className)).toEqual([
      STICKY_INACTIVE_CLASS,
      STICKY_INACTIVE_CLASS,
      STICKY_ACTIVE_CLASS,
    ]);
  });

  it('renders the filter variant with exact active and inactive classes and click forwarding', async () => {
    const onTabChange = vi.fn();

    await render(
      <StudioSubTabs tabs={TABS} activeTab="all" onTabChange={onTabChange} variant="filter" />
    );

    expect(strip().className).toBe(FILTER_STRIP_CLASS);
    const tabButtons = buttons();
    expect(tabButtons.map((button) => button.className)).toEqual([
      FILTER_ACTIVE_CLASS,
      FILTER_INACTIVE_CLASS,
      FILTER_INACTIVE_CLASS,
    ]);

    await act(async () => {
      tabButtons[2].click();
    });

    expect(onTabChange).toHaveBeenCalledTimes(1);
    expect(onTabChange).toHaveBeenCalledWith('beta');
  });

  it('renders an empty strip when there are no tabs', async () => {
    await render(<StudioSubTabs tabs={[]} activeTab="all" onTabChange={vi.fn()} />);

    expect(strip().className).toBe(STICKY_STRIP_CLASS);
    expect(buttons()).toHaveLength(0);
  });
});

function HookHarness({
  initialTab,
  activeTab,
  onTabChange,
}: {
  initialTab: TabId;
  activeTab?: TabId;
  onTabChange?: (tab: TabId) => void;
}) {
  const { currentTab, selectTab } = useStudioSubTabs<TabId>({
    initialTab,
    activeTab,
    onTabChange,
  });
  return (
    <StudioSubTabs tabs={TABS} activeTab={currentTab} onTabChange={selectTab} variant="filter" />
  );
}

describe('useStudioSubTabs', () => {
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

  const render = async (node: ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };

  const buttons = () =>
    Array.from(container.firstElementChild?.children ?? []).filter(
      (child): child is HTMLButtonElement => child.tagName === 'BUTTON'
    );

  const activeIds = () =>
    buttons().flatMap((button, index) =>
      button.className === FILTER_ACTIVE_CLASS ? [TABS[index].id] : []
    );

  const clickTab = async (id: TabId) => {
    const index = TABS.findIndex((tab) => tab.id === id);
    await act(async () => {
      buttons()[index].click();
    });
  };

  it('seeds uncontrolled state from initialTab and updates it on every selection', async () => {
    await render(<HookHarness initialTab="beta" />);

    expect(activeIds()).toEqual(['beta']);

    await clickTab('all');
    expect(activeIds()).toEqual(['all']);

    await clickTab('alpha');
    expect(activeIds()).toEqual(['alpha']);

    await clickTab('alpha');
    expect(activeIds()).toEqual(['alpha']);
  });

  it('gives a controlled activeTab precedence and calls onTabChange without mutating it', async () => {
    const onTabChange = vi.fn();

    await render(<HookHarness initialTab="all" activeTab="beta" onTabChange={onTabChange} />);
    expect(activeIds()).toEqual(['beta']);

    await clickTab('alpha');
    expect(onTabChange).toHaveBeenCalledTimes(1);
    expect(onTabChange).toHaveBeenCalledWith('alpha');
    expect(activeIds()).toEqual(['beta']);

    await clickTab('beta');
    expect(onTabChange).toHaveBeenCalledTimes(2);
    expect(onTabChange).toHaveBeenLastCalledWith('beta');
    expect(activeIds()).toEqual(['beta']);

    await render(<HookHarness initialTab="all" activeTab="alpha" onTabChange={onTabChange} />);
    expect(activeIds()).toEqual(['alpha']);
  });

  it('keeps a controlled activeTab when no onTabChange handler is supplied', async () => {
    await render(<HookHarness initialTab="all" activeTab="beta" />);
    expect(activeIds()).toEqual(['beta']);

    await clickTab('alpha');
    expect(activeIds()).toEqual(['beta']);

    await render(<HookHarness initialTab="all" activeTab="all" />);
    expect(activeIds()).toEqual(['all']);
  });

  it('calls onTabChange without moving uncontrolled state when only onTabChange is supplied', async () => {
    const onTabChange = vi.fn();

    await render(<HookHarness initialTab="beta" onTabChange={onTabChange} />);
    expect(activeIds()).toEqual(['beta']);

    await clickTab('alpha');
    expect(onTabChange).toHaveBeenCalledTimes(1);
    expect(onTabChange).toHaveBeenCalledWith('alpha');
    expect(activeIds()).toEqual(['beta']);
  });
});
