/**
 * Registration context capture.
 *
 * When someone creates an account we want the admin notification to say what
 * kind of device signed up and roughly where from. The browser supplies what
 * only it knows (timezone, locale, screen, optional high-accuracy location);
 * the server route adds what only the edge sees (Cloudflare IP geolocation
 * headers, client hints, user agent). Both sides share the pure helpers here.
 *
 * Everything is best effort: a failed capture never blocks a sign-up.
 */

export type RegistrationBrowserLocation = {
  latitude: number;
  longitude: number;
  accuracy: number;
};

export type RegistrationClientInfo = {
  timezone?: string;
  language?: string;
  languages?: string[];
  platform?: string;
  screen?: string;
  viewport?: string;
  devicePixelRatio?: number;
  touchPoints?: number;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  colorScheme?: string;
  uaBrands?: string[];
  uaMobile?: boolean;
  uaPlatform?: string;
  uaModel?: string;
};

export type RegistrationGeo = {
  source: 'cloudflare-ip' | 'none';
  ip?: string;
  country?: string;
  region?: string;
  regionCode?: string;
  city?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
};

export type ParsedUserAgent = {
  browser: string;
  browserVersion: string;
  os: string;
  deviceType: 'mobile' | 'tablet' | 'desktop' | 'bot' | 'unknown';
  deviceLabel: string;
};

export type RegistrationContextRow = {
  email: string;
  user_agent: string | null;
  accept_language: string | null;
  client: RegistrationClientInfo;
  ip: string | null;
  geo: RegistrationGeo;
  browser_location: RegistrationBrowserLocation | null;
};

export function normalizeRegistrationEmail(value: string): string {
  return value.trim().toLowerCase().slice(0, 320);
}

export function isRegistrationEmail(value: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizeRegistrationEmail(value));
}

/** Parse a user-agent string into a short, human-readable device description. */
export function parseUserAgent(input: string): ParsedUserAgent {
  const ua = (input ?? '').slice(0, 512);
  const empty: ParsedUserAgent = {
    browser: 'Unknown browser',
    browserVersion: '',
    os: 'Unknown OS',
    deviceType: 'unknown',
    deviceLabel: 'Unknown device',
  };
  if (!ua.trim()) return empty;

  if (/bot|crawler|spider|slurp|bingpreview|facebookexternalhit/i.test(ua)) {
    return {
      browser: 'Bot or crawler',
      browserVersion: '',
      os: 'Unknown OS',
      deviceType: 'bot',
      deviceLabel: 'Bot or crawler',
    };
  }

  let browser = 'Unknown browser';
  let browserVersion = '';
  const browserPatterns: [RegExp, string][] = [
    [/Edg(?:e|A|iOS)?\/([\d.]+)/, 'Edge'],
    [/OPR\/([\d.]+)/, 'Opera'],
    [/Firefox\/([\d.]+)/, 'Firefox'],
    [/CriOS\/([\d.]+)/, 'Chrome iOS'],
    [/Chrome\/([\d.]+)/, 'Chrome'],
    [/Version\/([\d.]+).*Safari\//, 'Safari'],
  ];
  for (const [pattern, name] of browserPatterns) {
    const match = ua.match(pattern);
    if (match) {
      browser = name;
      browserVersion = match[1] ?? '';
      break;
    }
  }

  let os = 'Unknown OS';
  const osPatterns: [RegExp, string][] = [
    [/iPhone OS ([\d_]+)/, 'iOS'],
    [/iPad;.*OS ([\d_]+)/, 'iPadOS'],
    [/Android ([\d.]+)/, 'Android'],
    [/Windows NT ([\d.]+)/, 'Windows'],
    [/Mac OS X ([\d_]+)/, 'macOS'],
    [/CrOS \w+ ([\d.]+)/, 'ChromeOS'],
    [/Linux/, 'Linux'],
  ];
  for (const [pattern, name] of osPatterns) {
    const match = ua.match(pattern);
    if (match) {
      os = match[1] ? `${name} ${match[1].replaceAll('_', '.')}` : name;
      break;
    }
  }

  const isTablet = /iPad/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const isMobile = /Mobi|iPhone|iPod|Windows Phone/i.test(ua);
  const deviceType = isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop';
  const deviceLabel =
    deviceType === 'tablet' ? 'Tablet' : deviceType === 'mobile' ? 'Phone' : 'Desktop computer';

  return {
    browser,
    browserVersion,
    os,
    deviceType,
    deviceLabel: `${deviceLabel} — ${browser} on ${os}`,
  };
}

function cleanHeader(value: string | null): string {
  if (!value) return '';
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // Keep the raw value when it is not percent-encoded.
  }
  return decoded.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 160);
}

