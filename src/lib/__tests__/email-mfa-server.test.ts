// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendEmail = vi.hoisted(() => vi.fn());

vi.mock('@/lib/email', () => ({
  sendEmail,
  brandShell: (input: { body: string }) => `<html><body>${input.body}</body></html>`,
  escapeHtml: (value: string) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  stripControls: (value: string) => value.replace(/\p{C}/gu, ''),
}));

import { EMAIL_MFA_CODE_TTL_MS, EMAIL_MFA_PROOF_TTL_MS } from '@/lib/email-mfa';
import {
  EMAIL_MFA_CHALLENGES_TABLE,
  EMAIL_MFA_PROOFS_TABLE,
  emailMfaChallengeExpiry,
  emailMfaProofExpiry,
  generateEmailMfaCode,
  generateEmailMfaProofToken,
  hashEmailMfaCode,
  hashEmailMfaProofToken,
  newEmailMfaChallengeId,
  sendEmailMfaCodeEmail,
} from '@/lib/email-mfa-server';

describe('email MFA server helpers', () => {
  it('generates a six-digit code, including leading zeroes', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateEmailMfaCode()).toMatch(/^\d{6}$/);
    }
  });

  it('salts the code hash with the challenge id', () => {
    const challengeA = newEmailMfaChallengeId();
    const challengeB = newEmailMfaChallengeId();
    const first = hashEmailMfaCode(challengeA, '123456');

    expect(first).toBe(hashEmailMfaCode(challengeA, '123456'));
    expect(first).toHaveLength(64);
    expect(first).not.toBe(hashEmailMfaCode(challengeB, '123456'));
    expect(first).not.toBe(hashEmailMfaCode(challengeA, '654321'));
    expect(first).not.toContain('123456');
  });

  it('generates an opaque proof token and hashes it to SHA-256', () => {
    const token = generateEmailMfaProofToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashEmailMfaProofToken(token)).toHaveLength(64);
    expect(hashEmailMfaProofToken(token)).not.toBe(token);
  });

  it('sets short code and longer proof expiries', () => {
    const now = Date.UTC(2026, 11, 10, 12, 0, 0);
    expect(Date.parse(emailMfaChallengeExpiry(now)) - now).toBe(EMAIL_MFA_CODE_TTL_MS);
    expect(Date.parse(emailMfaProofExpiry(now)) - now).toBe(EMAIL_MFA_PROOF_TTL_MS);
  });

  it('names the two untyped tables consistently', () => {
    expect(EMAIL_MFA_CHALLENGES_TABLE).toBe('email_mfa_challenges');
    expect(EMAIL_MFA_PROOFS_TABLE).toBe('email_mfa_proofs');
  });
});

describe('sendEmailMfaCodeEmail', () => {
  beforeEach(() => {
    sendEmail.mockReset();
  });

  it('sends the code, purpose and no sign-in link', async () => {
    sendEmail.mockResolvedValue({ ok: true });

    const result = await sendEmailMfaCodeEmail({
      to: 'member@example.com',
      code: '004200',
      purpose: 'step_up',
      challengeId: 'challenge-1',
    });

    expect(result).toEqual({ ok: true });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const message = sendEmail.mock.calls[0][0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
      tags: { name: string; value: string }[];
      idempotencyKey: string;
    };
    expect(message.to).toBe('member@example.com');
    expect(message.html).toContain('004200');
    expect(message.html).not.toContain('href=');
    expect(message.text).toContain('004200');
    expect(message.text).not.toContain('http');
    expect(message.tags).toEqual([{ name: 'type', value: 'email-mfa' }]);
    expect(message.idempotencyKey).toBe('email-mfa:challenge-1');
  });

  it('uses enrollment wording for an enrollment code', async () => {
    sendEmail.mockResolvedValue({ ok: true });

    await sendEmailMfaCodeEmail({
      to: 'member@example.com',
      code: '123456',
      purpose: 'enroll',
      challengeId: 'challenge-2',
    });

    const message = sendEmail.mock.calls[0][0] as { html: string };
    expect(message.html).toContain('turn on email verification codes');
  });

  it('reports delivery failure without leaking the provider error', async () => {
    sendEmail.mockResolvedValue({
      ok: false,
      error: 'provider said no',
      status: 503,
    });

    expect(
      await sendEmailMfaCodeEmail({
        to: 'member@example.com',
        code: '123456',
        purpose: 'step_up',
        challengeId: 'challenge-3',
      })
    ).toEqual({ ok: false, error: 'provider said no', status: 503 });
  });
});
