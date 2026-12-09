// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { knownAuthHosts } from '../auth-redirect-hosts.mjs';

describe('knownAuthHosts', () => {
  it('derives the project hosts from the configured staging origin', () => {
    expect([...knownAuthHosts('https://test.indivisiblefairoaks.org')]).toEqual([
      'localhost',
      'test.indivisiblefairoaks.org',
      'indivisiblefairoaks.org',
      'www.indivisiblefairoaks.org',
    ]);
  });

  it('derives the same hosts from the apex origin', () => {
    expect([...knownAuthHosts('https://indivisiblefairoaks.org')]).toEqual([
      'localhost',
      'indivisiblefairoaks.org',
      'www.indivisiblefairoaks.org',
      'test.indivisiblefairoaks.org',
    ]);
  });

  it('accepts extra hosts only from the variable', () => {
    const hosts = knownAuthHosts('https://staging.example.org', 'rollback.example.net, preview.example.org');
    expect(hosts.has('rollback.example.net')).toBe(true);
    expect(hosts.has('preview.example.org')).toBe(true);
  });

  it('falls back to localhost for an unreadable origin', () => {
    expect([...knownAuthHosts('not a url', '')]).toEqual(['localhost']);
  });
});
