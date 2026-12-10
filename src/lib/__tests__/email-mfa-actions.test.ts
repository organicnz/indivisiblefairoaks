// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createServerClient = vi.hoisted(() => vi.fn());
const createAdminClient = vi.hoisted(() => vi.fn());
const assertMfaVerified = vi.hoisted(() => vi.fn());
const cookieSet = vi.hoisted(() => vi.fn());
const sendEmail = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase-server', () => ({
  createServerClient,
  createAdminClient,
}));
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ ok: true, retryAfterSec: 0 }),
}));
vi.mock('@/lib/email', () => ({
  sendEmail,
  brandShell: (input: { body: string }) => `<html>${input.body}</html>`,
  escapeHtml: (value: string) => value,
  stripControls: (value: string) => value.replace(/\p{C}/gu, ''),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: vi.fn(),
    set: cookieSet,
    delete: vi.fn(),
  }),
}));
vi.mock('@/lib/mfa-guard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/mfa-guard')>();
  return { ...actual, assertMfaVerified };
});

import {
  disableEmailMfaAction,
  sendEmailMfaCodeAction,
  verifyEmailMfaCodeAction,
} from '@/lib/actions/email-mfa';
import { hashEmailMfaCode } from '@/lib/email-mfa-server';

type Metadata = Record<string, unknown>;

function serverClient(
  user: {
    id: string;
    email?: string;
    app_metadata?: Metadata;
  } | null
) {
  const profileSingle = vi.fn().mockResolvedValue({
    data: { is_admin: false },
    error: null,
  });
  const profileQuery = {
    select: vi.fn(() => ({
      or: vi.fn(() => ({ single: profileSingle })),
      eq: vi.fn(() => ({ single: profileSingle })),
    })),
  };
  const listFactors = vi.fn().mockResolvedValue({ data: { all: [] }, error: null });

  return {
    client: {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
        getClaims: vi.fn().mockResolvedValue({
          data: { claims: { session_id: 'session-1' } },
          error: null,
        }),
        mfa: { listFactors },
      },
      from: vi.fn(() => profileQuery),
    },
    profileSingle,
    listFactors,
  };
}

function adminClient(metadata: Metadata, updateUserById = vi.fn()) {
  const deleteEq = vi.fn().mockResolvedValue({ error: null });
  const updateIs = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn((table: string) => {
    if (table === 'email_mfa_proofs') {
      return { delete: vi.fn(() => ({ eq: deleteEq })) };
    }
    if (table === 'email_mfa_challenges') {
      return {
        update: vi.fn(() => ({
          eq: vi.fn(() => ({ is: updateIs })),
        })),
      };
    }
    throw new Error(`unexpected table: ${table}`);
  });

  updateUserById.mockResolvedValue({ error: null });
  return {
    client: {
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({
            data: { user: { id: 'user-1', app_metadata: metadata } },
            error: null,
          }),
          updateUserById,
        },
      },
      from,
    },
    deleteEq,
    updateIs,
    updateUserById,
  };
}

function verificationClient({
  challenge,
  currentUser,
  consumed = true,
}: {
  challenge: {
    id: string;
    purpose: 'enroll' | 'step_up';
    email: string;
    expires_at: string;
  } | null;
  currentUser: { id: string; email?: string; app_metadata?: Metadata };
  consumed?: boolean;
}) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: challenge, error: null });
  const limit = vi.fn(() => ({ maybeSingle }));
  const order = vi.fn(() => ({ limit }));
  const is = vi.fn(() => ({ order }));
  const eqEmail = vi.fn(() => ({ is }));
  const eqUser = vi.fn(() => ({ eq: eqEmail }));
  const select = vi.fn(() => ({ eq: eqUser }));

  const proofDeleteSession = vi.fn().mockResolvedValue({ error: null });
  const proofDeleteUser = vi.fn(() => ({ eq: proofDeleteSession }));
  const proofDelete = vi.fn(() => ({ eq: proofDeleteUser }));
  const proofInsert = vi.fn().mockResolvedValue({ error: null });

  const from = vi.fn((table: string) => {
    if (table === 'email_mfa_challenges') return { select };
    if (table === 'email_mfa_proofs') return { delete: proofDelete, insert: proofInsert };
    throw new Error(`unexpected table: ${table}`);
  });
  const rpc = vi.fn().mockResolvedValue({ data: [{ was_consumed: consumed }], error: null });
  const updateUserById = vi.fn().mockResolvedValue({ error: null });
  const getUserById = vi.fn().mockResolvedValue({
    data: { user: currentUser },
    error: null,
  });

  return {
    client: {
      from,
      rpc,
      auth: { admin: { getUserById, updateUserById } },
    },
    rpc,
    proofInsert,
    proofDelete,
    updateUserById,
  };
}

