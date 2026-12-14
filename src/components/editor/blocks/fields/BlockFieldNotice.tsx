'use client';

import type { ReactNode } from 'react';
import { BLOCK_EDITOR_PRESETS, type BlockEditorSurface } from './presets';

export interface BlockFieldNoticeProps {
  surface: BlockEditorSurface;
  testId: string;
  tone?: 'error' | 'warning';
  children: ReactNode;
}

/**
 * A validation or accessibility notice attached to a block field.
 *
 * A warning is a status and an error is an alert, decided here once. Both
 * surfaces render the same notice with the same test hook, so a rule cannot be
 * an alert in the document and silent in the inspector.
 */
export function BlockFieldNotice({
  surface,
  testId,
  tone = 'warning',
  children,
}: BlockFieldNoticeProps) {
  const preset = BLOCK_EDITOR_PRESETS[surface];
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid={testId}
      data-surface={surface}
      className={tone === 'error' ? preset.errorClass : preset.warningClass}
    >
      {children}
    </p>
  );
}
