// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  StudioPresetPanel,
  StudioPresetTile,
} from '@/components/visual-edit/composer/ui/StudioPresets';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DEFAULT_CARD_CLASS =
  'group p-2 rounded-md border border-border/40 bg-card/40 hover:bg-card hover:border-amber-500/40 text-left transition-all';
const EDITORIAL_CARD_CLASS =
  'group p-2 rounded-md border border-border/40 bg-card/40 hover:bg-card hover:border-amber-500/40 text-left transition-[border-color,background-color] duration-150 focus-visible:ring-1 focus-visible:ring-accent-gold';
const TILE_CLASS =
  'flex items-center justify-between text-left px-2 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 hover:border-accent-gold/40 transition-all cursor-pointer group';

type Preset = {
  id: string;
  name: string;
  badge: string;
  description: string;
};

const PRESETS: Preset[] = [
  { id: 'calm', name: 'Calm Civic', badge: 'Calm', description: 'Quiet balanced treatment' },
  { id: 'bold', name: 'Bold Rally', badge: 'Loud', description: 'High-contrast action treatment' },
];

describe('StudioPresetPanel', () => {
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

  it('renders heading, hint, cards and invokes onApply only with the clicked preset', async () => {
    const onApply = vi.fn();

    await render(
      <StudioPresetPanel
        heading="1-Click Test Presets"
        hint="Test Profiles"
        presets={PRESETS}
        testIdPrefix="studio-"
        onApply={onApply}
      />
    );

    expect(container.textContent).toContain('1-Click Test Presets');
    expect(container.textContent).toContain('Test Profiles');
    expect(onApply).not.toHaveBeenCalled();

    const buttons = [...container.querySelectorAll('button')];
    expect(buttons).toHaveLength(2);
    expect(buttons.map((button) => button.getAttribute('data-testid'))).toEqual([
      'studio-calm',
      'studio-bold',
    ]);
    for (const [index, button] of buttons.entries()) {
      const preset = PRESETS[index];
      expect(button.getAttribute('type')).toBe('button');
      expect(button.className).toBe(DEFAULT_CARD_CLASS);
      expect(button.textContent).toContain(preset.name);
      expect(button.textContent).toContain(preset.badge);
      expect(button.textContent).toContain(preset.description);
    }

    await act(async () => {
      buttons[1].click();
    });

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(PRESETS[1]);

    await act(async () => {
      buttons[0].click();
    });

    expect(onApply).toHaveBeenCalledTimes(2);
    expect(onApply).toHaveBeenLastCalledWith(PRESETS[0]);
  });

  it('uses cardClassName as the only card presentation override when supplied', async () => {
    const onApply = vi.fn();

    await render(
      <StudioPresetPanel
        heading="Editorial Presets"
        hint="Layout Profiles"
        presets={PRESETS}
        testIdPrefix="editorial-"
        onApply={onApply}
        cardClassName={EDITORIAL_CARD_CLASS}
      />
    );

    const buttons = [...container.querySelectorAll('button')];
    expect(buttons).toHaveLength(2);
    expect(buttons.map((button) => button.getAttribute('data-testid'))).toEqual([
      'editorial-calm',
      'editorial-bold',
    ]);
    for (const button of buttons) {
      expect(button.className).toBe(EDITORIAL_CARD_CLASS);
    }

    await act(async () => {
      buttons[0].click();
    });

    expect(onApply).toHaveBeenCalledWith(PRESETS[0]);
  });

  it('renders the heading without cards for an empty preset list', async () => {
    const onApply = vi.fn();

    await render(
      <StudioPresetPanel
        heading="Empty Presets"
        hint="No Profiles"
        presets={[]}
        testIdPrefix="empty-"
        onApply={onApply}
      />
    );

    expect(container.textContent).toContain('Empty Presets');
    expect(container.textContent).toContain('No Profiles');
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });
});

describe('StudioPresetTile', () => {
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

  it('renders the compact gold-badge tile and calls onApply on click', async () => {
    const onApply = vi.fn();
    const preset = { name: 'Draggable Handle', badge: 'Grab' };

    await act(async () => {
      root.render(<StudioPresetTile preset={preset} onApply={onApply} />);
    });

    const button = container.querySelector('button') as HTMLButtonElement;
    expect(button).not.toBeNull();
    expect(button.getAttribute('type')).toBe('button');
    expect(button.hasAttribute('data-testid')).toBe(false);
    expect(button.className).toBe(TILE_CLASS);
    expect(button.textContent).toContain(preset.name);
    expect(button.textContent).toContain(preset.badge);
    expect(onApply).not.toHaveBeenCalled();

    await act(async () => {
      button.click();
    });

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith();
  });
});
