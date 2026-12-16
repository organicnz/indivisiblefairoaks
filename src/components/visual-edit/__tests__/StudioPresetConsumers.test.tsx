// @vitest-environment jsdom-same-realm
import { act, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MotionAdvancedStudio,
  MotionEntranceStudio,
  MotionHoverStudio,
  MotionTimingStudio,
} from '@/components/visual-edit/composer/AdvancedMotionStudio';
import { DEFAULT_VC_STYLES } from '@/components/visual-edit/composer/constants';
import { DimensionsBehaviorStudio } from '@/components/visual-edit/composer/dimensions';
import {
  SectionAdvancedStudio,
  SectionAtmosphereStudio,
  SectionDividersStudio,
  SectionLayoutStudio,
} from '@/components/visual-edit/composer/section';
import {
  TypographyEditorialStudio,
  TypographyEffectsStudio,
  TypographyPaletteStudio,
} from '@/components/visual-edit/composer/TypographyStudio';
import type { VisualComposerStyles } from '@/types/unified';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { success: toastSuccess } }));

const DEFAULT_CARD_CLASS =
  'group p-2 rounded-md border border-border/40 bg-card/40 hover:bg-card hover:border-amber-500/40 text-left transition-all';
const EDITORIAL_CARD_CLASS =
  'group p-2 rounded-md border border-border/40 bg-card/40 hover:bg-card hover:border-amber-500/40 text-left transition-[border-color,background-color] duration-150 focus-visible:ring-1 focus-visible:ring-accent-gold';
const TILE_CLASS =
  'flex items-center justify-between text-left px-2 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 hover:border-accent-gold/40 transition-all cursor-pointer group';

type SetStyles = Dispatch<SetStateAction<VisualComposerStyles>>;
type RenderScenario = (styles: VisualComposerStyles, setStyles: SetStyles) => ReactNode;

type RichScenario = {
  name: string;
  render: RenderScenario;
  heading: string;
  hint: string;
  testId: string;
  presetName: string;
  cardClass: string;
  assertApplied: (styles: VisualComposerStyles) => void;
};

const RICH_SCENARIOS: RichScenario[] = [
  {
    name: 'MotionAdvancedStudio',
    render: (styles, setStyles) => <MotionAdvancedStudio styles={styles} setStyles={setStyles} />,
    heading: '1-Click Visibility Presets',
    hint: 'Target Scopes',
    testId: 'responsive-preset-desktop-tablet-only',
    presetName: 'Desktop & Tablet Only',
    cardClass: DEFAULT_CARD_CLASS,
    assertApplied: (styles) => {
      expect(styles.responsive.hideMobile).toBe(true);
    },
  },
  {
    name: 'MotionTimingStudio',
    render: (styles, setStyles) => <MotionTimingStudio styles={styles} setStyles={setStyles} />,
    heading: '1-Click Timing Curves',
    hint: 'Physics Profiles',
    testId: 'timing-preset-snappy-decel',
    presetName: 'Snappy Decel',
    cardClass: DEFAULT_CARD_CLASS,
    assertApplied: (styles) => {
      expect(styles.motion.duration).toBe('transition-all duration-150');
      expect(styles.motion.timing).toBe('ease-out');
    },
  },
  {
    name: 'SectionAdvancedStudio',
    render: (styles, setStyles) => <SectionAdvancedStudio styles={styles} setStyles={setStyles} />,
    heading: '1-Click Visibility Presets',
    hint: 'Device Scopes',
    testId: 'section-vis-preset-sticky-header-banner',
    presetName: 'Sticky Header Banner',
    cardClass: DEFAULT_CARD_CLASS,
    assertApplied: (styles) => {
      expect(styles.section.sticky).toBe(true);
      expect(styles.responsive.hidePrint).toBe(true);
    },
  },
  {
    name: 'SectionAtmosphereStudio',
    render: (styles, setStyles) => (
      <SectionAtmosphereStudio styles={styles} setStyles={setStyles} />
    ),
    heading: '1-Click Atmosphere Presets',
    hint: 'Environment Profiles',
    testId: 'atmosphere-preset-patriotic-midnight',
    presetName: 'Patriotic Midnight Navy',
    cardClass: DEFAULT_CARD_CLASS,
    assertApplied: (styles) => {
      expect(styles.section.background).toBe('bg-navy-950 text-white');
      expect(styles.section.themeMode).toBe('dark');
    },
  },
  {
    name: 'SectionLayoutStudio',
    render: (styles, setStyles) => <SectionLayoutStudio styles={styles} setStyles={setStyles} />,
    heading: '1-Click Section Layout Presets',
    hint: 'Architecture Profiles',
    testId: 'layout-preset-hero-showcase',
    presetName: 'Hero Showcase Split',
    cardClass: DEFAULT_CARD_CLASS,
    assertApplied: (styles) => {
      expect(styles.section.rowLayout).toBe('full-width-bg');
      expect(styles.section.containerWidth).toBe('max-w-7xl mx-auto px-6');
      expect(styles.section.columns).toBe('grid grid-cols-1 md:grid-cols-2');
    },
  },
  {
    name: 'TypographyEditorialStudio',
    render: (styles, setStyles) => (
      <TypographyEditorialStudio styles={styles} setStyles={setStyles} />
    ),
    heading: '1-Click Editorial Presets',
    hint: 'Layout Profiles',
    testId: 'editorial-preset-newspaper-columns',
    presetName: '2-Column Newspaper',
    cardClass: EDITORIAL_CARD_CLASS,
    assertApplied: (styles) => {
      expect(styles.typography.textColumns).toBe('columns-1 md:columns-2 gap-8');
      expect(styles.typography.textWrap).toBe('text-pretty');
    },
  },
  {
    name: 'TypographyEffectsStudio',
    render: (styles, setStyles) => (
      <TypographyEffectsStudio styles={styles} setStyles={setStyles} />
    ),
    heading: '1-Click Effect Presets',
    hint: 'Curated Styles',
    testId: 'effects-preset-civic-gold-accent',
    presetName: 'Civic Gold Accent',
    cardClass: DEFAULT_CARD_CLASS,
    assertApplied: (styles) => {
      expect(styles.typography.letterSpacing).toBe('tracking-wide');
      expect(styles.typography.textTransform).toBe('capitalize');
      expect(styles.typography.textDecoration).toContain('decoration-amber-500');
    },
  },
];

