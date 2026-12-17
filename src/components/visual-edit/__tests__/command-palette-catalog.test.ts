// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  buildVisualEditCommands,
  type VisualEditCommand,
  type VisualEditCommandCatalogInput,
} from '@/components/visual-edit/command-palette-catalog';
import { BLOCK_TYPE_OPTIONS } from '@/components/visual-edit/visual-edit-block-types';

const sections = [
  {
    key: 'sec-0',
    blockIndex: 0,
    ordinal: 1,
    domIndex: 0,
    label: 'Main Heading',
    blockType: 'heading' as const,
  },
  {
    key: 'sec-1',
    blockIndex: 1,
    ordinal: 2,
    domIndex: 1,
    label: 'Intro Paragraph',
    blockType: 'paragraph' as const,
  },
];

const liveDataPoints = [
  { name: 'gallery.hero.headline', preview: 'Democracy In Full View' },
  { name: 'gallery.metrics.m3_label', preview: '' },
];

function createInput(
  overrides: Partial<VisualEditCommandCatalogInput> = {}
): VisualEditCommandCatalogInput {
  return {
    sections,
    liveDataPoints,
    canSave: true,
    canUndo: true,
    canRedo: true,
    viewportMode: 'desktop',
    deviceOrientation: 'portrait',
    themeMode: 'light',
    showBadges: true,
    showFrames: true,
    showInspector: true,
    onOpenChange: vi.fn(),
    onSelectSection: vi.fn(),
    onAddNewBlock: vi.fn(),
    onSave: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onSetViewportMode: vi.fn(),
    onRotateOrientation: vi.fn(),
    onCycleTheme: vi.fn(),
    onToggleBadges: vi.fn(),
    onToggleFrames: vi.fn(),
    onToggleInspector: vi.fn(),
    onOpenMedia: vi.fn(),
    onOpenSettings: vi.fn(),
    onOpenRevisions: vi.fn(),
    onOpenCrm: vi.fn(),
    onOpenShortcuts: vi.fn(),
    onOpenDiagnostics: vi.fn(),
    onExportJson: vi.fn(),
    onExit: vi.fn(),
    onSelectDataPoint: vi.fn(),
    ...overrides,
  };
}

function byId(commands: VisualEditCommand[], id: string): VisualEditCommand {
  const command = commands.find((item) => item.id === id);
  if (!command) throw new Error(`Missing command ${id}`);
  return command;
}