function sendAdmin() {
  const updateIs = vi.fn().mockResolvedValue({ error: null });
  const update = vi.fn(() => ({
    eq: vi.fn(() => ({ is: updateIs })),
  }));
  const insert = vi.fn().mockResolvedValue({ error: null });
  const deleteEq = vi.fn().mockResolvedValue({ error: null });
  const remove = vi.fn(() => ({ eq: deleteEq }));
  const from = vi.fn((table: string) => {
    if (table === 'email_mfa_challenges') return { update, insert, delete: remove };
    throw new Error(`unexpected table: ${table}`);
  });

  return { client: { from }, update, insert, deleteEq };
}

beforeEach(() => {
  vi.clearAllMocks();
  createAdminClient.mockReset();
  assertMfaVerified.mockReset();
  sendEmail.mockReset();
});

describe('sendEmailMfaCodeAction', () => {
  it('rejects a request that is not enrollment or step-up', async () => {
    expect(await sendEmailMfaCodeAction('bogus' as never)).toEqual({
      error: 'Invalid email verification request.',
    });
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it('rejects a signed-out caller', async () => {
    const { client } = serverClient(null);
    createServerClient.mockResolvedValue(client);

    expect(await sendEmailMfaCodeAction('step_up')).toEqual({
      error: 'Not signed in. Sign in again and retry.',
    });
  });

  it('refuses step-up when email codes are not enabled', async () => {
    const { client } = serverClient({
      id: 'user-1',
      email: 'member@example.com',
      app_metadata: {},
    });
    createServerClient.mockResolvedValue(client);

    expect(await sendEmailMfaCodeAction('step_up')).toEqual({
      error: 'Email verification is not enabled for this account.',
    });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('refuses enrollment beside an existing authenticator without a passing factor', async () => {
    const { client, listFactors } = serverClient({
      id: 'user-2',
      email: 'member@example.com',
      app_metadata: {},
    });
    listFactors.mockResolvedValue({
      data: { all: [{ id: 'factor-1', status: 'verified', factor_type: 'totp' }] },
      error: null,
    });
    assertMfaVerified.mockResolvedValue({
      ok: false,
      reason: 'step_up_required',
      error: 'MFA verification required. Please complete 2FA.',
    });
    createServerClient.mockResolvedValue(client);

    expect(await sendEmailMfaCodeAction('enroll')).toEqual({
      error: 'MFA verification required. Please complete 2FA.',
      reason: 'step_up_required',
    });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('stores a salted hash and sends the code', async () => {
    const { client } = serverClient({
      id: 'user-3',
      email: 'Member@Example.com',
      app_metadata: {},
    });
    createServerClient.mockResolvedValue(client);
    const admin = sendAdmin();
    createAdminClient.mockResolvedValue(admin.client);
    sendEmail.mockResolvedValue({ ok: true, id: 'mail-1' });

    expect(await sendEmailMfaCodeAction('enroll')).toEqual({
      sent: true,
      email: 'm****@example.com',
    });

    const challenge = admin.insert.mock.calls[0][0] as {
      user_id: string;
      purpose: string;
      email: string;
      code_hash: string;
      expires_at: string;
    };
    expect(challenge).toMatchObject({
      user_id: 'user-3',
      purpose: 'enroll',
      email: 'member@example.com',
    });
    expect(challenge.code_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(Date.parse(challenge.expires_at)).toBeGreaterThan(Date.now());
    expect(admin.update).toHaveBeenCalled();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const mail = sendEmail.mock.calls[0][0] as { html: string; text: string };
    expect(mail.html).not.toContain('href=');
    expect(mail.text).not.toContain('http');
  });

  it('deletes the stored challenge when delivery fails', async () => {
    const { client } = serverClient({
      id: 'user-4',
      email: 'member@example.com',
      app_metadata: {},
    });
    createServerClient.mockResolvedValue(client);
    const admin = sendAdmin();
    createAdminClient.mockResolvedValue(admin.client);
    sendEmail.mockResolvedValue({ ok: false, error: 'provider down', status: 503 });

    expect(await sendEmailMfaCodeAction('enroll')).toEqual({
      error: 'Could not send the code. Check your email address and try again.',
    });

    const challenge = admin.insert.mock.calls[0][0] as { id: string };
    expect(admin.deleteEq).toHaveBeenCalledWith('id', challenge.id);
  });
});

describe('verifyEmailMfaCodeAction', () => {
  it('rejects a malformed code before reading the session', async () => {
    expect(await verifyEmailMfaCodeAction('12ab')).toEqual({
      error: 'Enter the six-digit code from your email.',
    });
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it('rejects a signed-out caller', async () => {
    const { client } = serverClient(null);
    createServerClient.mockResolvedValue(client);

    expect(await verifyEmailMfaCodeAction('123456')).toEqual({
      error: 'Not signed in. Sign in again and retry.',
    });
  });

  it('verifies a step-up code and issues a session-bound proof', async () => {
    const challenge = {
      id: 'challenge-1',
      purpose: 'step_up' as const,
      email: 'member@example.com',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    };
    const currentUser = {
      id: 'user-1',
      email: 'member@example.com',
      app_metadata: {
        email_mfa_enabled: true,
        email_mfa_email: 'member@example.com',
      },
    };
    const server = serverClient(currentUser);
    createServerClient.mockResolvedValue(server.client);
    const admin = verificationClient({ challenge, currentUser });
    createAdminClient.mockResolvedValue(admin.client);

    expect(await verifyEmailMfaCodeAction('123456')).toEqual({ success: true });

    expect(admin.rpc).toHaveBeenCalledWith('consume_email_mfa_challenge', {
      p_id: 'challenge-1',
      p_code_hash: hashEmailMfaCode('challenge-1', '123456'),
    });
    const proof = admin.proofInsert.mock.calls[0][0] as {
      user_id: string;
      session_id: string;
      email: string;
      token_hash: string;
    };
    expect(proof).toMatchObject({
      user_id: 'user-1',
      session_id: 'session-1',
      email: 'member@example.com',
    });
    expect(proof.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(admin.updateUserById).not.toHaveBeenCalled();
    expect(cookieSet).toHaveBeenCalledWith(
      'email_mfa_proof',
      expect.any(String),
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' })
    );
  });

  it('writes the enabled metadata when an enrollment code is verified', async () => {
    const challenge = {
      id: 'challenge-2',
      purpose: 'enroll' as const,
      email: 'member@example.com',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    };
    const currentUser = {
      id: 'user-1',
      email: 'member@example.com',
      app_metadata: { existing: 'keep' },
    };
    const server = serverClient(currentUser);
    createServerClient.mockResolvedValue(server.client);
    const admin = verificationClient({ challenge, currentUser });
    createAdminClient.mockResolvedValue(admin.client);

    expect(await verifyEmailMfaCodeAction('123456')).toEqual({ success: true });

    expect(admin.updateUserById).toHaveBeenCalledWith('user-1', {
      app_metadata: expect.objectContaining({
        existing: 'keep',
        email_mfa_enabled: true,
        email_mfa_email: 'member@example.com',
      }),
    });
    expect(admin.proofInsert).toHaveBeenCalledTimes(1);
  });

  it('refuses a code the atomic consume rejects', async () => {
    const challenge = {
      id: 'challenge-3',
      purpose: 'step_up' as const,
      email: 'member@example.com',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    };
    const currentUser = {
      id: 'user-1',
      email: 'member@example.com',
      app_metadata: {
        email_mfa_enabled: true,
        email_mfa_email: 'member@example.com',
      },
    };
    const server = serverClient(currentUser);
    createServerClient.mockResolvedValue(server.client);
    const admin = verificationClient({ challenge, currentUser, consumed: false });
    createAdminClient.mockResolvedValue(admin.client);

    expect(await verifyEmailMfaCodeAction('123456')).toEqual({
      error: 'That code is not valid or has expired. Request a new one.',
    });
    expect(admin.proofInsert).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it('refuses an expired code before trying to consume it', async () => {
    const challenge = {
      id: 'challenge-4',
      purpose: 'step_up' as const,
      email: 'member@example.com',
      expires_at: new Date(Date.now() - 1_000).toISOString(),
    };
    const currentUser = {
      id: 'user-1',
      email: 'member@example.com',
      app_metadata: {
        email_mfa_enabled: true,
        email_mfa_email: 'member@example.com',
      },
    };
    const server = serverClient(currentUser);
    createServerClient.mockResolvedValue(server.client);
    const admin = verificationClient({ challenge, currentUser });
    createAdminClient.mockResolvedValue(admin.client);

    expect(await verifyEmailMfaCodeAction('123456')).toEqual({
      error: 'That code has expired. Request a new one.',
    });
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it('does not issue a proof when the session has no session id claim', async () => {
    const challenge = {
      id: 'challenge-5',
      purpose: 'step_up' as const,
      email: 'member@example.com',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    };
    const currentUser = {
      id: 'user-1',
      email: 'member@example.com',
      app_metadata: {
        email_mfa_enabled: true,
        email_mfa_email: 'member@example.com',
      },
    };
    const server = serverClient(currentUser);
    server.client.auth.getClaims.mockResolvedValue({ data: { claims: {} }, error: null });
    createServerClient.mockResolvedValue(server.client);
    const admin = verificationClient({ challenge, currentUser });
    createAdminClient.mockResolvedValue(admin.client);

    expect(await verifyEmailMfaCodeAction('123456')).toEqual({
      error: 'Could not tie the code to this browser session. Sign in again and retry.',
    });
    expect(admin.proofInsert).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

describe('disableEmailMfaAction', () => {
  it('rejects a signed-out caller', async () => {
    const { client } = serverClient(null);
    createServerClient.mockResolvedValue(client);

    expect(await disableEmailMfaAction()).toEqual({
      error: 'Not signed in. Sign in again and retry.',
    });
  });

  it('refuses to remove an administrator email-only factor', async () => {
    const { client, listFactors, profileSingle } = serverClient({
      id: 'user-1',
      email: 'admin@example.com',
      app_metadata: {
        email_mfa_enabled: true,
        email_mfa_email: 'admin@example.com',
      },
    });
    profileSingle.mockResolvedValue({ data: { is_admin: true }, error: null });
    listFactors.mockResolvedValue({ data: { all: [] }, error: null });
    assertMfaVerified.mockResolvedValue({ ok: true, method: 'email' });
    createServerClient.mockResolvedValue(client);

    const result = await disableEmailMfaAction();

    expect(result).toEqual({
      error:
        'Administrator accounts must keep at least one second factor. Add an authenticator app before turning off email codes.',
      reason: 'step_up_required',
    });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('removes the metadata and proof for an ordinary account', async () => {
    const { client } = serverClient({
      id: 'user-1',
      email: 'member@example.com',
      app_metadata: {
        email_mfa_enabled: true,
        email_mfa_email: 'member@example.com',
        email_mfa_enabled_at: '2026-12-10T00:00:00.000Z',
      },
    });
    assertMfaVerified.mockResolvedValue({ ok: true, method: 'email' });
    createServerClient.mockResolvedValue(client);
    const fakeAdmin = adminClient({
      email_mfa_enabled: true,
      email_mfa_email: 'member@example.com',
      email_mfa_enabled_at: '2026-12-10T00:00:00.000Z',
    });
    createAdminClient.mockResolvedValue(fakeAdmin.client);

    expect(await disableEmailMfaAction()).toEqual({ success: true });
    expect(fakeAdmin.updateUserById).toHaveBeenCalledWith('user-1', {
      app_metadata: {},
    });
    expect(fakeAdmin.deleteEq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(fakeAdmin.updateIs).toHaveBeenCalledWith('consumed_at', null);
  });
});