function parseCoordinate(raw: string | null, bound: number): number | undefined {
  if (!raw) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || Math.abs(value) > bound) return undefined;
  return Number(value.toFixed(4));
}

export function registrationGeoFromHeaders(headers: Headers): RegistrationGeo {
  const country = cleanHeader(headers.get('cf-ipcountry')).toUpperCase() || undefined;
  const city = cleanHeader(headers.get('cf-ipcity')) || undefined;
  const region = cleanHeader(headers.get('cf-region')) || undefined;
  const regionCode = cleanHeader(headers.get('cf-region-code')).toUpperCase() || undefined;
  const postalCode = cleanHeader(headers.get('cf-postal-code')) || undefined;
  const timezone = cleanHeader(headers.get('cf-timezone')) || undefined;
  const latitude = parseCoordinate(headers.get('cf-iplatitude'), 90);
  const longitude = parseCoordinate(headers.get('cf-iplongitude'), 180);

  const hasAnything = Boolean(
    country ||
      city ||
      region ||
      regionCode ||
      postalCode ||
      timezone ||
      latitude !== undefined ||
      longitude !== undefined
  );
  return {
    source: hasAnything ? 'cloudflare-ip' : 'none',
    ...(country ? { country } : {}),
    ...(city ? { city } : {}),
    ...(region ? { region } : {}),
    ...(regionCode ? { regionCode } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(timezone ? { timezone } : {}),
    ...(latitude !== undefined ? { latitude } : {}),
    ...(longitude !== undefined ? { longitude } : {}),
  };
}

/** Best-effort client IP: Cloudflare's header first, then the proxy chain. */
export function registrationClientIp(headers: Headers): string | null {
  const cf = cleanHeader(headers.get('cf-connecting-ip'));
  if (cf) return cf;
  const real = cleanHeader(headers.get('x-real-ip'));
  if (real) return real;
  const forwarded = headers.get('x-forwarded-for');
  const last = forwarded
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .pop();
  return last ? last.slice(0, 80) : null;
}

export function buildRegistrationContextRow(input: {
  email: string;
  headers: Headers;
  client: RegistrationClientInfo;
  location: RegistrationBrowserLocation | null;
}): RegistrationContextRow {
  const email = normalizeRegistrationEmail(input.email);
  const userAgent = cleanHeader(input.headers.get('user-agent')) || null;
  const acceptLanguage = cleanHeader(input.headers.get('accept-language')) || null;
  return {
    email,
    user_agent: userAgent,
    accept_language: acceptLanguage,
    client: input.client,
    ip: registrationClientIp(input.headers),
    geo: registrationGeoFromHeaders(input.headers),
    browser_location: input.location,
  };
}

/** Headers the server route turns into client-hint fields. */
export function registrationClientHintsFromHeaders(headers: Headers): {
  uaBrands?: string[];
  uaMobile?: boolean;
  uaPlatform?: string;
} {
  const brandsRaw = cleanHeader(headers.get('sec-ch-ua'));
  const mobileRaw = cleanHeader(headers.get('sec-ch-ua-mobile'));
  const platformRaw = cleanHeader(headers.get('sec-ch-ua-platform')).replace(/^"|"$/g, '');
  const uaBrands = brandsRaw
    ? brandsRaw
        .split(',')
        .map((part) => part.split(';')[0].trim().replace(/^"|"$/g, '').trim())
        .filter(Boolean)
        .slice(0, 8)
    : undefined;
  return {
    ...(uaBrands && uaBrands.length > 0 ? { uaBrands } : {}),
    ...(mobileRaw ? { uaMobile: mobileRaw === '?1' } : {}),
    ...(platformRaw ? { uaPlatform: platformRaw.slice(0, 80) } : {}),
  };
}

function safeTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

type UaDataNavigator = Navigator & {
  userAgentData?: {
    brands?: { brand: string; version?: string }[];
    mobile?: boolean;
    platform?: string;
  };
  deviceMemory?: number;
};

/**
 * Ask the browser for a precise location only when the visitor already granted
 * permission. It never prompts: an unexpected permission dialog during sign-up
 * is a hostile experience. When the permission is not granted we still have the
 * Cloudflare IP location.
 */
export async function collectBrowserLocationIfGranted(): Promise<RegistrationBrowserLocation | null> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return null;
  try {
    const permissions = (
      navigator as Navigator & {
        permissions?: { query(descriptor: { name: string }): Promise<{ state: string }> };
      }
    ).permissions;
    if (!permissions) return null;
    const status = await permissions.query({ name: 'geolocation' });
    if (status.state !== 'granted') return null;

    return await new Promise<RegistrationBrowserLocation | null>((resolve) => {
      let settled = false;
      const finish = (value: RegistrationBrowserLocation | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), 1200);
      navigator.geolocation.getCurrentPosition(
        (position) =>
          finish({
            latitude: Number(position.coords.latitude.toFixed(6)),
            longitude: Number(position.coords.longitude.toFixed(6)),
            accuracy: Math.max(0, Math.round(position.coords.accuracy)),
          }),
        () => finish(null),
        { enableHighAccuracy: false, timeout: 1000, maximumAge: 300_000 }
      );
    });
  } catch {
    return null;
  }
}

