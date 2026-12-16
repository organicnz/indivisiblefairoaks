// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const SHARED = 'src/components/visual-edit/composer/ui/StudioPresets.tsx';
const DEFAULT_CARD_CLASS =
  'group p-2 rounded-md border border-border/40 bg-card/40 hover:bg-card hover:border-amber-500/40 text-left transition-all';
const TILE_CLASS =
  'flex items-center justify-between text-left px-2 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 hover:border-accent-gold/40 transition-all cursor-pointer group';

const RICH_CONSUMERS = [
  'src/components/visual-edit/composer/motion/MotionAdvancedStudio.tsx',
  'src/components/visual-edit/composer/motion/MotionTimingStudio.tsx',
  'src/components/visual-edit/composer/section/SectionAdvancedStudio.tsx',
  'src/components/visual-edit/composer/section/SectionAtmosphereStudio.tsx',
  'src/components/visual-edit/composer/section/SectionLayoutStudio.tsx',
  'src/components/visual-edit/composer/typography/TypographyEditorialStudio.tsx',
  'src/components/visual-edit/composer/typography/TypographyEffectsStudio.tsx',
];
const TILE_CONSUMERS = [
  'src/components/visual-edit/composer/dimensions/DimensionsBehaviorStudio.tsx',
  'src/components/visual-edit/composer/motion/MotionHoverStudio.tsx',
  'src/components/visual-edit/composer/motion/MotionEntranceStudio.tsx',
  'src/components/visual-edit/composer/section/SectionDividersStudio.tsx',
  'src/components/visual-edit/composer/typography/TypographyPaletteStudio.tsx',
];

describe('composer preset controls wiring', () => {
  it('owns preset anatomy without taking over studio state, side effects or definitions', () => {
    const source = stripComments(read(SHARED));

    expect(source).toContain('export function StudioPresetPanel');
    expect(source).toContain('export function StudioPresetTile');
    expect(source).toContain('testIdPrefix: string');
    expect(source).toContain('data-testid={');
    expect(source).not.toMatch(
      /from ['"]sonner['"]|toast\.|from ['"]react['"]|setStyles|useVisualEdit/
    );
    expect(source).not.toContain('PRESETS');
    expect(source).not.toContain('onReset');
  });

  it('routes every rich panel consumer through StudioPresetPanel without duplicate markup', () => {
    for (const path of RICH_CONSUMERS) {
      const source = stripComments(read(path));
      expect(source, path).toContain('StudioPresetPanel');
      expect(source, path).toContain('<StudioPresetPanel');
      expect(source, path).toContain('testIdPrefix="');
      expect(source, path).not.toContain('testId={');
      expect(source, path).not.toContain(DEFAULT_CARD_CLASS);
    }
  });

  it('keeps the editorial focus-ring card as a cardClassName override', () => {
    const source = stripComments(
      read('src/components/visual-edit/composer/typography/TypographyEditorialStudio.tsx')
    );
    expect(source).toContain('cardClassName="group p-2 rounded-md');
    expect(source).toContain('focus-visible:ring-accent-gold');
    expect(source).not.toContain(DEFAULT_CARD_CLASS);
  });

  it('routes every compact tile consumer through StudioPresetTile without duplicate markup', () => {
    for (const path of TILE_CONSUMERS) {
      const source = stripComments(read(path));
      expect(source, path).toContain('StudioPresetTile');
      expect(source, path).toContain('<StudioPresetTile');
      expect(source, path).not.toContain(TILE_CLASS);
    }
  });
});
