import type { Block } from '@/lib/blocks';
import type { VisualSection } from '@/lib/visual-sections';
import type { ViewportMode } from './useVisualEditViewport';
import { BLOCK_TYPE_OPTIONS } from './visual-edit-block-types';

/**
 * Visual editor command palette catalog.
 *
 * Owns the complete command list the palette offers: core Actions, Viewports,
 * the shared Add Block options, section jumps and live DataPoint jumps. It
 * also owns conditional inclusion (`undo`/`redo` only when available, optional
 * tools only when their callback is supplied), titles, subtitles, shortcuts,
 * category labels, ordering and icon descriptors (a glyph name or block type
 * plus the icon colour class). It also owns close ordering: most commands call
 * `onOpenChange(false)` after their action, `cycle-theme` leaves the palette
 * open, and a DataPoint command closes before invoking `onSelectDataPoint`. It
 * exports the shared palette prop contract (`VisualEditCommandPaletteProps`)
 * that `CommandPaletteProps` extends. Commands are plain data with a `run`
 * callback; this module does not render React icons, dialog chrome or list
 * rows, and it does not own query state, filtering, grouping, selection,
 * keyboard handling, DOM scanning, spotlight scrolling or any action's effect.
 * Callers supply the callbacks (`onSave`, `onAddNewBlock`, `onOpenDataPoints`,
 * ...).
 */
export type VisualEditCommandCategory =
  | 'Actions'
  | 'Sections'
  | 'Data Points'
  | 'Add Block'
  | 'Viewports';

export type VisualEditCommandGlyph =
  | 'activity'
  | 'database'
  | 'download'
  | 'eye'
  | 'eye-off'
  | 'folder-open'
  | 'history'
  | 'layers'
  | 'list-tree'
  | 'monitor'
  | 'moon'
  | 'pen-line'
  | 'redo'
  | 'rotate-cw'
  | 'settings'
  | 'shield-check'
  | 'sliders-horizontal'
  | 'smartphone'
  | 'sparkles'
  | 'sun'
  | 'tablet'
  | 'type'
  | 'undo'
  | 'users-round'
  | 'x';

export type VisualEditCommandIcon =
  | { kind: 'glyph'; glyph: VisualEditCommandGlyph; className: string }
  | { kind: 'block'; blockType: Block['type']; className: string };

export interface VisualEditCommand {
  id: string;
  category: VisualEditCommandCategory;
  title: string;
  subtitle?: string;
  shortcut?: string;
  icon: VisualEditCommandIcon;
  run: () => void;
}

export interface VisualEditLiveDataPoint {
  name: string;
  preview: string;
}

export interface VisualEditCommandPaletteProps {
  sections: VisualSection[];
  canSave: boolean;
  /** Why Save is unavailable even though the document is dirty. */
  saveBlockedReason?: string;
  canUndo: boolean;
  canRedo: boolean;
  viewportMode: ViewportMode;
  deviceOrientation: 'portrait' | 'landscape';
  themeMode: 'light' | 'dark' | 'system';
  showBadges: boolean;
  showFrames: boolean;
  showInspector: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectSection: (blockIndex: number) => void;
  onAddNewBlock: (type: Block['type']) => void;
  onSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetViewportMode: (mode: ViewportMode) => void;
  onRotateOrientation: () => void;
  onCycleTheme: () => void;
  onToggleBadges: () => void;
  onToggleFrames: () => void;
  onToggleInspector: () => void;
  onOpenMedia: () => void;
  onOpenSettings: () => void;
  onOpenRevisions: () => void;
  onOpenCrm: (tab?: 'constituents' | 'events' | 'news' | 'links') => void;
  onOpenShortcuts: () => void;
  onOpenDiagnostics: () => void;
  onOpenDataPoints?: () => void;
  onOpenA11yAuditor?: () => void;
  onOpenDiff?: () => void;
  onOpenVisualComposer?: () => void;
  onOpenBlockLibrary?: () => void;
  onOpenNavigator?: () => void;
  onExportJson: () => void;
  onExit: () => void;
}

