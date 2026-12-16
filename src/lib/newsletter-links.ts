import type { LinkAttachment, LinkOverrideOptions } from '@/lib/content-links';

/**
 * Bulletin link destinations shared by the editor and server link gates.
 *
 * Owned here:
 * - the bulletin's two non-anchor destinations, `PDF` and `Archive`, in that
 *   order, as `LinkAttachment` values;
 * - the client `useLinkGate` input (`body`, empty `slug`, attachments);
 * - the server `enforceContentLinks` options (`status: 'publish'`, empty
 *   `ownSlug`, the override flag and the `save`/`send` refusal verb).
 *
 * Not owned here:
 * - the link rule, slug/upload lookup, override decision, refusal copy or
 *   gate result. Those stay in `src/lib/content-links.ts`,
 *   `src/lib/link-check.ts` (`enforceContentLinks`) and
 *   `src/lib/actions/content-links.ts` (`checkContentLinks`, reached through
 *   `useLinkGate`).
 * - URL normalization or filtering. Values pass through as supplied; the
 *   delegated gates keep their own empty-destination handling.
 * - authorization, validation, persistence, audit, email copy, sending,
 *   routing or rendering.
 */
export interface BulletinLinkFields {
  pdfUrl?: string | null;
  archiveUrl?: string | null;
}

export interface BulletinLinkGateInput extends BulletinLinkFields {
  body?: string | null;
}

export interface BulletinLinkCheckOptions extends BulletinLinkGateInput, LinkOverrideOptions {
  /** The verb in the server refusal sentence. Save is the default gate verb. */
  write?: 'save' | 'send';
}

/** The bulletin's PDF and Archive destinations, in the order readers see them. */
export function bulletinLinkAttachments({
  pdfUrl,
  archiveUrl,
}: BulletinLinkFields): LinkAttachment[] {
  return [
    { url: pdfUrl, label: 'PDF' },
    { url: archiveUrl, label: 'Archive' },
  ];
}

/** Build the `useLinkGate` input for the bulletin editor and broadcast dialog. */
export function bulletinLinkGateInput({ body, pdfUrl, archiveUrl }: BulletinLinkGateInput): {
  body: string;
  slug: '';
  attachments: LinkAttachment[];
} {
  return {
    body: body ?? '',
    slug: '',
    attachments: bulletinLinkAttachments({ pdfUrl, archiveUrl }),
  };
}

/**
 * Build the `enforceContentLinks` options for a bulletin save or send.
 *
 * A bulletin is always a live publish claim (a future schedule included) and
 * its public URL is `/newsletters/<slug>`, so the own slug stays empty and the
 * body gate does not mistake it for a single-segment content page.
 */
export function bulletinLinkCheckInput({
  body,
  pdfUrl,
  archiveUrl,
  allowBrokenLinks,
  write = 'save',
}: BulletinLinkCheckOptions): {
  body: string;
  status: 'publish';
  allowBrokenLinks: boolean | undefined;
  ownSlug: '';
  write: 'save' | 'send';
  attachments: LinkAttachment[];
} {
  return {
    body: body ?? '',
    status: 'publish',
    allowBrokenLinks,
    ownSlug: '',
    write,
    attachments: bulletinLinkAttachments({ pdfUrl, archiveUrl }),
  };
}
