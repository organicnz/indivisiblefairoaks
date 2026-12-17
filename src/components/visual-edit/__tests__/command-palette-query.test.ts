// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { VisualEditCommand } from '@/components/visual-edit/command-palette-catalog';
import {
  filterVisualEditCommands,
  groupVisualEditCommands,
} from '@/components/visual-edit/command-palette-query';

function command(
  id: string,
  category: VisualEditCommand['category'],
  title: string,
  subtitle?: string
): VisualEditCommand {
  return {
    id,
    category,
    title,
    ...(subtitle === undefined ? {} : { subtitle }),
    shortcut: '⌘X',
    icon: { kind: 'glyph', glyph: 'sparkles', className: 'text-accent-gold' },
    run: () => {},
  };
}

describe('filterVisualEditCommands', () => {
  const commands = [
    command('save', 'Actions', 'Save to Supabase Database', 'Commit all pending changes'),
    command('dp', 'Data Points', 'gallery.hero.headline', '"Democracy In Full View"'),
    command('viewport-tablet', 'Viewports', 'Tablet Viewport (768px — portrait)'),
  ];

  it('returns every command in source order for empty and whitespace-only queries', () => {
    expect(filterVisualEditCommands(commands, '')).toEqual(commands);
    expect(filterVisualEditCommands(commands, '   \t ')).toEqual(commands);
  });

  it('matches title, subtitle and category case-insensitively', () => {
    expect(filterVisualEditCommands(commands, 'SUPABASE').map((item) => item.id)).toEqual(['save']);
    expect(filterVisualEditCommands(commands, 'democracy').map((item) => item.id)).toEqual(['dp']);
    expect(filterVisualEditCommands(commands, 'viewports').map((item) => item.id)).toEqual([
      'viewport-tablet',
    ]);
    expect(filterVisualEditCommands(commands, 'tablet viewport').map((item) => item.id)).toEqual([
      'viewport-tablet',
    ]);
  });

  it('does not search shortcut or id, and does not trim a non-empty query', () => {
    expect(filterVisualEditCommands(commands, '⌘X')).toEqual([]);
    expect(filterVisualEditCommands(commands, 'viewport-tablet')).toEqual([]);
    expect(filterVisualEditCommands(commands, '  save  ')).toEqual([]);
    expect(filterVisualEditCommands(commands, 'missing term')).toEqual([]);
  });
});

describe('groupVisualEditCommands', () => {
  it('keeps first-seen category order and item order inside each category', () => {
    const section = command('section-a', 'Sections', '1. Intro');
    const actionA = command('action-a', 'Actions', 'Save');
    const dataPoint = command('dp-a', 'Data Points', 'hero.title');
    const actionB = command('action-b', 'Actions', 'Undo Edit');

    expect(groupVisualEditCommands([section, actionA, dataPoint, actionB])).toEqual([
      ['Sections', [section]],
      ['Actions', [actionA, actionB]],
      ['Data Points', [dataPoint]],
    ]);
  });

  it('returns no groups for an empty command list', () => {
    expect(groupVisualEditCommands([])).toEqual([]);
  });
});