function collectClientInfo(): RegistrationClientInfo {
  const nav = navigator as UaDataNavigator;
  const uaData = nav.userAgentData;
  return {
    timezone: safeTimezone(),
    language: typeof nav.language === 'string' ? nav.language.slice(0, 40) : undefined,
    languages: Array.isArray(nav.languages) ? [...nav.languages].slice(0, 5) : undefined,
    platform: typeof nav.platform === 'string' ? nav.platform.slice(0, 80) : undefined,
    screen:
      typeof window !== 'undefined' && window.screen
        ? `${window.screen.width}x${window.screen.height}`
        : undefined,
    viewport:
      typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : undefined,
    devicePixelRatio:
      typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
        ? Number(window.devicePixelRatio.toFixed(2))
        : undefined,
    touchPoints: Number.isFinite(nav.maxTouchPoints) ? nav.maxTouchPoints : undefined,
    hardwareConcurrency:
      typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    colorScheme:
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : undefined,
    uaBrands: uaData?.brands
      ?.map((b) => `${b.brand}${b.version ? ` ${b.version}` : ''}`)
      .slice(0, 8),
    uaMobile: typeof uaData?.mobile === 'boolean' ? uaData.mobile : undefined,
    uaPlatform: uaData?.platform ? uaData.platform.slice(0, 80) : undefined,
  };
}

/**
 * Send device + location context to the server before the auth request. Bounded
 * and failure-tolerant: the sign-up proceeds even when capture fails.
 */
export async function captureRegistrationContext(email: string): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  const normalized = normalizeRegistrationEmail(email);
  if (!isRegistrationEmail(normalized)) return;

  let location: RegistrationBrowserLocation | null = null;
  try {
    location = await collectBrowserLocationIfGranted();
  } catch {
    location = null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    await fetch('/api/auth/registration-context', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: normalized, client: collectClientInfo(), location }),
      keepalive: true,
      signal: controller.signal,
    });
  } catch {
    // Best effort — the notification still sends with whatever the server saw.
  } finally {
    clearTimeout(timer);
  }
}