export interface VisualEditCommandCatalogInput extends VisualEditCommandPaletteProps {
  liveDataPoints: readonly VisualEditLiveDataPoint[];
  onSelectDataPoint: (name: string) => void;
}

const glyph = (name: VisualEditCommandGlyph, className: string): VisualEditCommandIcon => ({
  kind: 'glyph',
  glyph: name,
  className,
});

const blockIcon = (blockType: Block['type']): VisualEditCommandIcon => ({
  kind: 'block',
  blockType,
  className: 'text-accent-gold',
});

export function buildVisualEditCommands(input: VisualEditCommandCatalogInput): VisualEditCommand[] {
  const {
    sections,
    liveDataPoints,
    canSave,
    saveBlockedReason,
    canUndo,
    canRedo,
    viewportMode,
    deviceOrientation,
    themeMode,
    showBadges,
    showFrames,
    showInspector,
    onOpenChange,
    onSelectSection,
    onAddNewBlock,
    onSave,
    onUndo,
    onRedo,
    onSetViewportMode,
    onRotateOrientation,
    onCycleTheme,
    onToggleBadges,
    onToggleFrames,
    onToggleInspector,
    onOpenMedia,
    onOpenSettings,
    onOpenRevisions,
    onOpenCrm,
    onOpenShortcuts,
    onOpenDiagnostics,
    onOpenDataPoints,
    onOpenA11yAuditor,
    onOpenDiff,
    onOpenVisualComposer,
    onOpenBlockLibrary,
    onOpenNavigator,
    onExportJson,
    onExit,
    onSelectDataPoint,
  } = input;

  const list: VisualEditCommand[] = [];
  const closeAfter = (run: () => void) => () => {
    run();
    onOpenChange(false);
  };

  // Core Actions
  list.push({
    id: 'save',
    category: 'Actions',
    title: 'Save to Supabase Database',
    subtitle: saveBlockedReason ?? (canSave ? 'Commit all pending changes' : 'All changes saved'),
    shortcut: '⌘S',
    icon: glyph('sparkles', 'text-accent-gold'),
    run: () => {
      // A clean document has nothing to commit. Running the save handler here
      // would create a CMS row for a page that never changed; a blocked dirty
      // document still calls through so the overlay can explain the refusal.
      if (!canSave && !saveBlockedReason) {
        onOpenChange(false);
        return;
      }
      onSave();
      onOpenChange(false);
    },
  });

  if (canUndo) {
    list.push({
      id: 'undo',
      category: 'Actions',
      title: 'Undo Edit',
      shortcut: '⌘Z',
      icon: glyph('undo', 'text-sky-400'),
      run: closeAfter(onUndo),
    });
  }

  if (canRedo) {
    list.push({
      id: 'redo',
      category: 'Actions',
      title: 'Redo Edit',
      shortcut: '⌘⇧Z',
      icon: glyph('redo', 'text-sky-400'),
      run: closeAfter(onRedo),
    });
  }

  list.push(
    {
      id: 'toggle-inspector',
      category: 'Actions',
      title: `Inspector HUD: ${showInspector ? 'Disable' : 'Enable'}`,
      subtitle: 'Live element hover badge with tag, size & key info',
      shortcut: '⌘I',
      icon: glyph('eye', 'text-emerald-400'),
      run: closeAfter(onToggleInspector),
    },
    {
      id: 'toggle-badges',
      category: 'Actions',
      title: `In-Page Section Badges: ${showBadges ? 'Hide' : 'Show'}`,
      subtitle: 'Pills marking editable content boundaries',
      icon: glyph('layers', 'text-accent-gold'),
      run: closeAfter(onToggleBadges),
    },
    {
      id: 'toggle-frames',
      category: 'Actions',
      title: `Section Outlines: ${showFrames ? 'Hide' : 'Show'}`,
      subtitle: 'Dashed frame borders around sections',
      icon: showFrames ? glyph('eye-off', 'text-slate-400') : glyph('eye', 'text-slate-400'),
      run: closeAfter(onToggleFrames),
    },
    {
      id: 'cycle-theme',
      category: 'Actions',
      title: `Cycle Theme (Current: ${themeMode})`,
      subtitle: 'Preview site in light, dark or system contrast',
      icon:
        themeMode === 'light'
          ? glyph('sun', 'text-amber-400')
          : themeMode === 'dark'
            ? glyph('moon', 'text-blue-400')
            : glyph('monitor', 'text-emerald-400'),
      run: () => {
        onCycleTheme();
      },
    },
    {
      id: 'media-library',
      category: 'Actions',
      title: 'Open Supabase Media Library',
      subtitle: 'Browse and upload images to cloud S3 bucket',
      icon: glyph('folder-open', 'text-accent-gold'),
      run: closeAfter(onOpenMedia),
    },
    {
      id: 'page-settings',
      category: 'Actions',
      title: 'Page Settings & SEO Metadata',
      subtitle: 'Configure title, slug, featured image & SERP preview',
      icon: glyph('settings', 'text-purple-400'),
      run: closeAfter(onOpenSettings),
    },
    {
      id: 'revisions',
      category: 'Actions',
      title: 'Revision History & Restorations',
      subtitle: 'View timestamped snapshots and restore past edits',
      icon: glyph('history', 'text-amber-300'),
      run: closeAfter(onOpenRevisions),
    },
    {
      id: 'crm',
      category: 'Actions',
      title: 'Civic CRM & Outreach Panel',
      subtitle: 'Constituents, calendar events, newsletters & links',
      icon: glyph('users-round', 'text-emerald-400'),
      run: closeAfter(onOpenCrm),
    },
    {
      id: 'diagnostics',
      category: 'Actions',
      title: 'System Diagnostics & Edge Status',
      subtitle: 'Latency probes, Postgres connectivity & media health',
      icon: glyph('activity', 'text-rose-400'),
      run: closeAfter(onOpenDiagnostics),
    },
    {
      id: 'export-json',
      category: 'Actions',
      title: 'Export Page JSON Snapshot',
      subtitle: 'Download complete structured block tree as portable JSON',
      icon: glyph('download', 'text-sky-300'),
      run: closeAfter(onExportJson),
    }
  );

  if (onOpenDataPoints) {
    list.push({
      id: 'datapoints-matrix',
      category: 'Actions',
      title: 'Open Page DataPoints Matrix',
      subtitle: 'Inspect, spotlight, and batch-edit all live database fields',
      shortcut: '⌘⇧D',
      icon: glyph('database', 'text-sky-400'),
      run: closeAfter(onOpenDataPoints),
    });
  }

  if (onOpenA11yAuditor) {
    list.push({
      id: 'a11y-audit',
      category: 'Actions',
      title: 'Run Civic A11y & SEO Health Audit',
      subtitle: 'Scan live DOM for image alt text, heading hierarchy, and empty data',
      shortcut: '⌘⇧A',
      icon: glyph('shield-check', 'text-emerald-400'),
      run: closeAfter(onOpenA11yAuditor),
    });
  }

  if (onOpenDiff) {
    list.push({
      id: 'visual-diff',
      category: 'Actions',
      title: 'Review Visual Changes & Draft Diff',
      subtitle: 'Inspect exact draft diffs against published database before committing',
      shortcut: '⌘⇧V',
      icon: glyph('activity', 'text-accent-gold'),
      run: closeAfter(onOpenDiff),
    });
  }

  if (onOpenVisualComposer) {
    list.push({
      id: 'visual-composer',
      category: 'Actions',
      title: 'Visual Composer: Design & Box Model Inspector',
      subtitle: 'Full spacing, typography, borders, backgrounds & responsive visibility',
      shortcut: '⌘E',
      icon: glyph('sliders-horizontal', 'text-accent-gold'),
      run: closeAfter(onOpenVisualComposer),
    });
  }

  if (onOpenBlockLibrary) {
    list.push({
      id: 'block-library',
      category: 'Actions',
      title: 'Visual Composer: Element Library & Templates',
      subtitle: 'Insert pre-built civic blocks, callouts, tables, and media',
      shortcut: '⌘⇧E',
      icon: glyph('layers', 'text-emerald-400'),
      run: closeAfter(onOpenBlockLibrary),
    });
  }

  if (onOpenNavigator) {
    list.push({
      id: 'page-navigator',
      category: 'Actions',
      title: 'Visual Composer: Structure Navigator & Page Tree',
      subtitle: 'Tree view outline, reorder blocks, jump to element on canvas',
      shortcut: '⌘7',
      icon: glyph('list-tree', 'text-sky-400'),
      run: closeAfter(onOpenNavigator),
    });
  }

  list.push(
    {
      id: 'shortcuts',
      category: 'Actions',
      title: 'Keyboard Shortcuts Cheat Sheet',
      shortcut: '⌘/',
      icon: glyph('pen-line', 'text-accent-gold'),
      run: closeAfter(onOpenShortcuts),
    },
    {
      id: 'exit',
      category: 'Actions',
      title: 'Exit Visual Editor',
      subtitle: 'Close editing overlay and return to standard page view',
      icon: glyph('x', 'text-rose-400'),
      run: closeAfter(onExit),
    }
  );

  // Viewport Modes
  list.push(
    {
      id: 'viewport-desktop',
      category: 'Viewports',
      title: 'Desktop Viewport (100% Full Width)',
      subtitle: viewportMode === 'desktop' ? 'Currently active' : 'Switch to desktop view',
      icon: glyph('monitor', 'text-sky-400'),
      run: closeAfter(() => onSetViewportMode('desktop')),
    },
    {
      id: 'viewport-tablet',
      category: 'Viewports',
      title: `Tablet Viewport (768px — ${deviceOrientation})`,
      subtitle: viewportMode === 'tablet' ? 'Currently active' : 'Simulate iPad / tablet frame',
      icon: glyph('tablet', 'text-purple-400'),
      run: closeAfter(() => onSetViewportMode('tablet')),
    },
    {
      id: 'viewport-mobile',
      category: 'Viewports',
      title: `Mobile Viewport (390px — ${deviceOrientation})`,
      subtitle: viewportMode === 'mobile' ? 'Currently active' : 'Simulate iPhone frame',
      icon: glyph('smartphone', 'text-emerald-400'),
      run: closeAfter(() => onSetViewportMode('mobile')),
    },
    {
      id: 'rotate-orientation',
      category: 'Viewports',
      title: `Rotate Device Orientation (${deviceOrientation === 'portrait' ? 'Landscape' : 'Portrait'})`,
      subtitle: 'Toggle between portrait and landscape canvas preview',
      icon: glyph('rotate-cw', 'text-amber-400'),
      run: closeAfter(onRotateOrientation),
    }
  );

  // Add Block Types: the visual add order and labels are shared configuration.
  for (const option of BLOCK_TYPE_OPTIONS) {
    list.push({
      id: `add-${option.type}`,
      category: 'Add Block',
      title: `Add ${option.label}`,
      subtitle: `Insert new ${option.type} block at bottom of document`,
      icon: blockIcon(option.type),
      run: closeAfter(() => onAddNewBlock(option.type)),
    });
  }

  // Sections on page
  for (const section of sections) {
    list.push({
      id: `section-${section.key}`,
      category: 'Sections',
      title: `${section.ordinal}. ${section.label}`,
      subtitle: `Block index #${section.blockIndex}`,
      icon: glyph('type', 'text-accent-gold'),
      run: closeAfter(() => onSelectSection(section.blockIndex)),
    });
  }

  // Live DataPoints on page
  for (const dataPoint of liveDataPoints) {
    list.push({
      id: `dp-${dataPoint.name}`,
      category: 'Data Points',
      title: dataPoint.name,
      subtitle: dataPoint.preview ? `"${dataPoint.preview}"` : 'Direct Supabase DataPoint',
      icon: glyph('database', 'text-sky-400'),
      run: () => {
        onOpenChange(false);
        onSelectDataPoint(dataPoint.name);
      },
    });
  }

  return list;
}
