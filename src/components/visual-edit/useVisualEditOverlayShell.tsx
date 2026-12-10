'use client';

import { useVisualEditShellActions } from './useVisualEditShellActions';
import { useVisualEditShellAuthoring } from './useVisualEditShellAuthoring';
import { useVisualEditShellComposer } from './useVisualEditShellComposer';
import { useVisualEditShellContext } from './useVisualEditShellContext';
import { useVisualEditShellDialogs } from './useVisualEditShellDialogs';
import { useVisualEditShellDocument } from './useVisualEditShellDocument';
import { useVisualEditShellLoad } from './useVisualEditShellLoad';
import { useVisualEditShellPanels } from './useVisualEditShellPanels';
import { useVisualEditShellSections } from './useVisualEditShellSections';

export type { ImageEditSession, InlineEditSession, LinkModalRequest } from './visual-edit-types';

/**
 * The visual-edit shell is assembled from concern modules, in dependency order.
 * Each one receives the values the previous one produced and returns the
 * combined set; none contains product JSX.
 */
export function useVisualEditOverlayShell() {
  const context = useVisualEditShellContext();
  const document = useVisualEditShellDocument(context);
  const dialogs = useVisualEditShellDialogs(document);
  const composer = useVisualEditShellComposer(dialogs);
  const load = useVisualEditShellLoad(composer);
  const authoring = useVisualEditShellAuthoring(load);
  const sections = useVisualEditShellSections(authoring);
  const actions = useVisualEditShellActions(sections);
  return useVisualEditShellPanels(actions);
}
