// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FILTER_STRIP_CLASS, STICKY_STRIP_CLASS } from './studio-sub-tabs-fixtures';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const SHARED = 'src/components/visual-edit/composer/ui/StudioSubTabs.tsx';
const CONSUMERS = [
  'src/components/visual-edit/composer/SectionStudio.tsx',
  'src/components/visual-edit/composer/TypographyStudio.tsx',
  'src/components/visual-edit/composer/LayoutDimensionsStudio.tsx',
  'src/components/visual-edit/composer/BoxModelStudio.tsx',
  'src/components/visual-edit/composer/CodeStudio.tsx',
  'src/components/visual-edit/composer/AdvancedMotionStudio.tsx',
];

describe('composer sub-tabs wiring', () => {
  it('keeps the shared unit presentational and selection-only without studio or side-effect ownership', () => {
    const source = stripComments(read(SHARED));

    expect(source).toContain('export function useStudioSubTabs');
    expect(source).toContain('export function StudioSubTabs');
    expect(source).toContain('initialTab: T');
    expect(source).toContain('activeTab?: T');
    expect(source).toContain('onTabChange?: (tab: T) => void');
    expect(source).not.toMatch(
      /from ['"]sonner['"]|toast\.|setStyles|localStorage|useRouter|next\/link|next\/navigation/
    );
    expect(source).not.toMatch(
      /PRESETS|STUDIO_TABS|activeSection|activeTypography|activeDimensions/
    );
  });

  it('routes every composer studio through the shared hook and strip without a local tab copy', () => {
    for (const path of CONSUMERS) {
      const source = stripComments(read(path));

      expect(source, path).toContain('useStudioSubTabs');
      expect(source, path).toContain('<StudioSubTabs');
      expect(source, path).not.toMatch(/use(?:State)<VisualComposer\w+Tab>/);
      expect(source, path).not.toMatch(/_STUDIO_TABS\.map\(/);
      expect(source, path).not.toContain(STICKY_STRIP_CLASS);
      expect(source, path).not.toContain(FILTER_STRIP_CLASS);
    }
  });
});
