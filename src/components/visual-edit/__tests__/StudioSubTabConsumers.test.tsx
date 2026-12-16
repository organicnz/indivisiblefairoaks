// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AdvancedMotionStudio,
  MOTION_STUDIO_TABS,
} from '@/components/visual-edit/composer/AdvancedMotionStudio';
import {
  BOX_MODEL_STUDIO_TABS,
  BoxModelStudio,
} from '@/components/visual-edit/composer/BoxModelStudio';
import { CODE_STUDIO_TABS, CodeStudio } from '@/components/visual-edit/composer/CodeStudio';
import { DEFAULT_VC_STYLES } from '@/components/visual-edit/composer/constants';
import {
  DIMENSIONS_STUDIO_TABS,
  LayoutDimensionsStudio,
} from '@/components/visual-edit/composer/LayoutDimensionsStudio';
import {
  SECTION_STUDIO_TABS,
  SectionStudio,
} from '@/components/visual-edit/composer/SectionStudio';
import {
  TYPOGRAPHY_STUDIO_TABS,
  TypographyStudio,
} from '@/components/visual-edit/composer/TypographyStudio';
import type { Block } from '@/lib/blocks';
import {
  FILTER_ACTIVE_CLASS,
  FILTER_INACTIVE_CLASS,
  FILTER_STRIP_CLASS,
  STICKY_ACTIVE_CLASS,
  STICKY_INACTIVE_CLASS,
  STICKY_STRIP_CLASS,
} from './studio-sub-tabs-fixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Tab = { id: string; label: string };
type TestScenario = {
  name: string;
  tabs: readonly Tab[];
  allTab: string;
  markers: readonly { tab: string; marker: string }[];
  stripClass: string;
  activeClass: string;
  inactiveClass: string;
  render: (props: { activeTab?: string; onTabChange?: (tab: string) => void }) => ReactNode;
};

const mockBlock: Block = {
  id: 'block-sub-tab-test',
  type: 'paragraph',
  html: '<p>Sub-tab test block</p>',
};

function defineScenario<T extends string>(scenario: {
  name: string;
  tabs: readonly { id: T; label: string }[];
  allTab: T;
  markers: readonly { tab: T; marker: string }[];
  variant: 'sticky' | 'filter';
  render: (props: { activeTab?: T; onTabChange?: (tab: T) => void }) => ReactNode;
}): TestScenario {
  const isSticky = scenario.variant === 'sticky';
  return {
    name: scenario.name,
    tabs: scenario.tabs,
    allTab: scenario.allTab,
    markers: scenario.markers,
    stripClass: isSticky ? STICKY_STRIP_CLASS : FILTER_STRIP_CLASS,
    activeClass: isSticky ? STICKY_ACTIVE_CLASS : FILTER_ACTIVE_CLASS,
    inactiveClass: isSticky ? STICKY_INACTIVE_CLASS : FILTER_INACTIVE_CLASS,
    render: ({ activeTab, onTabChange }) =>
      scenario.render({
        activeTab: activeTab as T | undefined,
        onTabChange: onTabChange ? (tab: T) => onTabChange(tab) : undefined,
      }),
  };
}