describe('buildVisualEditCommands', () => {
  it('builds the full catalog in the stable category order with metadata', () => {
    const commands = buildVisualEditCommands(
      createInput({
        onOpenDataPoints: vi.fn(),
        onOpenA11yAuditor: vi.fn(),
        onOpenDiff: vi.fn(),
        onOpenVisualComposer: vi.fn(),
        onOpenBlockLibrary: vi.fn(),
        onOpenNavigator: vi.fn(),
      })
    );

    expect(commands.map((command) => command.id)).toEqual([
      'save',
      'undo',
      'redo',
      'toggle-inspector',
      'toggle-badges',
      'toggle-frames',
      'cycle-theme',
      'media-library',
      'page-settings',
      'revisions',
      'crm',
      'diagnostics',
      'export-json',
      'datapoints-matrix',
      'a11y-audit',
      'visual-diff',
      'visual-composer',
      'block-library',
      'page-navigator',
      'shortcuts',
      'exit',
      'viewport-desktop',
      'viewport-tablet',
      'viewport-mobile',
      'rotate-orientation',
      ...BLOCK_TYPE_OPTIONS.map((option) => `add-${option.type}`),
      'section-sec-0',
      'section-sec-1',
      'dp-gallery.hero.headline',
      'dp-gallery.metrics.m3_label',
    ]);
    expect(new Set(commands.map((command) => command.category))).toEqual(
      new Set(['Actions', 'Viewports', 'Add Block', 'Sections', 'Data Points'])
    );

    expect(byId(commands, 'save')).toMatchObject({
      category: 'Actions',
      title: 'Save to Supabase Database',
      subtitle: 'Commit all pending changes',
      shortcut: '⌘S',
      icon: { kind: 'glyph', glyph: 'sparkles', className: 'text-accent-gold' },
    });
    expect(byId(commands, 'visual-composer')).toMatchObject({
      title: 'Visual Composer: Design & Box Model Inspector',
      subtitle: 'Full spacing, typography, borders, backgrounds & responsive visibility',
      shortcut: '⌘E',
      icon: { kind: 'glyph', glyph: 'sliders-horizontal', className: 'text-accent-gold' },
    });
    expect(byId(commands, 'datapoints-matrix')).toMatchObject({
      title: 'Open Page DataPoints Matrix',
      subtitle: 'Inspect, spotlight, and batch-edit all live database fields',
      shortcut: '⌘⇧D',
      icon: { kind: 'glyph', glyph: 'database', className: 'text-sky-400' },
    });

    const callout = BLOCK_TYPE_OPTIONS.find((option) => option.type === 'callout');
    expect(callout).toBeDefined();
    expect(byId(commands, 'add-callout')).toMatchObject({
      category: 'Add Block',
      title: `Add ${callout?.label}`,
      subtitle: 'Insert new callout block at bottom of document',
      icon: { kind: 'block', blockType: 'callout', className: 'text-accent-gold' },
    });
    expect(commands.filter((command) => command.id.startsWith('add-'))).toHaveLength(
      BLOCK_TYPE_OPTIONS.length
    );

    expect(byId(commands, 'section-sec-0')).toMatchObject({
      category: 'Sections',
      title: '1. Main Heading',
      subtitle: 'Block index #0',
      icon: { kind: 'glyph', glyph: 'type', className: 'text-accent-gold' },
    });
    expect(byId(commands, 'section-sec-1')).toMatchObject({
      title: '2. Intro Paragraph',
      subtitle: 'Block index #1',
    });

    expect(byId(commands, 'dp-gallery.hero.headline')).toMatchObject({
      category: 'Data Points',
      title: 'gallery.hero.headline',
      subtitle: '"Democracy In Full View"',
      icon: { kind: 'glyph', glyph: 'database', className: 'text-sky-400' },
    });
    expect(byId(commands, 'dp-gallery.metrics.m3_label')).toMatchObject({
      title: 'gallery.metrics.m3_label',
      subtitle: 'Direct Supabase DataPoint',
    });
  });

  it('pins the full static metadata for every core action and viewport command', () => {
    const commands = buildVisualEditCommands(
      createInput({
        onOpenDataPoints: vi.fn(),
        onOpenA11yAuditor: vi.fn(),
        onOpenDiff: vi.fn(),
        onOpenVisualComposer: vi.fn(),
        onOpenBlockLibrary: vi.fn(),
        onOpenNavigator: vi.fn(),
      })
    );
    const expected: Array<
      Pick<VisualEditCommand, 'id' | 'category' | 'title' | 'subtitle' | 'shortcut' | 'icon'>
    > = [
      {
        id: 'save',
        category: 'Actions',
        title: 'Save to Supabase Database',
        subtitle: 'Commit all pending changes',
        shortcut: '⌘S',
        icon: { kind: 'glyph', glyph: 'sparkles', className: 'text-accent-gold' },
      },
      {
        id: 'undo',
        category: 'Actions',
        title: 'Undo Edit',
        shortcut: '⌘Z',
        icon: { kind: 'glyph', glyph: 'undo', className: 'text-sky-400' },
      },
      {
        id: 'redo',
        category: 'Actions',
        title: 'Redo Edit',
        shortcut: '⌘⇧Z',
        icon: { kind: 'glyph', glyph: 'redo', className: 'text-sky-400' },
      },
      {
        id: 'toggle-inspector',
        category: 'Actions',
        title: 'Inspector HUD: Disable',
        subtitle: 'Live element hover badge with tag, size & key info',
        shortcut: '⌘I',
        icon: { kind: 'glyph', glyph: 'eye', className: 'text-emerald-400' },
      },
      {
        id: 'toggle-badges',
        category: 'Actions',
        title: 'In-Page Section Badges: Hide',
        subtitle: 'Pills marking editable content boundaries',
        icon: { kind: 'glyph', glyph: 'layers', className: 'text-accent-gold' },
      },
      {
        id: 'toggle-frames',
        category: 'Actions',
        title: 'Section Outlines: Hide',
        subtitle: 'Dashed frame borders around sections',
        icon: { kind: 'glyph', glyph: 'eye-off', className: 'text-slate-400' },
      },
      {
        id: 'cycle-theme',
        category: 'Actions',
        title: 'Cycle Theme (Current: light)',
        subtitle: 'Preview site in light, dark or system contrast',
        icon: { kind: 'glyph', glyph: 'sun', className: 'text-amber-400' },
      },
      {
        id: 'media-library',
        category: 'Actions',
        title: 'Open Supabase Media Library',
        subtitle: 'Browse and upload images to cloud S3 bucket',
        icon: { kind: 'glyph', glyph: 'folder-open', className: 'text-accent-gold' },
      },
      {
        id: 'page-settings',
        category: 'Actions',
        title: 'Page Settings & SEO Metadata',
        subtitle: 'Configure title, slug, featured image & SERP preview',
        icon: { kind: 'glyph', glyph: 'settings', className: 'text-purple-400' },
      },
      {
        id: 'revisions',
        category: 'Actions',
        title: 'Revision History & Restorations',
        subtitle: 'View timestamped snapshots and restore past edits',
        icon: { kind: 'glyph', glyph: 'history', className: 'text-amber-300' },
      },
      {
        id: 'crm',
        category: 'Actions',
        title: 'Civic CRM & Outreach Panel',
        subtitle: 'Constituents, calendar events, newsletters & links',
        icon: { kind: 'glyph', glyph: 'users-round', className: 'text-emerald-400' },
      },
      {
        id: 'diagnostics',
        category: 'Actions',
        title: 'System Diagnostics & Edge Status',
        subtitle: 'Latency probes, Postgres connectivity & media health',
        icon: { kind: 'glyph', glyph: 'activity', className: 'text-rose-400' },
      },
      {
        id: 'export-json',
        category: 'Actions',
        title: 'Export Page JSON Snapshot',
        subtitle: 'Download complete structured block tree as portable JSON',
        icon: { kind: 'glyph', glyph: 'download', className: 'text-sky-300' },
      },
      {
        id: 'datapoints-matrix',
        category: 'Actions',
        title: 'Open Page DataPoints Matrix',
        subtitle: 'Inspect, spotlight, and batch-edit all live database fields',
        shortcut: '⌘⇧D',
        icon: { kind: 'glyph', glyph: 'database', className: 'text-sky-400' },
      },
      {
        id: 'a11y-audit',
        category: 'Actions',
        title: 'Run Civic A11y & SEO Health Audit',
        subtitle: 'Scan live DOM for image alt text, heading hierarchy, and empty data',
        shortcut: '⌘⇧A',
        icon: { kind: 'glyph', glyph: 'shield-check', className: 'text-emerald-400' },
      },
      {
        id: 'visual-diff',
        category: 'Actions',
        title: 'Review Visual Changes & Draft Diff',
        subtitle: 'Inspect exact draft diffs against published database before committing',
        shortcut: '⌘⇧V',
        icon: { kind: 'glyph', glyph: 'activity', className: 'text-accent-gold' },
      },
      {
        id: 'visual-composer',
        category: 'Actions',
        title: 'Visual Composer: Design & Box Model Inspector',
        subtitle: 'Full spacing, typography, borders, backgrounds & responsive visibility',
        shortcut: '⌘E',
        icon: { kind: 'glyph', glyph: 'sliders-horizontal', className: 'text-accent-gold' },
      },
      {
        id: 'block-library',
        category: 'Actions',
        title: 'Visual Composer: Element Library & Templates',
        subtitle: 'Insert pre-built civic blocks, callouts, tables, and media',
        shortcut: '⌘⇧E',
        icon: { kind: 'glyph', glyph: 'layers', className: 'text-emerald-400' },
      },
      {
        id: 'page-navigator',
        category: 'Actions',
        title: 'Visual Composer: Structure Navigator & Page Tree',
        subtitle: 'Tree view outline, reorder blocks, jump to element on canvas',
        shortcut: '⌘7',
        icon: { kind: 'glyph', glyph: 'list-tree', className: 'text-sky-400' },
      },
      {
        id: 'shortcuts',
        category: 'Actions',
        title: 'Keyboard Shortcuts Cheat Sheet',
        shortcut: '⌘/',
        icon: { kind: 'glyph', glyph: 'pen-line', className: 'text-accent-gold' },
      },
      {
        id: 'exit',
        category: 'Actions',
        title: 'Exit Visual Editor',
        subtitle: 'Close editing overlay and return to standard page view',
        icon: { kind: 'glyph', glyph: 'x', className: 'text-rose-400' },
      },
      {
        id: 'viewport-desktop',
        category: 'Viewports',
        title: 'Desktop Viewport (100% Full Width)',
        subtitle: 'Currently active',
        icon: { kind: 'glyph', glyph: 'monitor', className: 'text-sky-400' },
      },
      {
        id: 'viewport-tablet',
        category: 'Viewports',
        title: 'Tablet Viewport (768px — portrait)',
        subtitle: 'Simulate iPad / tablet frame',
        icon: { kind: 'glyph', glyph: 'tablet', className: 'text-purple-400' },
      },
      {
        id: 'viewport-mobile',
        category: 'Viewports',
        title: 'Mobile Viewport (390px — portrait)',
        subtitle: 'Simulate iPhone frame',
        icon: { kind: 'glyph', glyph: 'smartphone', className: 'text-emerald-400' },
      },
      {
        id: 'rotate-orientation',
        category: 'Viewports',
        title: 'Rotate Device Orientation (Landscape)',
        subtitle: 'Toggle between portrait and landscape canvas preview',
        icon: { kind: 'glyph', glyph: 'rotate-cw', className: 'text-amber-400' },
      },
    ];

    for (const item of expected) {
      expect(byId(commands, item.id)).toMatchObject(item);
    }
    for (const option of BLOCK_TYPE_OPTIONS) {
      expect(byId(commands, `add-${option.type}`)).toMatchObject({
        category: 'Add Block',
        title: `Add ${option.label}`,
        subtitle: `Insert new ${option.type} block at bottom of document`,
        icon: { kind: 'block', blockType: option.type, className: 'text-accent-gold' },
      });
    }
  });

  it('omits undo/redo and optional tools when unavailable and handles empty sections and points', () => {
    const commands = buildVisualEditCommands(
      createInput({
        canUndo: false,
        canRedo: false,
        sections: [],
        liveDataPoints: [],
      })
    );

    const ids = commands.map((command) => command.id);
    expect(ids).not.toContain('undo');
    expect(ids).not.toContain('redo');
    expect(ids).not.toContain('datapoints-matrix');
    expect(ids).not.toContain('a11y-audit');
    expect(ids).not.toContain('visual-diff');
    expect(ids).not.toContain('visual-composer');
    expect(ids).not.toContain('block-library');
    expect(ids).not.toContain('page-navigator');
    expect(ids.some((id) => id.startsWith('section-'))).toBe(false);
    expect(ids.some((id) => id.startsWith('dp-'))).toBe(false);
    expect(ids).toContain('save');
    expect(ids).toContain('add-callout');
  });

  it('keeps the save subtitle and refusal branches for clean, blocked and ready saves', () => {
    const clean = buildVisualEditCommands(createInput({ canSave: false }));
    expect(byId(clean, 'save').subtitle).toBe('All changes saved');
    const cleanOnSave = vi.fn();
    const cleanOnOpenChange = vi.fn();
    byId(
      buildVisualEditCommands(
        createInput({
          canSave: false,
          onSave: cleanOnSave,
          onOpenChange: cleanOnOpenChange,
        })
      ),
      'save'
    ).run();
    expect(cleanOnSave).not.toHaveBeenCalled();
    expect(cleanOnOpenChange).toHaveBeenCalledWith(false);

    const blocked = buildVisualEditCommands(
      createInput({
        canSave: false,
        saveBlockedReason: 'Reload the saved document before saving',
      })
    );
    expect(byId(blocked, 'save').subtitle).toBe('Reload the saved document before saving');
    const blockedOnSave = vi.fn();
    const blockedOnOpenChange = vi.fn();
    byId(
      buildVisualEditCommands(
        createInput({
          canSave: false,
          saveBlockedReason: 'Reload the saved document before saving',
          onSave: blockedOnSave,
          onOpenChange: blockedOnOpenChange,
        })
      ),
      'save'
    ).run();
    expect(blockedOnSave).toHaveBeenCalledTimes(1);
    expect(blockedOnOpenChange).toHaveBeenCalledWith(false);

    const emptyReason = buildVisualEditCommands(
      createInput({ canSave: false, saveBlockedReason: '' })
    );
    expect(byId(emptyReason, 'save').subtitle).toBe('');
    const emptyReasonOnSave = vi.fn();
    byId(
      buildVisualEditCommands(
        createInput({ canSave: false, saveBlockedReason: '', onSave: emptyReasonOnSave })
      ),
      'save'
    ).run();
    expect(emptyReasonOnSave).not.toHaveBeenCalled();
  });

  it('wires every direct action callback and closes the palette after it runs', () => {
    const spies = {
      onOpenChange: vi.fn(),
      onSave: vi.fn(),
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      onToggleInspector: vi.fn(),
      onToggleBadges: vi.fn(),
      onToggleFrames: vi.fn(),
      onOpenMedia: vi.fn(),
      onOpenSettings: vi.fn(),
      onOpenRevisions: vi.fn(),
      onOpenCrm: vi.fn(),
      onOpenDiagnostics: vi.fn(),
      onExportJson: vi.fn(),
      onOpenDataPoints: vi.fn(),
      onOpenA11yAuditor: vi.fn(),
      onOpenDiff: vi.fn(),
      onOpenVisualComposer: vi.fn(),
      onOpenBlockLibrary: vi.fn(),
      onOpenNavigator: vi.fn(),
      onOpenShortcuts: vi.fn(),
      onExit: vi.fn(),
    };
    const commands = buildVisualEditCommands(createInput(spies));
    const wiring: Array<[string, ReturnType<typeof vi.fn>]> = [
      ['save', spies.onSave],
      ['undo', spies.onUndo],
      ['redo', spies.onRedo],
      ['toggle-inspector', spies.onToggleInspector],
      ['toggle-badges', spies.onToggleBadges],
      ['toggle-frames', spies.onToggleFrames],
      ['media-library', spies.onOpenMedia],
      ['page-settings', spies.onOpenSettings],
      ['revisions', spies.onOpenRevisions],
      ['crm', spies.onOpenCrm],
      ['diagnostics', spies.onOpenDiagnostics],
      ['export-json', spies.onExportJson],
      ['datapoints-matrix', spies.onOpenDataPoints],
      ['a11y-audit', spies.onOpenA11yAuditor],
      ['visual-diff', spies.onOpenDiff],
      ['visual-composer', spies.onOpenVisualComposer],
      ['block-library', spies.onOpenBlockLibrary],
      ['page-navigator', spies.onOpenNavigator],
      ['shortcuts', spies.onOpenShortcuts],
      ['exit', spies.onExit],
    ];

    for (const [id, action] of wiring) {
      action.mockClear();
      spies.onOpenChange.mockClear();
      byId(commands, id).run();
      expect(action).toHaveBeenCalledTimes(1);
      expect(action.mock.calls[0]).toEqual([]);
      expect(spies.onOpenChange).toHaveBeenCalledTimes(1);
      expect(spies.onOpenChange).toHaveBeenCalledWith(false);
      expect(action.mock.invocationCallOrder[0]).toBeLessThan(
        spies.onOpenChange.mock.invocationCallOrder[0]
      );
    }
  });

  it('runs viewport, rotate, block and section commands with their arguments and closes', () => {
    const onOpenChange = vi.fn();
    const onSetViewportMode = vi.fn();
    const onRotateOrientation = vi.fn();
    const onAddNewBlock = vi.fn();
    const onSelectSection = vi.fn();
    const commands = buildVisualEditCommands(
      createInput({
        onOpenChange,
        onSetViewportMode,
        onRotateOrientation,
        onAddNewBlock,
        onSelectSection,
      })
    );

    byId(commands, 'viewport-tablet').run();
    expect(onSetViewportMode).toHaveBeenLastCalledWith('tablet');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    byId(commands, 'rotate-orientation').run();
    expect(onRotateOrientation).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    byId(commands, 'add-callout').run();
    expect(onAddNewBlock).toHaveBeenLastCalledWith('callout');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    byId(commands, 'section-sec-1').run();
    expect(onSelectSection).toHaveBeenLastCalledWith(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('closes before spotlighting a live DataPoint', () => {
    const order: string[] = [];
    const onSelectDataPoint = vi.fn((name: string) => order.push(`select:${name}`));
    const commands = buildVisualEditCommands(
      createInput({
        onOpenChange: vi.fn((open: boolean) => order.push(`open:${open}`)),
        onSelectDataPoint,
      })
    );

    byId(commands, 'dp-gallery.hero.headline').run();

    expect(onSelectDataPoint).toHaveBeenCalledWith('gallery.hero.headline');
    expect(order).toEqual(['open:false', 'select:gallery.hero.headline']);
  });

  it('reflects toggle state, theme and viewport/orientation state in labels and icons', () => {
    const light = buildVisualEditCommands(
      createInput({
        themeMode: 'light',
        showInspector: false,
        showBadges: false,
        showFrames: false,
        viewportMode: 'desktop',
        deviceOrientation: 'portrait',
      })
    );

    expect(byId(light, 'toggle-inspector').title).toBe('Inspector HUD: Enable');
    expect(byId(light, 'toggle-badges').title).toBe('In-Page Section Badges: Show');
    expect(byId(light, 'toggle-frames').title).toBe('Section Outlines: Show');
    expect(byId(light, 'toggle-frames').icon).toEqual({
      kind: 'glyph',
      glyph: 'eye',
      className: 'text-slate-400',
    });
    expect(byId(light, 'cycle-theme')).toMatchObject({
      title: 'Cycle Theme (Current: light)',
      icon: { kind: 'glyph', glyph: 'sun', className: 'text-amber-400' },
    });
    expect(byId(light, 'viewport-desktop').subtitle).toBe('Currently active');
    expect(byId(light, 'viewport-tablet').subtitle).toBe('Simulate iPad / tablet frame');
    expect(byId(light, 'viewport-tablet').title).toBe('Tablet Viewport (768px — portrait)');
    expect(byId(light, 'viewport-mobile').title).toBe('Mobile Viewport (390px — portrait)');
    expect(byId(light, 'rotate-orientation').title).toBe('Rotate Device Orientation (Landscape)');

    const dark = buildVisualEditCommands(
      createInput({
        themeMode: 'dark',
        showInspector: true,
        showBadges: true,
        showFrames: true,
        viewportMode: 'mobile',
        deviceOrientation: 'landscape',
      })
    );
    expect(byId(dark, 'toggle-inspector').title).toBe('Inspector HUD: Disable');
    expect(byId(dark, 'toggle-badges').title).toBe('In-Page Section Badges: Hide');
    expect(byId(dark, 'toggle-frames').title).toBe('Section Outlines: Hide');
    expect(byId(dark, 'toggle-frames').icon).toEqual({
      kind: 'glyph',
      glyph: 'eye-off',
      className: 'text-slate-400',
    });
    expect(byId(dark, 'cycle-theme').icon).toEqual({
      kind: 'glyph',
      glyph: 'moon',
      className: 'text-blue-400',
    });
    expect(byId(dark, 'viewport-mobile').subtitle).toBe('Currently active');
    expect(byId(dark, 'viewport-desktop').subtitle).toBe('Switch to desktop view');
    expect(byId(dark, 'viewport-tablet').title).toBe('Tablet Viewport (768px — landscape)');
    expect(byId(dark, 'viewport-mobile').title).toBe('Mobile Viewport (390px — landscape)');
    expect(byId(dark, 'rotate-orientation').title).toBe('Rotate Device Orientation (Portrait)');

    const system = buildVisualEditCommands(createInput({ themeMode: 'system' }));
    expect(byId(system, 'cycle-theme')).toMatchObject({
      title: 'Cycle Theme (Current: system)',
      icon: { kind: 'glyph', glyph: 'monitor', className: 'text-emerald-400' },
    });
  });

  it('cycles the theme without closing the palette', () => {
    const onCycleTheme = vi.fn();
    const onOpenChange = vi.fn();
    const commands = buildVisualEditCommands(createInput({ onCycleTheme, onOpenChange }));

    byId(commands, 'cycle-theme').run();

    expect(onCycleTheme).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
