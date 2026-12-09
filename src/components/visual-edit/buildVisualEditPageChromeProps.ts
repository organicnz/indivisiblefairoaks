import type { VisualEditComposerScope } from './visual-edit-composer-scope';

type PageChromeScope = Pick<
  VisualEditComposerScope,
  'document' | 'selection' | 'sections' | 'chrome' | 'inline' | 'actions'
>;

export function buildVisualEditPageChromeProps(scope: PageChromeScope) {
  const { document: doc, selection, sections, chrome } = scope;
  return {
    breadcrumb: {
      visible:
        doc.enabled &&
        doc.isAdmin &&
        !chrome.dockCollapsed &&
        Boolean(scope.inline.session || selection.activeBlockIndex !== null),
      pageTitle: doc.contentRow?.title || doc.pageTitle || doc.target?.label || doc.pathname,
      pathname: doc.pathname,
      activeRegionLabel: scope.inline.session?.copyRegionId || doc.activeRegion?.label || null,
      activeSectionLabel:
        scope.inline.session?.blockIndex !== null && scope.inline.session?.blockIndex !== undefined
          ? sections.sections.find(
              (section) => section.blockIndex === scope.inline.session?.blockIndex
            )?.label || null
          : selection.activeBlockIndex !== null
            ? sections.sections.find((section) => section.blockIndex === selection.activeBlockIndex)
                ?.label || null
            : null,
      activeTag: scope.inline.session?.element?.tagName?.toLowerCase() || null,
      activeDataPointKey: scope.inline.session?.dataPointKey || null,
      onFocusSection:
        selection.activeBlockIndex !== null
          ? () => scope.actions.openEditSection(selection.activeBlockIndex!)
          : undefined,
      onOpenDataPoints: () => chrome.setDataPointDrawerOpen(true),
    },
    viewport: {
      viewportMode: chrome.viewportMode,
      deviceOrientation: chrome.deviceOrientation,
      onRotate: chrome.rotateOrientation,
      onReset: () => chrome.setViewportMode('desktop'),
    },
    inspector: {
      enabled:
        doc.enabled &&
        doc.isAdmin &&
        chrome.showInspector &&
        doc.documentLoadState === 'ready' &&
        !doc.unsaveableReason,
      inlineActive: Boolean(scope.inline.session || scope.inline.imageSession),
      onOpenStudio: () => {
        const targetIndex = selection.activeBlockIndex ?? (doc.blocks.length > 0 ? 0 : null);
        if (targetIndex !== null) scope.actions.openComposer('block', targetIndex);
      },
    },
  };
}
