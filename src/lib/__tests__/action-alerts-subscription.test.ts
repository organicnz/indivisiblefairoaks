// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  type ActionAlertsConfirmationActivity,
  type ActionAlertsExistingContact,
  requestActionAlertsSubscription,
} from '@/lib/action-alerts-subscription';
import type { SendEmailResult } from '@/lib/email';
import type {
  NewsletterConfirmation,
  NewsletterConfirmationEmailInput,
} from '@/lib/newsletter-subscription';
import type { NewsletterContactInsert, NewsletterContactUpdate } from '@/types/crm';

const confirmation: NewsletterConfirmation = {
  token: '11111111-2222-4333-8444-555555555555',
  expiresAt: '2026-11-21T12:00:00.000Z',
  confirmationSentAt: '2026-11-19T12:00:00.000Z',
};
const fixedNow = '2026-11-19T11:59:00.000Z';

function existingContact(
  overrides: Partial<ActionAlertsExistingContact> = {}
): ActionAlertsExistingContact {
  return {
    id: 'contact-1',
    email: 'member@example.com',
    first_name: null,
    tags: ['town-hall-2025'],
    do_not_email: false,
    unsubscribed_at: null,
    newsletter_confirmed_at: null,
    newsletter_confirm_token: null,
    newsletter_confirm_expires_at: null,
    ...overrides,
  };
}

interface MakeDepsOptions {
  contact?: ActionAlertsExistingContact | null;
  lookupError?: unknown;
  updateError?: unknown;
  insertError?: unknown;
  inserted?: { id: string } | null;
  sendResult?: SendEmailResult;
  activityError?: unknown;
}

function makeDeps(options: MakeDepsOptions = {}) {
  const calls: string[] = [];
  const lookupError = options.lookupError === undefined ? null : options.lookupError;
  const updateError = options.updateError === undefined ? null : options.updateError;
  const insertError = options.insertError === undefined ? null : options.insertError;

  const findContactByEmail = vi.fn(
    async (
      _email: string
    ): Promise<{ contact: ActionAlertsExistingContact | null; error: unknown }> => {
      calls.push('lookup');
      return { contact: options.contact ?? null, error: lookupError };
    }
  );
  const updateContact = vi.fn(
    async (_contactId: string, _payload: NewsletterContactUpdate): Promise<{ error: unknown }> => {
      calls.push('update');
      return { error: updateError };
    }
  );
  const insertContact = vi.fn(
    async (
      _payload: NewsletterContactInsert
    ): Promise<{ inserted: { id: string } | null; error: unknown }> => {
      calls.push('insert');
      return {
        inserted: options.inserted === undefined ? { id: 'new-contact-id' } : options.inserted,
        error: insertError,
      };
    }
  );
  const recordConfirmationActivity = vi.fn(
    async (_activity: ActionAlertsConfirmationActivity): Promise<unknown> => {
      calls.push('activity');
      if (options.activityError) throw options.activityError;
      return { error: null };
    }
  );
  const createConfirmation = vi.fn((): NewsletterConfirmation => confirmation);
  const sendConfirmation = vi.fn(
    async (_input: NewsletterConfirmationEmailInput): Promise<SendEmailResult> => {
      calls.push('send');
      return options.sendResult ?? { ok: true, id: 'email-1' };
    }
  );
  const now = vi.fn(() => fixedNow);

  const deps = {
    store: {
      findContactByEmail,
      updateContact,
      insertContact,
      recordConfirmationActivity,
    },
    createConfirmation,
    sendConfirmation,
    now,
  };

  return {
    deps,
    store: deps.store,
    createConfirmation,
    sendConfirmation,
    now,
    calls,
  };
}

function expectedActivity(
  contactId: string,
  description: string
): ActionAlertsConfirmationActivity {
  return {
    contact_id: contactId,
    type: 'note',
    title: 'Newsletter confirmation sent',
    description,
    metadata: {
      channel: 'news_page_subscription',
      source: 'action_alerts',
      requested_at: fixedNow,
      expires_at: confirmation.expiresAt,
    },
  };
}

