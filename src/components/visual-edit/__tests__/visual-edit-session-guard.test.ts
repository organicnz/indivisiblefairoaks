// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  VISUAL_COMPOSER_REFUSALS,
  visualEditSessionBlocker,
} from '@/components/visual-edit/visual-edit-session-guard';

describe('visualEditSessionBlocker', () => {
  it('returns null when no session is open', () => {
    expect(visualEditSessionBlocker({}, 'saving page settings')).toBeNull();
    expect(
      visualEditSessionBlocker(
        { inlineEditOpen: false, imageEditOpen: false, composerOpen: false },
        'saving page settings'
      )
    ).toBeNull();
  });

  it('blocks on inline edit, then image edit, then the composer draft', () => {
    const allOpen = { inlineEditOpen: true, imageEditOpen: true, composerOpen: true };

    expect(visualEditSessionBlocker(allOpen, 'saving page settings')).toBe(
      'Save or cancel the inline text edit before saving page settings.'
    );
    expect(
      visualEditSessionBlocker({ ...allOpen, inlineEditOpen: false }, 'saving page settings')
    ).toBe('Save or cancel the image edit before saving page settings.');
    expect(
      visualEditSessionBlocker(
        { ...allOpen, inlineEditOpen: false, imageEditOpen: false },
        'saving page settings'
      )
    ).toBe('Close the composer before saving page settings.');
  });

  it('keeps the action clause verbatim across toast actions', () => {
    expect(visualEditSessionBlocker({ inlineEditOpen: true }, 'changing the page')).toBe(
      'Save or cancel the inline text edit before changing the page.'
    );
    expect(visualEditSessionBlocker({ imageEditOpen: true }, 'changing publication status')).toBe(
      'Save or cancel the image edit before changing publication status.'
    );
    expect(visualEditSessionBlocker({ composerOpen: true }, 'turning off visual editing')).toBe(
      'Close the composer before turning off visual editing.'
    );
  });

  it('uses named composer copy only for the composer blocker', () => {
    expect(
      visualEditSessionBlocker(
        { inlineEditOpen: true, composerOpen: true },
        'reloading the document',
        { composerMessage: VISUAL_COMPOSER_REFUSALS.replaceDraft }
      )
    ).toBe('Save or cancel the inline text edit before reloading the document.');
    expect(
      visualEditSessionBlocker({ composerOpen: true }, 'reloading the document', {
        composerMessage: VISUAL_COMPOSER_REFUSALS.replaceDraft,
      })
    ).toBe('Close the composer before reloading or replacing the document.');
    expect(
      visualEditSessionBlocker({ composerOpen: true }, 'changing media', {
        composerMessage: VISUAL_COMPOSER_REFUSALS.changePageImage,
      })
    ).toBe(
      "Close the composer to change the page image. Use the image inspector's Library button for a block."
    );
    expect(
      visualEditSessionBlocker({ composerOpen: true }, 'selecting a different block', {
        composerMessage: VISUAL_COMPOSER_REFUSALS.selectBlock,
      })
    ).toBe('Close the composer to select a different block — it owns the open draft.');
  });

  it('drops only the trailing period for disabled/title copy', () => {
    expect(
      visualEditSessionBlocker(
        { inlineEditOpen: true, imageEditOpen: true, composerOpen: true },
        'connecting this page',
        { trailingPeriod: false }
      )
    ).toBe('Save or cancel the inline text edit before connecting this page');
    expect(
      visualEditSessionBlocker({ imageEditOpen: true }, 'connecting this page', {
        trailingPeriod: false,
      })
    ).toBe('Save or cancel the image edit before connecting this page');
    expect(
      visualEditSessionBlocker({ composerOpen: true }, 'connecting this page', {
        trailingPeriod: false,
      })
    ).toBe('Close the composer before connecting this page');
  });

  it('pins every named composer refusal sentence', () => {
    expect(VISUAL_COMPOSER_REFUSALS).toEqual({
      replaceDraft: 'Close the composer before reloading or replacing the document.',
      changePageImage:
        "Close the composer to change the page image. Use the image inspector's Library button for a block.",
      selectBlock: 'Close the composer to select a different block — it owns the open draft.',
      moveBlocksTitle: 'Close the composer to move blocks',
      changeSelectionTitle: 'Close the composer to change the block selection',
    });
  });
});