type TileScenario = {
  name: string;
  render: RenderScenario;
  heading: string;
  presetName: string;
  replayStage?: boolean;
  assertApplied: (styles: VisualComposerStyles) => void;
};

const TILE_SCENARIOS: TileScenario[] = [
  {
    name: 'DimensionsBehaviorStudio',
    render: (styles, setStyles) => (
      <DimensionsBehaviorStudio styles={styles} setStyles={setStyles} />
    ),
    heading: '1-Click Behavior Presets',
    presetName: 'Draggable Move Handle',
    assertApplied: (styles) => {
      expect(styles.layout.cursor).toBe('cursor-grab');
      expect(styles.layout.userSelect).toBe('select-none');
    },
  },
  {
    name: 'MotionHoverStudio',
    render: (styles, setStyles) => <MotionHoverStudio styles={styles} setStyles={setStyles} />,
    heading: '1-Click Hover Presets',
    presetName: 'Float Card Up',
    assertApplied: (styles) => {
      expect(styles.motion.hoverLift).toBe('hover:-translate-y-1');
      expect(styles.motion.hoverShadow).toBe('hover:shadow-xl');
    },
  },
  {
    name: 'MotionEntranceStudio',
    render: (styles, setStyles) => <MotionEntranceStudio styles={styles} setStyles={setStyles} />,
    heading: '1-Click Entrance Presets',
    presetName: 'Dynamic Slide Up',
    replayStage: true,
    assertApplied: (styles) => {
      expect(styles.motion.entrance).toContain('slide-in-from-bottom-4');
      expect(styles.motion.delay).toBe('delay-150');
    },
  },
  {
    name: 'SectionDividersStudio',
    render: (styles, setStyles) => <SectionDividersStudio styles={styles} setStyles={setStyles} />,
    heading: '1-Click Boundary Presets',
    presetName: 'Civic Gold Banner & Arch',
    assertApplied: (styles) => {
      expect(styles.section.topDivider).toBe('border-t-4 border-amber-500');
      expect(styles.section.bottomDivider).toBe('rounded-b-[2.5rem] border-b-2 border-border');
      expect(styles.section.dividerColor).toBe('text-amber-500/40');
      expect(styles.section.overflow).toBe('overflow-hidden');
    },
  },
  {
    name: 'TypographyPaletteStudio',
    render: (styles, setStyles) => (
      <TypographyPaletteStudio styles={styles} setStyles={setStyles} />
    ),
    heading: '1-Click Civic Palette Presets',
    presetName: 'Civic Gold Hero',
    assertApplied: (styles) => {
      expect(styles.typography.color).toBe('text-amber-500');
      expect(styles.typography.textAlign).toBe('center');
    },
  },
];

