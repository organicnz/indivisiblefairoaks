import type { LinkGateIntent } from '@/components/admin/editorial/useLinkGate';

/** The four writes the overlay can make that reach a live page. */
export type VisualEditWrite = 'publication' | 'save' | 'settings' | 'initialize';

/**
 * Which overlay writes need the internal-link check first.
 *
 * Pure, because the rule is easy to get subtly wrong and hard to read inside a
 * hook chain: the overlay publishes through the status toggle, saves through
 * the keyboard and every save control, writes the whole document again from the
 * page-settings dialog, and connects a rendered page through the sidebar. Each
 * one is checked only when the result is live, and taking a page down is never
 * checked.
 *
 * - **publication**: the toggle. A draft becomes live, so it is checked. A
 *   published page leaving the site is not.
 * - **save**: a manual save of an already published page writes its body to the
 *   live row, so it is checked. A save of a draft is not.
 * - **settings**: the dialog writes the body and the status together. It is
 *   checked when the status it saves is published; the banner names the change
 *   if that is a new publish and the write otherwise.
 * - **initialize**: the Connect control creates the document's first row (a
 *   page or a copy region) with `status: 'publish'`. There is no row to protect
 *   yet, but the write itself makes the URL live, so it is always checked.
 *
 * A null row is a document with no saved page yet. Connect and a page-settings
 * save that writes `publish` both create the first live row, so those two
 * writes are checked; every other write has no live URL to protect.
 */
export function visualEditGateIntent(input: {
  write: VisualEditWrite;
  /** The row's stored status. A database string, so only `publish` is special. */
  rowStatus: string | null;
  pageStatus: 'publish' | 'draft';
}): LinkGateIntent | null {
  const { write, rowStatus, pageStatus } = input;
  if (write === 'initialize') return 'publish';
  if (rowStatus === null) {
    // The dialog creates the row on save. A save that publishes makes the URL
    // live exactly as Connect does, even though no row exists yet.
    return write === 'settings' && pageStatus === 'publish' ? 'publish' : null;
  }
  if (write === 'publication') return rowStatus === 'publish' ? null : 'publish';
  if (write === 'save') return rowStatus === 'publish' ? 'save' : null;
  if (pageStatus !== 'publish') return null;
  return rowStatus === 'publish' ? 'save' : 'publish';
}
