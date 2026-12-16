import type { SendEmailResult } from '@/lib/email';
import {
  type NewsletterConfirmation,
  type NewsletterConfirmationEmailInput,
  withNewsletterRequestTags,
} from '@/lib/newsletter-subscription';
import type { NewsletterContactInsert, NewsletterContactUpdate } from '@/types/crm';

/**
 * The shared Action Alerts double opt-in request workflow.
 *
 * Owns:
 * - The existing-vs-new contact branch after lookup, including the
 *   already-confirmed guard (`do_not_email === false`, no `unsubscribed_at`,
 *   non-empty `newsletter_confirmed_at`) and the decision to send no new mail.
 * - Building the pending update and new-contact insert payloads, including
 *   request tags from `withNewsletterRequestTags` and the fields each branch
 *   may change. It never clears `do_not_email`, `unsubscribed_at` or an
 *   existing `first_name`.
 * - The write order: persist the pending token, send the confirmation email
 *   through the injected port, then record the CRM activity note only after a
 *   successful send. The activity write result is not inspected (matching the
 *   prior action); a rejected promise propagates to the caller's catch. No
 *   retry, rollback or consent grant is invented here.
 * - The typed outcomes (`already-subscribed`, `pending`, or `failed` with the
 *   `lookup` / `update` / `insert` / `send` step) so the caller can map its
 *   existing copy and logging.
 *
 * Does not own:
 * - Request parsing, honeypot handling, email/name validation, rate limiting,
 *   E2E short-circuiting, admin-client creation, headers or authorization;
 *   those stay in `src/app/news/actions.ts`.
 * - Persistence implementation: Supabase table names, queries, selected
 *   columns, row casts and RLS/service-role policy stay in the store adapter in
 *   `src/app/news/actions.ts` and Supabase. `src/lib/newsletter-write.ts` owns
 *   bulletin writes, not this contact flow.
 * - Confirmation token minting/expiry and email content/transport, which stay
 *   with `createNewsletterConfirmation` and `sendNewsletterConfirmation` in
 *   `src/lib/newsletter-subscription.ts`; this module only calls injected
 *   ports. Consent confirmation and unsubscribe writes stay in the public
 *   token routes; this module never grants consent.
 * - Action response copy and `console.error` logging; the action maps outcomes
 *   to the existing strings. UI rendering/feedback (`ActionAlertsSubscription`),
 *   including its form labels, headings, fallback copy and feedback states,
 *   pages/routes/navigation, and CRM activity schema/RLS/audit policy are also
 *   outside this module.
 */

export interface ActionAlertsExistingContact {
  id: string;
  email: string;
  first_name: string | null;
  tags: string[] | null;
  do_not_email: boolean | null;
  unsubscribed_at: string | null;
  newsletter_confirmed_at: string | null;
  newsletter_confirm_token: string | null;
  newsletter_confirm_expires_at: string | null;
}

export type ActionAlertsConfirmationActivity = {
  contact_id: string;
  type: 'note';
  title: 'Newsletter confirmation sent';
  description: string;
  metadata: {
    channel: 'news_page_subscription';
    source: 'action_alerts';
    requested_at: string;
    expires_at: string;
  };
};

export interface ActionAlertsContactStore {
  findContactByEmail(email: string): Promise<{
    contact: ActionAlertsExistingContact | null;
    error: unknown;
  }>;
  updateContact(contactId: string, payload: NewsletterContactUpdate): Promise<{ error: unknown }>;
  insertContact(
    payload: NewsletterContactInsert
  ): Promise<{ inserted: { id: string } | null; error: unknown }>;
  recordConfirmationActivity(activity: ActionAlertsConfirmationActivity): Promise<unknown>;
}

export interface ActionAlertsSubscriptionDeps {
  store: ActionAlertsContactStore;
  createConfirmation: () => NewsletterConfirmation;
  sendConfirmation: (input: NewsletterConfirmationEmailInput) => Promise<SendEmailResult>;
  now: () => string;
}

export type ActionAlertsSubscriptionOutcome =
  | { kind: 'already-subscribed' }
  | { kind: 'pending' }
  | { kind: 'failed'; step: 'lookup' | 'update' | 'insert' | 'send'; error: unknown };

export interface ActionAlertsSubscriptionRequest {
  email: string;
  name: string;
}

