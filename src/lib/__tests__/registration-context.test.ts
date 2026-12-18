// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildRegistrationContextRow,
  isRegistrationEmail,
  normalizeRegistrationEmail,
  parseUserAgent,
  registrationClientHintsFromHeaders,
  registrationClientIp,
  registrationGeoFromHeaders,
} from '@/lib/registration-context';
import { describeRegistration } from '../../../supabase/functions/_shared/registration-detail';

describe('registration context helpers', () => {
  it('normalises and validates email addresses', () => {
    expect(normalizeRegistrationEmail('  Person@Example.org ')).toBe('person@example.org');
    expect(isRegistrationEmail('person@example.org')).toBe(true);
    expect(isRegistrationEmail('not-an-email')).toBe(false);
  });

  it('recognises common devices, browsers and operating systems', () => {
    expect(
      parseUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1'
      )
    ).toMatchObject({ browser: 'Safari', os: 'iOS 18.2', deviceType: 'mobile' });

    expect(
      parseUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
      )
    ).toMatchObject({ browser: 'Edge', os: 'Windows 10.0', deviceType: 'desktop' });

    expect(parseUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toMatchObject({
      deviceType: 'tablet',
    });
    expect(parseUserAgent('Googlebot/2.1 (+http://www.google.com/bot.html)')).toMatchObject({
      deviceType: 'bot',
    });
    expect(parseUserAgent('')).toMatchObject({ deviceType: 'unknown' });
  });

  it('turns Cloudflare headers into a geo record', () => {
    const headers = new Headers({
      'cf-ipcountry': 'US',
      'cf-ipcity': 'Fair Oaks',
      'cf-region': 'California',
      'cf-region-code': 'CA',
      'cf-postal-code': '95628',
      'cf-iplatitude': '38.6423',
      'cf-iplongitude': '-121.2492',
      'cf-timezone': 'America/Los_Angeles',
    });
    expect(registrationGeoFromHeaders(headers)).toEqual({
      source: 'cloudflare-ip',
      country: 'US',
      city: 'Fair Oaks',
      region: 'California',
      regionCode: 'CA',
      postalCode: '95628',
      latitude: 38.6423,
      longitude: -121.2492,
      timezone: 'America/Los_Angeles',
    });
  });

  it('reports no geo source when no headers are present and bounds bad coordinates', () => {
    expect(registrationGeoFromHeaders(new Headers())).toEqual({ source: 'none' });
    const bad = new Headers({ 'cf-iplatitude': '999', 'cf-iplongitude': 'abc' });
    expect(registrationGeoFromHeaders(bad)).toEqual({ source: 'none' });
  });

  it('prefers Cloudflare client IP and falls back through proxy headers', () => {
    expect(
      registrationClientIp(
        new Headers({ 'cf-connecting-ip': '203.0.113.9', 'x-real-ip': '10.0.0.1' })
      )
    ).toBe('203.0.113.9');
    expect(registrationClientIp(new Headers({ 'x-real-ip': '198.51.100.4' }))).toBe('198.51.100.4');
    expect(
      registrationClientIp(new Headers({ 'x-forwarded-for': '203.0.113.1, 198.51.100.7' }))
    ).toBe('198.51.100.7');
    expect(registrationClientIp(new Headers())).toBeNull();
  });

  it('parses client hints into compact fields', () => {
    const hints = registrationClientHintsFromHeaders(
      new Headers({
        'sec-ch-ua': '"Chromium";v="131", "Google Chrome";v="131"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"macOS"',
      })
    );
    expect(hints).toEqual({
      uaBrands: ['Chromium', 'Google Chrome'],
      uaMobile: false,
      uaPlatform: 'macOS',
    });
  });

  it('builds the row the route stores', () => {
    const headers = new Headers({
      'user-agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36',
      'accept-language': 'en-US,en;q=0.9',
      'cf-ipcity': 'Carmichael',
      'cf-region-code': 'CA',
      'cf-ipcountry': 'US',
    });
    const row = buildRegistrationContextRow({
      email: ' User@Example.org ',
      headers,
      client: { timezone: 'America/Los_Angeles' },
      location: { latitude: 38.6171, longitude: -121.3283, accuracy: 25 },
    });
    expect(row.email).toBe('user@example.org');
    expect(row.user_agent).toContain('Chrome/131');
    expect(row.accept_language).toBe('en-US,en;q=0.9');
    expect(row.geo).toMatchObject({ source: 'cloudflare-ip', city: 'Carmichael' });
    expect(row.browser_location).toEqual({ latitude: 38.6171, longitude: -121.3283, accuracy: 25 });
  });
});

describe('registration notification summary', () => {
  it('includes device, precise and approximate location when captured', () => {
    const lines = describeRegistration({
      email: 'person@example.org',
      userId: 'user-1',
      createdAt: '2026-12-18T00:00:00Z',
      context: {
        user_agent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1',
        accept_language: 'en-US,en;q=0.9',
        ip: '203.0.113.9',
        geo: {
          city: 'Fair Oaks',
          regionCode: 'CA',
          country: 'US',
          latitude: 38.6423,
          longitude: -121.2492,
          timezone: 'America/Los_Angeles',
        },
        client: {
          timezone: 'America/Los_Angeles',
          language: 'en-US',
          screen: '390x844',
          uaBrands: ['Safari 18'],
          uaMobile: true,
          uaPlatform: 'iOS',
        },
        browser_location: { latitude: 38.6171, longitude: -121.3283, accuracy: 30 },
      },
    });

    expect(lines.device.join('\n')).toContain('Phone — Safari on iOS 18.2');
    expect(lines.device.join('\n')).toContain('Client hints: Safari 18');
    expect(lines.location.join('\n')).toContain(
      'Browser location (precise): 38.61710, -121.32830 ±30 m'
    );
    expect(lines.location.join('\n')).toContain('Approximate location (IP): Fair Oaks, CA, US');
    expect(lines.location.join('\n')).toContain('IP address: 203.0.113.9');
    expect(lines.location.join('\n')).toContain('openstreetmap.org');
    expect(lines.client.join('\n')).toContain('Screen: 390x844');
  });

  it('states plainly when context was not captured instead of guessing', () => {
    const lines = describeRegistration({
      email: 'person@example.org',
      userId: 'user-1',
      createdAt: '2026-12-18T00:00:00Z',
      context: null,
    });
    expect(lines.device.join('\n')).toContain('Not captured (no user agent)');
    expect(lines.location.join('\n')).toContain('not shared (permission not granted)');
    expect(lines.location.join('\n')).toContain('not available in request headers');
    expect(lines.client.join('\n')).toContain('not captured');
  });
});