const SCENARIOS: TestScenario[] = [
  defineScenario({
    name: 'SectionStudio',
    tabs: SECTION_STUDIO_TABS,
    allTab: 'all',
    markers: [
      { tab: 'presets', marker: '1-Click Section Presets' },
      { tab: 'layout', marker: 'Canvas & Container Structure' },
      { tab: 'spacing', marker: 'Spacing & Geometry' },
      { tab: 'style', marker: 'Theme, Atmosphere & Background' },
      { tab: 'advanced', marker: 'Developer Attributes & Visibility' },
    ],
    variant: 'filter',
    render: ({ activeTab, onTabChange }) => (
      <SectionStudio
        styles={DEFAULT_VC_STYLES}
        setStyles={vi.fn()}
        activeSectionTab={activeTab}
        onSectionTabChange={onTabChange}
      />
    ),
  }),
  defineScenario({
    name: 'TypographyStudio',
    tabs: TYPOGRAPHY_STUDIO_TABS,
    allTab: 'all',
    markers: [
      { tab: 'scale', marker: 'Font Family, Scale & Hierarchy' },
      { tab: 'palette', marker: 'Text Alignment & Color Palette' },
      { tab: 'effects', marker: 'Letter Spacing, Casing & Accents' },
      { tab: 'editorial', marker: 'Editorial Posture, Wrap & Columns' },
    ],
    variant: 'sticky',
    render: ({ activeTab, onTabChange }) => (
      <TypographyStudio
        styles={DEFAULT_VC_STYLES}
        setStyles={vi.fn()}
        activeTypographyTab={activeTab}
        onTypographyTabChange={onTabChange}
      />
    ),
  }),
  defineScenario({
    name: 'LayoutDimensionsStudio',
    tabs: DIMENSIONS_STUDIO_TABS,
    allTab: 'all',
    markers: [
      { tab: 'sizing', marker: 'Layout, Display & Sizing' },
      { tab: 'flex', marker: 'Flexbox Flow & Alignment' },
      { tab: 'position', marker: 'Positioning, Offsets & Layering' },
      { tab: 'behavior', marker: 'Interaction Behavior, Pointer & Cursors' },
    ],
    variant: 'sticky',
    render: ({ activeTab, onTabChange }) => (
      <LayoutDimensionsStudio
        styles={DEFAULT_VC_STYLES}
        setStyles={vi.fn()}
        activeDimensionsTab={activeTab}
        onDimensionsTabChange={onTabChange}
      />
    ),
  }),
  defineScenario({
    name: 'BoxModelStudio',
    tabs: BOX_MODEL_STUDIO_TABS,
    allTab: 'all',
    markers: [
      { tab: 'spacing', marker: 'Spacing & Padding' },
      { tab: 'layout', marker: 'Layout & Multi-Columns' },
      { tab: 'borders', marker: 'Border & Corner Radius' },
      { tab: 'background', marker: 'Background & Elevation' },
      { tab: 'sizing', marker: 'Layout, Display & Sizing' },
      { tab: 'filters', marker: 'Glassmorphism & Visual Effects' },
      { tab: 'transforms', marker: 'Transforms & 3D Tilt' },
      { tab: 'responsive', marker: 'Responsive Device Visibility' },
    ],
    variant: 'sticky',
    render: ({ activeTab, onTabChange }) => (
      <BoxModelStudio
        styles={DEFAULT_VC_STYLES}
        setStyles={vi.fn()}
        currentBlock={mockBlock}
        isSidesLinked
        setIsSidesLinked={vi.fn()}
        cycleMarginValue={(current) => current}
        cyclePaddingValue={(current) => current}
        activeSubTab={activeTab}
        onSubTabChange={onTabChange}
      />
    ),
  }),
  defineScenario({
    name: 'CodeStudio',
    tabs: CODE_STUDIO_TABS,
    allTab: 'all',
    markers: [
      { tab: 'html', marker: 'Raw Block HTML Markup' },
      { tab: 'styles', marker: 'Custom CSS & Tailwind Utilities' },
      { tab: 'json', marker: 'Design Config JSON Studio' },
    ],
    variant: 'sticky',
    render: ({ activeTab, onTabChange }) => (
      <CodeStudio
        currentBlock={mockBlock}
        setCurrentBlock={vi.fn()}
        styles={DEFAULT_VC_STYLES}
        setStyles={vi.fn()}
        activeCodeTab={activeTab}
        onCodeTabChange={onTabChange}
        jsonConfigDraft=""
        setJsonConfigDraft={vi.fn()}
        onExportJson={vi.fn()}
        onImportJson={vi.fn()}
      />
    ),
  }),
  defineScenario({
    name: 'AdvancedMotionStudio',
    tabs: MOTION_STUDIO_TABS,
    allTab: 'all',
    markers: [
      { tab: 'entrance', marker: 'Entrance Dynamics' },
      { tab: 'hover', marker: 'Live Hover Dynamics Playground' },
      { tab: 'timing', marker: 'Transition Physics Stage' },
      { tab: 'advanced', marker: 'Page Anchor & Linking' },
    ],
    variant: 'sticky',
    render: ({ activeTab, onTabChange }) => (
      <AdvancedMotionStudio
        styles={DEFAULT_VC_STYLES}
        setStyles={vi.fn()}
        activeMotionTab={activeTab}
        onMotionTabChange={onTabChange}
        anchorIdInputId="subtab-anchor-id"
      />
    ),
  }),
];

function tabStrip(container: HTMLDivElement): HTMLElement {
  const wrapper = container.firstElementChild;
  const strip = wrapper?.firstElementChild;
  if (!(strip instanceof HTMLElement)) {
    throw new Error('Expected the consumer to render a tab strip as its first child');
  }
  return strip;
}

function tabButtons(container: HTMLDivElement): HTMLButtonElement[] {
  return Array.from(tabStrip(container).children).filter(
    (child): child is HTMLButtonElement => child.tagName === 'BUTTON'
  );
}

function tabIndex(scenario: TestScenario, tabId: string): number {
  const index = scenario.tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) throw new Error(`Unknown tab ${tabId} for ${scenario.name}`);
  return index;
}

async function clickTab(container: HTMLDivElement, scenario: TestScenario, tabId: string) {
  const button = tabButtons(container)[tabIndex(scenario, tabId)];
  await act(async () => {
    button.click();
  });
}

function expectVisibleMarkers(
  container: HTMLDivElement,
  scenario: TestScenario,
  activeTab: string
) {
  const showAll = activeTab === scenario.allTab;
  for (const { tab, marker } of scenario.markers) {
    if (showAll || tab === activeTab) {
      expect(
        container.textContent,
        `${scenario.name} ${activeTab} should show ${marker}`
      ).toContain(marker);
    } else {
      expect(
        container.textContent,
        `${scenario.name} ${activeTab} should hide ${marker}`
      ).not.toContain(marker);
    }
  }
}

