import type { LinkOverrideOptions } from '@/lib/content-links';
import { enforceContentLinks, type LinkCheckClient } from '@/lib/link-check';
import { bulletinLinkCheckInput } from '@/lib/newsletter-links';
import { buildBulletinBroadcast } from '@/lib/newsletter-subscription';

/**
 * Shared preparation for the two bulletin email server actions.
 *
 * Owns the ordered gate-and-build preparation used by both
 * `sendCivicNewsletterTest` and `sendCivicNewsletterBroadcast`: builds the
 * bulletin link-gate input through `bulletinLinkCheckInput()` with the `send`
 * verb, the source's raw body and PDF/archive destinations, an empty own slug
 * and the caller's literal override; awaits `enforceContentLinks()`; returns a
 * refusal or unreadable error unchanged; then builds the email subject and body
 * through `buildBulletinBroadcast()`. The gate runs before email construction,
 * so a refused or unreadable check never builds an email. Both actions read the
 * same raw source fields and pass `allowBrokenLinks` straight through; this
 * module owns that shared orchestration and its success/refusal result shape.
 *
 * Not owned here: authorization (`requireAdmin`), the E2E send block
 * (`sendBlockedInE2E`), draft validation (`validateDraft`), slug derivation
 * (`slugifyNewsletter`), the saved-row read or scheduled-state check
 * (`newsletterPublicationState`), audience counting
 * (`getCivicNewsletterAudience`, `getBroadcastRecipientCount`), CRM/Resend
 * delivery (`sendCRMBroadcast`, `sendCRMBroadcastSelfTest`),
 * newsletter-confirmed targeting, campaign idempotency, action result
 * envelopes or UI. The link rule, slug/upload lookup, override decision and
 * refusal copy stay in `src/lib/content-links.ts` and `src/lib/link-check.ts`;
 * the destination list and gate input shape stay in
 * `src/lib/newsletter-links.ts`; email copy, ordering and the public reader
 * link stay in `buildBulletinBroadcast` in
 * `src/lib/newsletter-subscription.ts`.
 */
export interface BulletinBroadcastSource {
  title: string;
  dateLabel: string;
  description: string;
  body?: string | null;
  pdfUrl?: string | null;
  archiveUrl?: string | null;
  slug: string;
}

export interface PrepareBulletinBroadcastInput extends LinkOverrideOptions {
  adminClient: LinkCheckClient;
  source: BulletinBroadcastSource;
}

export type PreparedBulletinBroadcast =
  | { ok: true; subject: string; body: string }
  | { ok: false; error: string };

export async function prepareBulletinBroadcast({
  adminClient,
  source,
  allowBrokenLinks,
}: PrepareBulletinBroadcastInput): Promise<PreparedBulletinBroadcast> {
  // Empty own slug: the bulletin page is `/newsletters/<slug>`, not `/<slug>`,
  // so its slug is not a known single-segment page.
  const gate = await enforceContentLinks(
    adminClient,
    bulletinLinkCheckInput({
      body: source.body,
      pdfUrl: source.pdfUrl,
      archiveUrl: source.archiveUrl,
      allowBrokenLinks,
      write: 'send',
    })
  );
  if (!gate.ok) return { ok: false, error: gate.error };

  const { subject, body } = buildBulletinBroadcast(source);
  return { ok: true, subject, body };
}
