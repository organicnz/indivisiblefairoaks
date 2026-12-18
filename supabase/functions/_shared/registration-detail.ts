// ---------------------------------------------------------------------------
// Registration notification detail formatter.
//
// Pure helpers shared by `notify-registration` and its unit tests: turn the
// captured browser context, Cloudflare IP geography and server request hints
// into short, honest lines for the administrator email. A missing field is
// reported as "not captured" rather than guessed.
// ---------------------------------------------------------------------------

export interface RegistrationBrowserLocation {
  latitude: number
  longitude: number
  accuracy?: number
}

export interface RegistrationContext {
  email?: string | null
  user_agent?: string | null
  accept_language?: string | null
  ip?: string | null
  geo?: Record<string, unknown> | null
  client?: Record<string, unknown> | null
  browser_location?: RegistrationBrowserLocation | null
  created_at?: string | null
}

export interface ParsedUserAgent {
  browser: string
  browserVersion: string
  os: string
  deviceType: 'mobile' | 'tablet' | 'desktop' | 'bot' | 'unknown'
  deviceLabel: string
}

export function parseUserAgent(input: string): ParsedUserAgent {
  const ua = (input ?? '').slice(0, 512)
  if (!ua.trim()) {
    return {
      browser: 'Unknown browser',
      browserVersion: '',
      os: 'Unknown OS',
      deviceType: 'unknown',
      deviceLabel: 'Unknown device',
    }
  }
  if (/bot|crawler|spider|slurp|bingpreview|facebookexternalhit/i.test(ua)) {
    return {
      browser: 'Bot or crawler',
      browserVersion: '',
      os: 'Unknown OS',
      deviceType: 'bot',
      deviceLabel: 'Bot or crawler',
    }
  }

  let browser = 'Unknown browser'
  let browserVersion = ''
  const browserPatterns: [RegExp, string][] = [
    [/Edg(?:e|A|iOS)?\/([\d.]+)/, 'Edge'],
    [/OPR\/([\d.]+)/, 'Opera'],
    [/Firefox\/([\d.]+)/, 'Firefox'],
    [/CriOS\/([\d.]+)/, 'Chrome iOS'],
    [/Chrome\/([\d.]+)/, 'Chrome'],
    [/Version\/([\d.]+).*Safari\//, 'Safari'],
  ]
  for (const [pattern, name] of browserPatterns) {
    const match = ua.match(pattern)
    if (match) {
      browser = name
      browserVersion = match[1] ?? ''
      break
    }
  }

  let os = 'Unknown OS'
  const osPatterns: [RegExp, string][] = [
    [/iPhone OS ([\d_]+)/, 'iOS'],
    [/iPad;.*OS ([\d_]+)/, 'iPadOS'],
    [/Android ([\d.]+)/, 'Android'],
    [/Windows NT ([\d.]+)/, 'Windows'],
    [/Mac OS X ([\d_]+)/, 'macOS'],
    [/CrOS \w+ ([\d.]+)/, 'ChromeOS'],
    [/Linux/, 'Linux'],
  ]
  for (const [pattern, name] of osPatterns) {
    const match = ua.match(pattern)
    if (match) {
      os = match[1] ? `${name} ${match[1].replaceAll('_', '.')}` : name
      break
    }
  }

  const isTablet = /iPad/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))
  const isMobile = /Mobi|iPhone|iPod|Windows Phone/i.test(ua)
  const deviceType = isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop'
  const deviceLabel =
    deviceType === 'tablet' ? 'Tablet' : deviceType === 'mobile' ? 'Phone' : 'Desktop computer'
  return {
    browser,
    browserVersion,
    os,
    deviceType,
    deviceLabel: `${deviceLabel} — ${browser} on ${os}`,
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function numeric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function coordinate(value: unknown, bound: number): number | null {
  const n = numeric(value)
  if (n === null || Math.abs(n) > bound) return null
  return n
}

/** Short label for the Cloudflare/IP location, or an honest empty string. */
export function ipLocationLabel(geo: Record<string, unknown> | null | undefined): string {
  if (!geo) return ''
  const parts = [
    text(geo.city),
    text(geo.regionCode) || text(geo.region),
    text(geo.postalCode),
    text(geo.country),
  ].filter(Boolean)
  return [...new Set(parts)].join(', ')
}

export function mapUrl(latitude: number, longitude: number): string {
  const lat = latitude.toFixed(5)
  const lng = longitude.toFixed(5)
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=14/${lat}/${lng}`
}

export interface RegistrationDetailLines {
  device: string[]
  location: string[]
  client: string[]
}

/**
 * Build the notification body. Every line has a value: when the browser or the
 * edge did not supply a fact, the line says so instead of inventing one.
 */
export function describeRegistration(input: {
  email: string | null
  userId: string
  createdAt: string
  context: RegistrationContext | null
}): RegistrationDetailLines {
  const ctx = input.context
  const ua = text(ctx?.user_agent)
  const parsed = parseUserAgent(ua)
  const client = ctx?.client ?? {}
  const geo = ctx?.geo ?? {}
  const ipLoc = ipLocationLabel(geo)
  const browserLoc = ctx?.browser_location ?? null
  const geoLat = coordinate(geo.latitude, 90)
  const geoLng = coordinate(geo.longitude, 180)

  const device: string[] = [
    `Device: ${ua ? parsed.deviceLabel : 'Not captured (no user agent)'}`,
    `Browser: ${ua ? `${parsed.browser}${parsed.browserVersion ? ` ${parsed.browserVersion}` : ''}` : 'Unknown'}`,
    `Operating system: ${ua ? parsed.os : 'Unknown'}`,
    `Device class: ${ua ? parsed.deviceType : 'unknown'}`,
  ]
  const brands = Array.isArray(client.uaBrands)
    ? client.uaBrands.filter((v): v is string => typeof v === 'string').join(', ')
    : ''
  if (brands) device.push(`Client hints: ${brands}`)
  if (typeof client.uaMobile === 'boolean') {
    device.push(`Client hints mobile: ${client.uaMobile ? 'yes' : 'no'}`)
  }
  if (text(client.uaPlatform)) device.push(`Client hints platform: ${text(client.uaPlatform)}`)
  if (text(client.uaModel)) device.push(`Device model: ${text(client.uaModel)}`)
  if (text(client.platform)) device.push(`Navigator platform: ${text(client.platform)}`)
  device.push(`User agent: ${ua || 'Not captured'}`)

  const location: string[] = []
  if (browserLoc && Number.isFinite(browserLoc.latitude) && Number.isFinite(browserLoc.longitude)) {
    const accuracy = numeric(browserLoc.accuracy)
    location.push(
      `Browser location (precise): ${browserLoc.latitude.toFixed(5)}, ${browserLoc.longitude.toFixed(5)}` +
        (accuracy !== null ? ` ±${Math.round(accuracy)} m` : '') +
        ` — ${mapUrl(browserLoc.latitude, browserLoc.longitude)}`
    )
  } else {
    location.push('Browser location (precise): not shared (permission not granted)')
  }
  if (ipLoc || geoLat !== null || geoLng !== null) {
    const coords =
      geoLat !== null && geoLng !== null ? ` (${geoLat.toFixed(4)}, ${geoLng.toFixed(4)})` : ''
    const map =
      geoLat !== null && geoLng !== null ? ` — ${mapUrl(geoLat, geoLng)}` : ''
    location.push(
      `Approximate location (IP): ${ipLoc || 'Unknown area'}${coords}${map}`
    )
  } else {
    location.push('Approximate location (IP): not available in request headers')
  }
  if (text(geo.timezone)) location.push(`IP timezone: ${text(geo.timezone)}`)
  if (text(ctx?.ip)) location.push(`IP address: ${text(ctx?.ip)}`)
  if (text(client.timezone)) location.push(`Browser timezone: ${text(client.timezone)}`)

  const clientLines: string[] = []
  if (text(client.language)) {
    const langs = Array.isArray(client.languages)
      ? client.languages.filter((v): v is string => typeof v === 'string').join(', ')
      : ''
    clientLines.push(`Language: ${text(client.language)}${langs ? ` (${langs})` : ''}`)
  }
  if (text(client.screen)) clientLines.push(`Screen: ${text(client.screen)}`)
  if (text(client.viewport)) clientLines.push(`Viewport: ${text(client.viewport)}`)
  const dpr = numeric(client.devicePixelRatio)
  if (dpr !== null) clientLines.push(`Pixel ratio: ${dpr}`)
  const touch = numeric(client.touchPoints)
  if (touch !== null) clientLines.push(`Touch points: ${touch}`)
  const cores = numeric(client.hardwareConcurrency)
  if (cores !== null) clientLines.push(`CPU cores: ${cores}`)
  const memory = numeric(client.deviceMemory)
  if (memory !== null) clientLines.push(`Device memory (browser reported): ${memory} GB`)
  if (text(client.colorScheme)) clientLines.push(`Color scheme: ${text(client.colorScheme)}`)
  if (text(ctx?.accept_language)) clientLines.push(`Accept-Language: ${text(ctx?.accept_language)}`)
  if (clientLines.length === 0) clientLines.push('Additional browser details: not captured')

  return { device, location, client: clientLines }
}