describe('requestActionAlertsSubscription', () => {
  it('returns already-subscribed without minting, writing, sending or recording activity', async () => {
    const { deps, store, createConfirmation, sendConfirmation, now, calls } = makeDeps({
      contact: existingContact({ newsletter_confirmed_at: '2026-11-01T00:00:00Z' }),
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'already-subscribed' });
    expect(store.findContactByEmail).toHaveBeenCalledWith('member@example.com');
    expect(now).toHaveBeenCalledTimes(1);
    expect(createConfirmation).not.toHaveBeenCalled();
    expect(store.updateContact).not.toHaveBeenCalled();
    expect(store.insertContact).not.toHaveBeenCalled();
    expect(sendConfirmation).not.toHaveBeenCalled();
    expect(store.recordConfirmationActivity).not.toHaveBeenCalled();
    expect(calls).toEqual(['lookup']);
  });

  it('treats an empty unsubscribed_at as no opt-out when the other confirmation conditions hold', async () => {
    const { deps, store, createConfirmation, sendConfirmation, calls } = makeDeps({
      contact: existingContact({
        unsubscribed_at: '',
        newsletter_confirmed_at: '2026-11-01T00:00:00Z',
      }),
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'already-subscribed' });
    expect(createConfirmation).not.toHaveBeenCalled();
    expect(store.updateContact).not.toHaveBeenCalled();
    expect(sendConfirmation).not.toHaveBeenCalled();
    expect(calls).toEqual(['lookup']);
  });

  const notAlreadyCases: Array<[string, Partial<ActionAlertsExistingContact>]> = [
    ['do_not_email is true', { do_not_email: true }],
    ['do_not_email is null', { do_not_email: null }],
    ['unsubscribed_at is set', { unsubscribed_at: '2026-09-01T00:00:00Z' }],
    ['newsletter_confirmed_at is null', { newsletter_confirmed_at: null }],
    ['newsletter_confirmed_at is empty', { newsletter_confirmed_at: '' }],
  ];

  it.each(notAlreadyCases)(
    'does not treat an existing contact as already subscribed when %s',
    async (_label, overrides) => {
      const { deps, store, createConfirmation, sendConfirmation, calls } = makeDeps({
        contact: existingContact({
          do_not_email: false,
          unsubscribed_at: null,
          newsletter_confirmed_at: '2026-11-01T00:00:00Z',
          ...overrides,
        }),
      });

      const outcome = await requestActionAlertsSubscription(
        { email: 'member@example.com', name: 'Morgan' },
        deps
      );

      expect(outcome).toEqual({ kind: 'pending' });
      expect(createConfirmation).toHaveBeenCalledTimes(1);
      expect(store.updateContact).toHaveBeenCalledTimes(1);
      expect(sendConfirmation).toHaveBeenCalledTimes(1);
      expect(store.recordConfirmationActivity).toHaveBeenCalledTimes(1);
      expect(calls).toEqual(['lookup', 'update', 'send', 'activity']);

      const updatePayload = store.updateContact.mock.calls[0][1];
      expect(updatePayload).not.toHaveProperty('do_not_email');
      expect(updatePayload).not.toHaveProperty('unsubscribed_at');
      expect(updatePayload).not.toHaveProperty('newsletter_confirmed_at');
    }
  );

  it('updates an existing unconfirmed contact with pending token, request tags and missing first name', async () => {
    const { deps, store, createConfirmation, sendConfirmation, now, calls } = makeDeps({
      contact: existingContact({ tags: ['newsletter-confirmed', 'town-hall-2025'] }),
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'pending' });
    expect(now).toHaveBeenCalledTimes(1);
    expect(createConfirmation).toHaveBeenCalledTimes(1);
    expect(store.updateContact).toHaveBeenCalledWith('contact-1', {
      tags: ['action-alerts', 'newsletter', 'town-hall-2025'],
      newsletter_confirm_token: confirmation.token,
      newsletter_confirm_expires_at: confirmation.expiresAt,
      newsletter_confirmation_sent_at: confirmation.confirmationSentAt,
      updated_at: fixedNow,
      first_name: 'Morgan',
    });
    expect(sendConfirmation).toHaveBeenCalledWith({
      email: 'member@example.com',
      firstName: 'Morgan',
      token: confirmation.token,
    });
    expect(store.recordConfirmationActivity).toHaveBeenCalledWith(
      expectedActivity('contact-1', 'Action Alerts confirmation email sent from the website.')
    );
    expect(calls).toEqual(['lookup', 'update', 'send', 'activity']);
  });

  it('preserves an existing first name and does not overwrite it with the submitted name', async () => {
    const { deps, store, sendConfirmation } = makeDeps({
      contact: existingContact({ first_name: 'Robin', tags: [] }),
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'pending' });
    const updatePayload = store.updateContact.mock.calls[0][1];
    expect(updatePayload).not.toHaveProperty('first_name');
    expect(sendConfirmation).toHaveBeenCalledWith({
      email: 'member@example.com',
      firstName: 'Robin',
      token: confirmation.token,
    });
  });

  const blankFirstNameCases: Array<[string, string | null]> = [
    ['null', null],
    ['empty', ''],
  ];

  it.each(blankFirstNameCases)(
    'sends a null first name when existing first_name is %s and the request has no name',
    async (_label, firstName) => {
      const { deps, store, sendConfirmation } = makeDeps({
        contact: existingContact({ first_name: firstName, tags: [] }),
      });

      const outcome = await requestActionAlertsSubscription(
        { email: 'member@example.com', name: '' },
        deps
      );

      expect(outcome).toEqual({ kind: 'pending' });
      const updatePayload = store.updateContact.mock.calls[0][1];
      expect(updatePayload).not.toHaveProperty('first_name');
      expect(sendConfirmation).toHaveBeenCalledWith({
        email: 'member@example.com',
        firstName: null,
        token: confirmation.token,
      });
    }
  );

  it('fills an empty existing first name with the submitted name', async () => {
    const { deps, store, sendConfirmation } = makeDeps({
      contact: existingContact({ first_name: '', tags: [] }),
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'pending' });
    expect(store.updateContact.mock.calls[0][1].first_name).toBe('Morgan');
    expect(sendConfirmation).toHaveBeenCalledWith({
      email: 'member@example.com',
      firstName: 'Morgan',
      token: confirmation.token,
    });
  });

  const tagCases: Array<[string, string[] | null]> = [
    ['null', null],
    ['empty', []],
  ];

  it.each(tagCases)('normalizes existing tags when tags is %s', async (_label, tags) => {
    const { deps, store } = makeDeps({ contact: existingContact({ tags }) });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'pending' });
    expect(store.updateContact.mock.calls[0][1].tags).toEqual(['action-alerts', 'newsletter']);
  });

  it('returns a lookup failure without minting, writing, sending or reading the clock', async () => {
    const lookupError = { message: 'lookup down' };
    const { deps, store, createConfirmation, sendConfirmation, now, calls } = makeDeps({
      lookupError,
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'failed', step: 'lookup', error: lookupError });
    expect(now).not.toHaveBeenCalled();
    expect(createConfirmation).not.toHaveBeenCalled();
    expect(store.updateContact).not.toHaveBeenCalled();
    expect(store.insertContact).not.toHaveBeenCalled();
    expect(sendConfirmation).not.toHaveBeenCalled();
    expect(store.recordConfirmationActivity).not.toHaveBeenCalled();
    expect(calls).toEqual(['lookup']);
  });

  it('returns an update failure without sending or recording activity', async () => {
    const updateError = { message: 'write failed' };
    const { deps, store, createConfirmation, sendConfirmation, calls } = makeDeps({
      contact: existingContact(),
      updateError,
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'failed', step: 'update', error: updateError });
    expect(createConfirmation).toHaveBeenCalledTimes(1);
    expect(sendConfirmation).not.toHaveBeenCalled();
    expect(store.recordConfirmationActivity).not.toHaveBeenCalled();
    expect(calls).toEqual(['lookup', 'update']);
  });

  it('returns a send failure for an existing contact without recording activity', async () => {
    const sendResult: SendEmailResult = { ok: false, error: 'provider down', status: 503 };
    const { deps, store, sendConfirmation, calls } = makeDeps({
      contact: existingContact(),
      sendResult,
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'failed', step: 'send', error: 'provider down' });
    expect(store.updateContact).toHaveBeenCalledTimes(1);
    expect(sendConfirmation).toHaveBeenCalledTimes(1);
    expect(store.recordConfirmationActivity).not.toHaveBeenCalled();
    expect(calls).toEqual(['lookup', 'update', 'send']);
  });

  it('inserts a new never-asked contact with pending token and request tags', async () => {
    const { deps, store, createConfirmation, sendConfirmation, now, calls } = makeDeps({
      contact: null,
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'new.activist@example.com', name: 'Taylor Reed' },
      deps
    );

    expect(outcome).toEqual({ kind: 'pending' });
    expect(now).toHaveBeenCalledTimes(1);
    expect(createConfirmation).toHaveBeenCalledTimes(1);
    expect(store.updateContact).not.toHaveBeenCalled();
    expect(store.insertContact).toHaveBeenCalledWith({
      email: 'new.activist@example.com',
      first_name: 'Taylor Reed',
      status: 'supporter',
      source: 'manual',
      tags: ['action-alerts', 'newsletter'],
      do_not_email: null,
      newsletter_confirm_token: confirmation.token,
      newsletter_confirm_expires_at: confirmation.expiresAt,
      newsletter_confirmation_sent_at: confirmation.confirmationSentAt,
      notes: 'Requested Action Alerts newsletter confirmation via website',
      created_at: fixedNow,
      updated_at: fixedNow,
    });
    expect(store.insertContact.mock.calls[0][0]).not.toHaveProperty('newsletter_confirmed_at');
    expect(sendConfirmation).toHaveBeenCalledWith({
      email: 'new.activist@example.com',
      firstName: 'Taylor Reed',
      token: confirmation.token,
    });
    expect(store.recordConfirmationActivity).toHaveBeenCalledWith(
      expectedActivity('new-contact-id', 'New contact requested Action Alerts from the website.')
    );
    expect(calls).toEqual(['lookup', 'insert', 'send', 'activity']);
  });

  it('stores a null first name for a new contact without a name', async () => {
    const { deps, store, sendConfirmation } = makeDeps({ contact: null });

    const outcome = await requestActionAlertsSubscription(
      { email: 'new.activist@example.com', name: '' },
      deps
    );

    expect(outcome).toEqual({ kind: 'pending' });
    expect(store.insertContact.mock.calls[0][0].first_name).toBeNull();
    expect(sendConfirmation).toHaveBeenCalledWith({
      email: 'new.activist@example.com',
      firstName: null,
      token: confirmation.token,
    });
  });

  it('returns an insert failure without sending or recording activity', async () => {
    const insertError = { message: 'db down' };
    const { deps, store, createConfirmation, sendConfirmation, calls } = makeDeps({
      contact: null,
      insertError,
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'new.activist@example.com', name: 'Taylor Reed' },
      deps
    );

    expect(outcome).toEqual({ kind: 'failed', step: 'insert', error: insertError });
    expect(createConfirmation).toHaveBeenCalledTimes(1);
    expect(sendConfirmation).not.toHaveBeenCalled();
    expect(store.recordConfirmationActivity).not.toHaveBeenCalled();
    expect(calls).toEqual(['lookup', 'insert']);
  });

  it('returns a send failure for a new contact without recording activity', async () => {
    const sendResult: SendEmailResult = { ok: false, error: 'provider down', status: 503 };
    const { deps, store, sendConfirmation, calls } = makeDeps({
      contact: null,
      sendResult,
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'new.activist@example.com', name: 'Taylor Reed' },
      deps
    );

    expect(outcome).toEqual({ kind: 'failed', step: 'send', error: 'provider down' });
    expect(store.insertContact).toHaveBeenCalledTimes(1);
    expect(sendConfirmation).toHaveBeenCalledTimes(1);
    expect(store.recordConfirmationActivity).not.toHaveBeenCalled();
    expect(calls).toEqual(['lookup', 'insert', 'send']);
  });

  it('skips the activity note when the insert returns no row', async () => {
    const { deps, store, sendConfirmation, calls } = makeDeps({
      contact: null,
      inserted: null,
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'new.activist@example.com', name: 'Taylor Reed' },
      deps
    );

    expect(outcome).toEqual({ kind: 'pending' });
    expect(sendConfirmation).toHaveBeenCalledTimes(1);
    expect(store.recordConfirmationActivity).not.toHaveBeenCalled();
    expect(calls).toEqual(['lookup', 'insert', 'send']);
  });

  it('ignores a resolved activity write error and still returns pending', async () => {
    const { deps, store } = makeDeps({ contact: existingContact() });
    store.recordConfirmationActivity.mockResolvedValueOnce({
      error: { message: 'ignored activity error' },
    });

    const outcome = await requestActionAlertsSubscription(
      { email: 'member@example.com', name: 'Morgan' },
      deps
    );

    expect(outcome).toEqual({ kind: 'pending' });
    expect(store.recordConfirmationActivity).toHaveBeenCalledTimes(1);
  });

  it('propagates a rejected activity write so the caller can handle it', async () => {
    const { deps, store, sendConfirmation } = makeDeps({ contact: existingContact() });
    store.recordConfirmationActivity.mockRejectedValueOnce(new Error('activity down'));

    await expect(
      requestActionAlertsSubscription({ email: 'member@example.com', name: 'Morgan' }, deps)
    ).rejects.toThrow('activity down');
    expect(sendConfirmation).toHaveBeenCalledTimes(1);
  });
});