function confirmationActivity(
  contactId: string,
  description: string,
  requestedAt: string,
  expiresAt: string
): ActionAlertsConfirmationActivity {
  return {
    contact_id: contactId,
    type: 'note',
    title: 'Newsletter confirmation sent',
    description,
    metadata: {
      channel: 'news_page_subscription',
      source: 'action_alerts',
      requested_at: requestedAt,
      expires_at: expiresAt,
    },
  };
}

function pendingTokenFields(confirmation: NewsletterConfirmation) {
  return {
    newsletter_confirm_token: confirmation.token,
    newsletter_confirm_expires_at: confirmation.expiresAt,
    newsletter_confirmation_sent_at: confirmation.confirmationSentAt,
  };
}

type ConfirmationSendFailure = { error: unknown } | null;

async function sendConfirmationOrFailure(
  deps: ActionAlertsSubscriptionDeps,
  email: string,
  firstName: string | null,
  token: string
): Promise<ConfirmationSendFailure> {
  const sent = await deps.sendConfirmation({ email, firstName, token });
  return sent.ok ? null : { error: sent.error };
}

export async function requestActionAlertsSubscription(
  { email, name }: ActionAlertsSubscriptionRequest,
  deps: ActionAlertsSubscriptionDeps
): Promise<ActionAlertsSubscriptionOutcome> {
  const lookup = await deps.store.findContactByEmail(email);
  if (lookup.error) {
    return { kind: 'failed', step: 'lookup', error: lookup.error };
  }

  const now = deps.now();
  const existing = lookup.contact;

  if (existing) {
    /*
     * A public form submission is intent, not proof that the owner of the
     * address typed it. The confirmation email is the proof. An existing
     * opt-out is therefore left exactly as it is until that link is followed;
     * this request can only create a pending token, never clear consent. A
     * contact who has already completed the gate is already subscribed and
     * does not need another message.
     */
    if (
      existing.do_not_email === false &&
      !existing.unsubscribed_at &&
      existing.newsletter_confirmed_at
    ) {
      return { kind: 'already-subscribed' };
    }

    const confirmation = deps.createConfirmation();
    const updatePayload: NewsletterContactUpdate = {
      tags: withNewsletterRequestTags(Array.isArray(existing.tags) ? existing.tags : []),
      ...pendingTokenFields(confirmation),
      updated_at: now,
    };

    if (!existing.first_name && name) {
      updatePayload.first_name = name;
    }

    const update = await deps.store.updateContact(existing.id, updatePayload);
    if (update.error) {
      return { kind: 'failed', step: 'update', error: update.error };
    }

    const sendFailure = await sendConfirmationOrFailure(
      deps,
      email,
      existing.first_name || name || null,
      confirmation.token
    );
    if (sendFailure) {
      return { kind: 'failed', step: 'send', error: sendFailure.error };
    }

    await deps.store.recordConfirmationActivity(
      confirmationActivity(
        existing.id,
        'Action Alerts confirmation email sent from the website.',
        now,
        confirmation.expiresAt
      )
    );

    return { kind: 'pending' };
  }

  // New contact. `do_not_email: null` is "never asked": the row is not in any
  // broadcast audience until the confirmation link is followed.
  const confirmation = deps.createConfirmation();
  const insertPayload: NewsletterContactInsert = {
    email,
    first_name: name || null,
    status: 'supporter',
    source: 'manual',
    tags: withNewsletterRequestTags([]),
    do_not_email: null,
    ...pendingTokenFields(confirmation),
    notes: 'Requested Action Alerts newsletter confirmation via website',
    created_at: now,
    updated_at: now,
  };

  const insert = await deps.store.insertContact(insertPayload);
  if (insert.error) {
    return { kind: 'failed', step: 'insert', error: insert.error };
  }

  const sendFailure = await sendConfirmationOrFailure(
    deps,
    email,
    name || null,
    confirmation.token
  );
  if (sendFailure) {
    return { kind: 'failed', step: 'send', error: sendFailure.error };
  }

  if (insert.inserted) {
    await deps.store.recordConfirmationActivity(
      confirmationActivity(
        insert.inserted.id,
        'New contact requested Action Alerts from the website.',
        now,
        confirmation.expiresAt
      )
    );
  }

  return { kind: 'pending' };
}
