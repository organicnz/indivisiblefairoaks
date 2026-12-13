// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { visualEditGateIntent } from '@/components/visual-edit/visual-edit-link-gate';

/**
 * Which overlay writes ask the shared link rule first.
 *
 * The overlay has four write paths that can reach a live page: the status
 * toggle, a manual save, the page-settings dialog that writes body and status
 * together, and Connect, which creates the first row as published. The rule is
 * pure so it can be pinned here instead of inferred from a 15-hook wiring
 * chain.
 */

describe('visualEditGateIntent', () => {
  it('checks a draft going live', () => {
    expect(
      visualEditGateIntent({ write: 'publication', rowStatus: 'draft', pageStatus: 'draft' })
    ).toBe('publish');
  });

  it('never checks taking a page down', () => {
    expect(
      visualEditGateIntent({ write: 'publication', rowStatus: 'publish', pageStatus: 'draft' })
    ).toBeNull();
  });

  it('checks a save of a page that is already live', () => {
    expect(
      visualEditGateIntent({ write: 'save', rowStatus: 'publish', pageStatus: 'publish' })
    ).toBe('save');
  });

  it('does not check a save of a draft', () => {
    expect(
      visualEditGateIntent({ write: 'save', rowStatus: 'draft', pageStatus: 'draft' })
    ).toBeNull();
  });

  it('checks page settings that publish the page', () => {
    expect(
      visualEditGateIntent({ write: 'settings', rowStatus: 'draft', pageStatus: 'publish' })
    ).toBe('publish');
    expect(
      visualEditGateIntent({ write: 'settings', rowStatus: 'publish', pageStatus: 'publish' })
    ).toBe('save');
  });

  it('checks page settings that publish a page with no row yet', () => {
    expect(
      visualEditGateIntent({ write: 'settings', rowStatus: null, pageStatus: 'publish' })
    ).toBe('publish');
  });

  it('does not check page settings that leave the page a draft', () => {
    expect(
      visualEditGateIntent({ write: 'settings', rowStatus: 'publish', pageStatus: 'draft' })
    ).toBeNull();
  });

  it('checks Connect, because it publishes the first row', () => {
    expect(
      visualEditGateIntent({ write: 'initialize', rowStatus: null, pageStatus: 'draft' })
    ).toBe('publish');
    expect(
      visualEditGateIntent({ write: 'initialize', rowStatus: 'publish', pageStatus: 'publish' })
    ).toBe('publish');
  });

  it('has no live URL to protect before the page is saved, except on a publish write', () => {
    for (const write of ['publication', 'save'] as const) {
      expect(visualEditGateIntent({ write, rowStatus: null, pageStatus: 'publish' })).toBeNull();
    }
    expect(
      visualEditGateIntent({ write: 'settings', rowStatus: null, pageStatus: 'draft' })
    ).toBeNull();
  });
});
