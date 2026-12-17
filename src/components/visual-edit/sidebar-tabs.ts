export const SIDEBAR_TAB_ORDER = ['composer', 'blocks', 'library'] as const;
export type SidebarTab = (typeof SIDEBAR_TAB_ORDER)[number];

export type SidebarTabKeyEvent = {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
};

/**
 * Resolves the next sidebar tab for a key press, or null when the key is not
 * owned by the tablist. Modified arrows belong to the page and to the composer
 * inspector (Alt+ArrowLeft/Right cycles its tabs).
 */
export function resolveSidebarTabKey(
  current: SidebarTab,
  event: SidebarTabKeyEvent
): SidebarTab | null {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const index = SIDEBAR_TAB_ORDER.indexOf(current);
  if (index < 0) return null;
  if (event.key === 'ArrowRight') return SIDEBAR_TAB_ORDER[(index + 1) % SIDEBAR_TAB_ORDER.length];
  if (event.key === 'ArrowLeft') {
    return SIDEBAR_TAB_ORDER[(index - 1 + SIDEBAR_TAB_ORDER.length) % SIDEBAR_TAB_ORDER.length];
  }
  if (event.key === 'Home') return SIDEBAR_TAB_ORDER[0];
  if (event.key === 'End') return SIDEBAR_TAB_ORDER[SIDEBAR_TAB_ORDER.length - 1];
  return null;
}