/**
 * Every studio that renders preset controls must still wire its own data and
 * style updates through the shared `StudioPresetPanel` / `StudioPresetTile`
 * controls. This matrix toggles each consumer independently, including the
 * editorial cardClassName override and the gold-tile toast side effect.
 */
describe('composer studio preset consumers', () => {
  let container: HTMLDivElement;
  let root: Root;
  let currentStyles: VisualComposerStyles;
  let setStyles: SetStyles;
  let events: string[];

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    currentStyles = { ...DEFAULT_VC_STYLES };
    events = [];
    setStyles = vi.fn((update: SetStateAction<VisualComposerStyles>) => {
      events.push('setStyles');
      currentStyles = typeof update === 'function' ? update(currentStyles) : update;
    });
    toastSuccess.mockClear();
    toastSuccess.mockImplementation(() => {
      events.push('toast');
    });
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

  for (const scenario of RICH_SCENARIOS) {
    it(`${scenario.name} wires the rich preset panel`, async () => {
      await render(scenario.render(currentStyles, setStyles));

      expect(container.textContent).toContain(scenario.heading);
      expect(container.textContent).toContain(scenario.hint);

      const button = container.querySelector(
        `[data-testid="${scenario.testId}"]`
      ) as HTMLButtonElement | null;
      expect(button).not.toBeNull();
      expect(button?.getAttribute('type')).toBe('button');
      expect(button?.className).toBe(scenario.cardClass);
      expect(button?.textContent).toContain(scenario.presetName);
      expect(setStyles).not.toHaveBeenCalled();

      await act(async () => {
        button?.click();
      });

      expect(setStyles).toHaveBeenCalledTimes(1);
      scenario.assertApplied(currentStyles);
      expect(toastSuccess).not.toHaveBeenCalled();
      expect(events).toEqual(['setStyles']);
    });
  }

  for (const scenario of TILE_SCENARIOS) {
    it(`${scenario.name} wires the compact preset tile with toast`, async () => {
      await render(scenario.render(currentStyles, setStyles));

      expect(container.textContent).toContain(scenario.heading);

      const button = [...container.querySelectorAll('button')].find((candidate) =>
        candidate.textContent?.includes(scenario.presetName)
      ) as HTMLButtonElement | undefined;
      expect(button).toBeDefined();
      expect(button?.getAttribute('type')).toBe('button');
      expect(button?.className).toBe(TILE_CLASS);
      expect(setStyles).not.toHaveBeenCalled();
      expect(toastSuccess).not.toHaveBeenCalled();

      const replayStageBefore = scenario.replayStage
        ? container.querySelector('[data-testid="motion-stage-preview-card"]')
        : null;

      await act(async () => {
        button?.click();
      });

      expect(setStyles).toHaveBeenCalledTimes(1);
      scenario.assertApplied(currentStyles);
      expect(toastSuccess).toHaveBeenCalledTimes(1);
      expect(toastSuccess).toHaveBeenCalledWith(`Applied ${scenario.presetName}`);
      expect(events).toEqual(['setStyles', 'toast']);
      if (scenario.replayStage) {
        const replayStageAfter = container.querySelector(
          '[data-testid="motion-stage-preview-card"]'
        );
        expect(replayStageBefore).not.toBeNull();
        expect(replayStageAfter).not.toBeNull();
        expect(replayStageAfter).not.toBe(replayStageBefore);
      }
    });
  }

  it('SectionLayoutStudio hides its preset panel when showStructure is false', async () => {
    await render(
      <SectionLayoutStudio styles={currentStyles} setStyles={setStyles} showStructure={false} />
    );
    expect(container.textContent).not.toContain('1-Click Section Layout Presets');
    expect(container.querySelector('[data-testid="layout-preset-hero-showcase"]')).toBeNull();

    await render(
      <SectionLayoutStudio styles={currentStyles} setStyles={setStyles} showStructure />
    );
    expect(container.textContent).toContain('1-Click Section Layout Presets');
    expect(container.querySelector('[data-testid="layout-preset-hero-showcase"]')).not.toBeNull();
  });
});
