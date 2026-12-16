'use server';

import { headers } from 'next/headers';
import {
  type ActionAlertsContactStore,
  type ActionAlertsExistingContact,
  requestActionAlertsSubscription,
} from '@/lib/action-alerts-subscription';
import { isE2EMode } from '@/lib/e2e-mode';
import {
  createNewsletterConfirmation,
  sendNewsletterConfirmation,
} from '@/lib/newsletter-subscription';
import { clientKey, rateLimit } from '@/lib/rate-limit';
import { createAdminClient } from '@/lib/supabase-server';
import type { CRMContactInsert, CRMContactUpdate } from '@/types/crm';

export type SubscribeResult =
  | { error: string }
  | {
      success: true;
      message: string;
      alreadySubscribed?: boolean;
      pendingConfirmation?: boolean;
    };

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;

const PENDING_MESSAGE = 'Check your inbox and click the confirmation link to finish subscribing.';
const ALREADY_MESSAGE = 'This address is already subscribed to Action Alerts.';
const LOOKUP_FAILED_MESSAGE =
  'Unable to process your subscription right now. Please try again or email us directly.';
const SAVE_FAILED_MESSAGE = 'Failed to save the subscription request. Please email us directly.';
const SEND_FAILED_MESSAGE =
  'We could not send the confirmation email right now. Please try again, or email contact@indivisiblefairoaks.org.';
const UNEXPECTED_MESSAGE =
  'An unexpected error occurred. Please try again later or use the email link.';

function pendingResult(): SubscribeResult {
  return {
    success: true,
    message: PENDING_MESSAGE,
    pendingConfirmation: true,
  };
}

/**
 * Supabase adapter for the shared Action Alerts request workflow. The workflow
 * owns the branch, payload and ordering rules; this adapter owns the table
 * names, selected columns, row casts and service-role client calls.
 */
function createActionAlertsStore(
  adminClient: Awaited<ReturnType<typeof createAdminClient>>
): ActionAlertsContactStore {
  return {
    async findContactByEmail(email) {
      const { data, error } = await adminClient
        .from('crm_contacts')
        .select(
          'id, email, first_name, tags, do_not_email, unsubscribed_at, newsletter_confirmed_at, newsletter_confirm_token, newsletter_confirm_expires_at'
        )
        .eq('email', email)
        .maybeSingle();

      // The generated row type does not know the unapplied migration's columns;
      // the selected subset is exactly `ActionAlertsExistingContact`.
      return {
        contact: data as unknown as ActionAlertsExistingContact | null,
        error,
      };
    },

    async updateContact(contactId, payload) {
      const { error } = await adminClient
        .from('crm_contacts')
        // The generated write type rejects the migration-only columns; the
        // payload is the same object at runtime.
        .update(payload as unknown as CRMContactUpdate)
        .eq('id', contactId);
      return { error };
    },

    async insertContact(payload) {
      const { data, error } = await adminClient
        .from('crm_contacts')
        .insert(payload as unknown as CRMContactInsert)
        .select('id')
        .single();
      return {
        inserted: data ? (data as unknown as { id: string }) : null,
        error,
      };
    },

    async recordConfirmationActivity(activity) {
      await adminClient.from('crm_activities').insert(activity);
    },
  };
}

export async function subscribeActionAlerts(formData: FormData): Promise<SubscribeResult> {
  // 1. Anti-bot honeypot check
  const honeypot = formData.get('website');
  if (honeypot && String(honeypot).trim().length > 0) {
    console.warn('[subscribeActionAlerts] honeypot triggered by bot');
    return pendingResult();
  }

  // 2. Extract and sanitize inputs
  const rawEmail = String(formData.get('email') ?? '')
    .trim()
    .toLowerCase();
  const rawName = String(formData.get('name') ?? '').trim();

  if (!rawEmail) {
    return { error: 'Please enter your email address.' };
  }

  if (CONTROL_CHARS.test(rawEmail) || rawEmail.length > 254 || !EMAIL_REGEX.test(rawEmail)) {
    return { error: 'Please enter a valid email address.' };
  }

  if (rawName && (CONTROL_CHARS.test(rawName) || rawName.length > 100)) {
    return { error: 'Please enter a valid name (under 100 characters).' };
  }

  // 3. Rate limiting (5 requests per 10 minutes per IP)
  const gate = rateLimit(clientKey(await headers(), 'subscribe-action-alerts'), 5, 10 * 60_000);
  if (!gate.ok) {
    return {
      error: `Too many subscription attempts. Please try again in ${gate.retryAfterSec}s.`,
    };
  }

  // 4. In E2E test mode, short-circuit gracefully
  if (isE2EMode()) {
    return pendingResult();
  }

  try {
    const adminClient = await createAdminClient();
    const outcome = await requestActionAlertsSubscription(
      { email: rawEmail, name: rawName },
      {
        store: createActionAlertsStore(adminClient),
        createConfirmation: createNewsletterConfirmation,
        sendConfirmation: sendNewsletterConfirmation,
        now: () => new Date().toISOString(),
      }
    );

    if (outcome.kind === 'already-subscribed') {
      return {
        success: true,
        message: ALREADY_MESSAGE,
        alreadySubscribed: true,
      };
    }

    if (outcome.kind === 'pending') {
      return pendingResult();
    }

    if (outcome.step === 'lookup') {
      console.error('[subscribeActionAlerts] lookup failed:', outcome.error);
      return { error: LOOKUP_FAILED_MESSAGE };
    }

    if (outcome.step === 'update') {
      console.error('[subscribeActionAlerts] update failed:', outcome.error);
      return { error: SAVE_FAILED_MESSAGE };
    }

    if (outcome.step === 'insert') {
      console.error('[subscribeActionAlerts] insertion failed:', outcome.error);
      return { error: SAVE_FAILED_MESSAGE };
    }

    console.error('[subscribeActionAlerts] confirmation email failed:', outcome.error);
    return { error: SEND_FAILED_MESSAGE };
  } catch (err) {
    console.error('[subscribeActionAlerts] unexpected error:', err);
    return { error: UNEXPECTED_MESSAGE };
  }
}