function expectActiveTab(container: HTMLDivElement, scenario: TestScenario, activeTab: string) {
  const buttons = tabButtons(container);
  expect(buttons).toHaveLength(scenario.tabs.length);
  expect(buttons.map((button) => button.textContent)).toEqual(
    scenario.tabs.map((tab) => tab.label)
  );
  expect(buttons.map((button) => button.getAttribute('type'))).toEqual(
    scenario.tabs.map(() => 'button')
  );
  const activeIndex = tabIndex(scenario, activeTab);
  expect(
    buttons.map((button) => button.className),
    `${scenario.name} active classes with ${activeTab} active`
  ).toEqual(
    scenario.tabs.map((_, index) =>
      index === activeIndex ? scenario.activeClass : scenario.inactiveClass
    )
  );
}

describe('composer studio sub-tab consumers', () => {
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

  it('covers every non-all tab with a unique marker that cannot match a tab label', () => {
    for (const scenario of SCENARIOS) {
      const specificTabs = scenario.tabs.filter((tab) => tab.id !== scenario.allTab);
      expect(scenario.markers.map((entry) => entry.tab).sort(), scenario.name).toEqual(
        specificTabs.map((tab) => tab.id).sort()
      );
      const markers = scenario.markers.map((entry) => entry.marker);
      expect(new Set(markers).size, `${scenario.name} marker uniqueness`).toBe(markers.length);
      for (const marker of markers) {
        expect(marker.length, `${scenario.name} marker ${marker}`).toBeGreaterThan(5);
        for (const tab of scenario.tabs) {
          expect(tab.label, `${scenario.name} label should not contain ${marker}`).not.toContain(
            marker
          );
        }
      }
    }
  });

  for (const scenario of SCENARIOS) {
    describe(scenario.name, () => {
      it('renders the shared strip variant and tours every uncontrolled tab', async () => {
        await render(scenario.render({}));

        expect(tabStrip(container).className).toBe(scenario.stripClass);
        expectActiveTab(container, scenario, scenario.allTab);
        expectVisibleMarkers(container, scenario, scenario.allTab);

        for (const tab of scenario.tabs) {
          if (tab.id === scenario.allTab) continue;
          await clickTab(container, scenario, tab.id);
          expectActiveTab(container, scenario, tab.id);
          expectVisibleMarkers(container, scenario, tab.id);
        }

        await clickTab(container, scenario, scenario.allTab);
        expectActiveTab(container, scenario, scenario.allTab);
        expectVisibleMarkers(container, scenario, scenario.allTab);
      });

      it('honours every controlled active tab and calls onTabChange without switching itself', async () => {
        for (const [index, tab] of scenario.tabs.entries()) {
          const onTabChange = vi.fn();
          await render(scenario.render({ activeTab: tab.id, onTabChange }));

          expectActiveTab(container, scenario, tab.id);
          expectVisibleMarkers(container, scenario, tab.id);

          const next = scenario.tabs[(index + 1) % scenario.tabs.length];
          await clickTab(container, scenario, next.id);

          expect(onTabChange).toHaveBeenCalledTimes(1);
          expect(onTabChange).toHaveBeenCalledWith(next.id);
          expectActiveTab(container, scenario, tab.id);
          expectVisibleMarkers(container, scenario, tab.id);

          await render(scenario.render({ activeTab: next.id, onTabChange }));
          expectActiveTab(container, scenario, next.id);
          expectVisibleMarkers(container, scenario, next.id);
        }
      });

      it('keeps a controlled active tab when onTabChange is omitted', async () => {
        const specificTabs = scenario.tabs.filter((tab) => tab.id !== scenario.allTab);
        const [first, second] = specificTabs;

        await render(scenario.render({ activeTab: first.id }));
        expectActiveTab(container, scenario, first.id);
        expectVisibleMarkers(container, scenario, first.id);

        await clickTab(container, scenario, second.id);
        expectActiveTab(container, scenario, first.id);
        expectVisibleMarkers(container, scenario, first.id);

        await render(scenario.render({ activeTab: second.id }));
        expectActiveTab(container, scenario, second.id);
        expectVisibleMarkers(container, scenario, second.id);
      });

      it('calls onTabChange without moving uncontrolled state when activeTab is omitted', async () => {
        const onTabChange = vi.fn();
        const firstSpecific = scenario.tabs.find((tab) => tab.id !== scenario.allTab);

        if (!firstSpecific) throw new Error(`${scenario.name} has no specific tab`);
        await render(scenario.render({ onTabChange }));
        expectActiveTab(container, scenario, scenario.allTab);
        expectVisibleMarkers(container, scenario, scenario.allTab);

        await clickTab(container, scenario, firstSpecific.id);

        expect(onTabChange).toHaveBeenCalledTimes(1);
        expect(onTabChange).toHaveBeenCalledWith(firstSpecific.id);
        expectActiveTab(container, scenario, scenario.allTab);
        expectVisibleMarkers(container, scenario, scenario.allTab);
      });
    });
  }
});
