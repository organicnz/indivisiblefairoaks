import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';
import { getFocusableElements } from '@/components/ui/focusable';

/**
 * Composer-local keyboard behavior on the inspector panel.
 *
 * Tab is contained by the panel, because the composer covers the page and focus
 * walking behind it would be lost. Cmd/Ctrl+Enter applies from anywhere that is
 * not a text field. Document shortcuts (⌘E, ⌘S, history) stay in the window
 * capture layer `useComposerInspectorShortcuts`.
 */
export function handleComposerInspectorPanelKeyDown(
  e: ReactKeyboardEvent,
  asideRef: RefObject<HTMLElement | null>,
  onApply: () => void
): void {
  const target = e.target as HTMLElement;

  if (e.key === 'Tab') {
    const root = asideRef.current;
    if (!root) return;
    const focusable = getFocusableElements(root);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && (active === first || !active || !root.contains(active))) {
      e.preventDefault();
      last.focus();
    }
    return;
  }

  const typing =
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();

  if (typing) return;
  if (!mod) return;

  if (key === 'enter') {
    e.preventDefault();
    e.stopPropagation();
    onApply();
  }
}
