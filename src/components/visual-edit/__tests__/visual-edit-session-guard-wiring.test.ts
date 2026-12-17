// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const GUARD = 'src/components/visual-edit/visual-edit-session-guard.ts';

const BLOCKER_CONSUMERS = [
  'src/components/visual-edit/EditorDocumentPanel.tsx',
  'src/components/visual-edit/saveVisualEditPageSettings.ts',
  'src/components/visual-edit/useVisualEditBlockAuthoring.ts',
  'src/components/visual-edit/useVisualEditCanvasInteractions.ts',
  'src/components/visual-edit/useVisualEditHistory.ts',
  'src/components/visual-edit/useVisualEditImageEditing.ts',
  'src/components/visual-edit/useVisualEditNavigationActions.ts',
  'src/components/visual-edit/useVisualEditPageDialogs.ts',
  'src/components/visual-edit/useVisualEditPersist.ts',
  'src/components/visual-edit/useVisualEditPublication.ts',
  'src/components/visual-edit/useVisualEditShellActions.ts',
  'src/components/visual-edit/useVisualEditShellAuthoring.ts',
  'src/components/visual-edit/useVisualEditShellComposer.ts',
];

const COPY_CONSUMERS = [
  'src/components/visual-edit/SectionOverlayLayer.tsx',
  'src/components/visual-edit/SectionOverlayItem.tsx',
];

const CONSUMERS = [...BLOCKER_CONSUMERS, ...COPY_CONSUMERS];

const FORBIDDEN_REFUSAL_COPY = [
  'Save or cancel the inline text edit before',
  'Save or cancel the image edit before',
  'Close the composer before',
  'Close the composer to',
];

describe('visual-edit session guard wiring', () => {
  it('owns the open-session precedence and every refusal sentence without side effects', () => {
    const guard = read(GUARD);
    expect(guard).toContain('export function visualEditSessionBlocker');
    expect(guard).toContain('export const VISUAL_COMPOSER_REFUSALS');
    expect(guard).toContain('Save or cancel the inline text edit before');
    expect(guard).toContain('Save or cancel the image edit before');
    expect(guard).toContain('Close the composer before reloading or replacing the document.');
    expect(guard).toContain('Close the composer to select a different block');
    expect(guard).not.toMatch(/from ['"]sonner['"]/);
    expect(guard).not.toContain('toast.');
    expect(guard).not.toContain('useVisualEdit');
    expect(guard).not.toContain('documentReadRefusal');
    expect(guard).not.toContain('describeUnsaveableDocument');
  });

  it('routes every visual-editor blocker consumer through the shared helper', () => {
    for (const path of BLOCKER_CONSUMERS) {
      const source = read(path);
      expect(source, path).toMatch(/from ['"]\.\/visual-edit-session-guard['"]/);
      expect(source, path).toContain('visualEditSessionBlocker(');
    }
  });

  it('routes section-overlay composer titles through the shared copy', () => {
    const source = read('src/components/visual-edit/SectionOverlayItem.tsx');
    expect(source).toMatch(/from ['"]\.\/visual-edit-session-guard['"]/);
    expect(source).toContain('VISUAL_COMPOSER_REFUSALS.moveBlocksTitle');
    expect(source).toContain('VISUAL_COMPOSER_REFUSALS.changeSelectionTitle');
  });

  it('keeps refusal copy out of every consumer', () => {
    for (const path of CONSUMERS) {
      const source = read(path);
      for (const copy of FORBIDDEN_REFUSAL_COPY) {
        expect(source, `${path} keeps its own refusal copy: ${copy}`).not.toContain(copy);
      }
    }
  });
});
