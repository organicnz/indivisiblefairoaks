'use client';

import { useVisualEditOverlayShell } from './useVisualEditOverlayShell';
import { VisualEditComposerSurface } from './VisualEditComposerSurface';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';

/**
 * The public entry point. Every hook, guard, writer and dialog lives in a
 * fixed-order wiring layer; this component only decides whether the operator
 * may edit and hands the surface its explicit slices.
 */
export { VISUAL_EDIT_ROOT_ATTR } from './visual-edit-root-attr';
export type { ImageEditSession, InlineEditSession, LinkModalRequest } from './visual-edit-types';

export function VisualEditOverlay() {
  const shell = useVisualEditOverlayShell();
  if (!shell.enabled || !shell.isAdmin) return null;

  const scope: VisualEditComposerScope = shell.composerScope;
  return (
    <VisualEditComposerSurface
      document={scope.document}
      composer={scope.composer}
      selection={scope.selection}
      sections={scope.sections}
      inline={scope.inline}
      link={scope.link}
      dialogs={scope.dialogs}
      chrome={scope.chrome}
      context={scope.context}
      drag={scope.drag}
      actions={scope.actions}
    />
  );
}
