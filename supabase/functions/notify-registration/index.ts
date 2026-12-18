// @deno-types="npm:@hono/hono@^5.0.0"
// @deno-types="npm:@supabase/supabase-js@^2.0.0"
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { Hono } from 'jsr:@hono/hono'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { escapeHtml, htmlToText, sendResendEmail } from '../_shared/email.ts'
import {
  describeRegistration,
  type RegistrationContext,
  type RegistrationDetailLines,
} from '../_shared/registration-detail.ts'
import { readJsonBody, RequestBodyTooLargeError } from '../_shared/request-body.ts'

// ---------------------------------------------------------------------------
// New-registration notification.
//
// Called fire-and-forget by the auth.users AFTER INSERT trigger
// (`queue_registration_notification`, pg_net) with { id } — the id of a
// `registration_notifications` row. The payload carries NO user data; the row
// is fetched server-side, so a caller can never inject arbitrary email content.
// The matching `registration_contexts` row (captured by
// /api/auth/registration-context just before the sign-up request) supplies the
// device and location details.
//
// Abuse model: deployed --no-verify-jwt because the trigger sends no JWT (the
// free function path accepts a publishable key, which is public). Safety comes
// from the atomic claim: each notification row can yield exactly one email,
// ever. Like notify-contact, a missing Resend key fails closed with 503 and
// leaves the row unclaimed for a later retry.
// ---------------------------------------------------------------------------

const REQUIRED_ENV: [string, string | undefined][] = [
  ['SUPABASE_URL', Deno.env.get('SUPABASE_URL')],
  ['SUPABASE_SERVICE_ROLE_KEY', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')],
]

for (const [name, value] of REQUIRED_ENV) {
  if (!value) {
    throw new Error(`notify-registration is missing required environment variable: ${name}`)
  }
}

const SUPABASE_URL = REQUIRED_ENV[0][1]!
const SUPABASE_SERVICE_ROLE_KEY = REQUIRED_ENV[1][1]!
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? ''
// Empty values are common in the host EnvironmentFile; `??` treats `""` as a
// value, which would send with an empty From/To address once a key is set.
const FROM_EMAIL =
  Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'contact@indivisiblefairoaks.org'
const TO_EMAIL =
  Deno.env.get('ADMIN_REGISTRATION_EMAIL')?.trim() ||
  Deno.env.get('ADMIN_ORDER_EMAIL')?.trim() ||
  'contact@indivisiblefairoaks.org'

const LOGO_URL = SUPABASE_URL
  ? `${SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/public/media/wp-content/uploads/2021/10/logo.png`
  : '/icon-512.png'

function supabaseAdmin() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
}

async function releaseClaim(id: number) {
  try {
    await supabaseAdmin()
      .from('registration_notifications')
      .update({ email_sent_at: null })
      .eq('id', id)
  } catch (err) {
    console.error(`[registration:${id}] claim release failed:`, err)
  }
}

function listHtml(lines: string[]): string {
  return `<ul style="margin:0 0 16px;padding:0 0 0 18px;color:#F1F5F9;font-size:13px;line-height:1.6;">${lines
    .map((line) => `<li style="margin:0 0 4px;">${escapeHtml(line)}</li>`)
    .join('')}</ul>`
}

function buildEmail(input: {
  email: string | null
  userId: string
  receivedAt: string
  lines: RegistrationDetailLines
}): string {
  const title = input.email ? escapeHtml(input.email) : 'New account'
  const body = `
<p style="margin:0 0 16px;color:#FFFFFF;font-size:16px;font-weight:600;">New registration: ${title}</p>
<p style="margin:0 0 16px;"><span style="display:block;color:#94A3B8;font-size:10px;font-weight:900;letter-spacing:0.2em;text-transform:uppercase;margin-bottom:4px;">Account</span><strong style="color:#FFFFFF;">${title}</strong></p>
<p style="margin:0 0 16px;"><span style="display:block;color:#94A3B8;font-size:10px;font-weight:900;letter-spacing:0.2em;text-transform:uppercase;margin-bottom:4px;">User ID</span><span style="color:#CBD5E1;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;">${escapeHtml(input.userId)}</span></p>
<div style="margin:0 0 8px;"><span style="display:block;color:#94A3B8;font-size:10px;font-weight:900;letter-spacing:0.2em;text-transform:uppercase;">Device</span></div>
${listHtml(input.lines.device)}
<div style="margin:0 0 8px;"><span style="display:block;color:#94A3B8;font-size:10px;font-weight:900;letter-spacing:0.2em;text-transform:uppercase;">Location</span></div>
${listHtml(input.lines.location)}
<div style="margin:0 0 8px;"><span style="display:block;color:#94A3B8;font-size:10px;font-weight:900;letter-spacing:0.2em;text-transform:uppercase;">Browser</span></div>
${listHtml(input.lines.client)}
`
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#0F172A;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0F172A;padding:40px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#1E293B;border-radius:24px;overflow:hidden;border:1px solid rgba(37,99,235,0.25);box-shadow:0 25px 50px -12px rgba(0,0,0,0.5);">
<tr><td style="padding:32px 40px 24px;text-align:center;border-bottom:1px solid rgba(255,255,255,0.08);background:linear-gradient(180deg,#172554 0%,#1E293B 100%);">
<a href="https://indivisiblefairoaks.org" target="_blank" style="text-decoration:none;display:inline-block;">
<img src="${LOGO_URL}" alt="Indivisible Fair Oaks-Carmichael" width="170" style="display:block;margin:0 auto 12px;max-width:170px;height:auto;" />
</a>
<div style="display:inline-block;padding:5px 14px;background:rgba(37,99,235,0.2);border:1px solid rgba(59,130,246,0.35);color:#93C5FD;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.2em;border-radius:9999px;">New Registration</div>
</td></tr>
<tr><td style="padding:36px 40px 28px;color:#E2E8F0;font-size:14px;line-height:1.7;">
${body}
</td></tr>
<tr><td style="padding:24px 40px;border-top:1px solid rgba(255,255,255,0.08);background:#0F172A;text-align:center;">
<p style="margin:0;color:#94A3B8;font-size:11px;text-transform:uppercase;letter-spacing:0.15em;">Registered ${escapeHtml(input.receivedAt)} PT</p>
<p style="margin:6px 0 0;color:#64748B;font-size:11px;">Indivisible Fair Oaks-Carmichael &middot; Sacramento County</p>
</td></tr>
</table></td></tr></table></body></html>`
}

const app = new Hono()

app.get('*', (c) => c.json({ error: 'Method not allowed' }, 405))

app.post('*', async (c) => {
  let payload: { id?: unknown } = {}
  try {
    const parsed = await readJsonBody(c.req.raw, 16_384)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      payload = parsed as { id?: unknown }
    }
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return c.json({ error: 'Request body too large' }, 413)
    }
    return c.json({ error: 'Invalid JSON body' }, 400)
  }

  const id = payload.id
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
    return c.json({ error: 'Valid numeric notification id required' }, 400)
  }

  if (!RESEND_API_KEY) {
    console.error('[registration] RESEND_API_KEY is not configured; leaving the row unclaimed')
    return c.json({ ok: false, error: 'email_not_configured' }, 503)
  }

  const admin = supabaseAdmin()
  const { data: claimed, error: claimError } = await admin
    .from('registration_notifications')
    .update({ email_sent_at: new Date().toISOString() })
    .eq('id', id)
    .is('email_sent_at', null)
    .select('id, user_id, email, created_at')
    .single()

  if (claimError || !claimed) {
    console.log(`[registration:${id}] no unclaimed notification — nothing to do`)
    return c.json({ ok: true, skipped: 'unclaimed-or-unknown' })
  }

  let context: RegistrationContext | null = null
  const email = typeof claimed.email === 'string' ? claimed.email.trim().toLowerCase() : ''
  if (email) {
    const { data } = await admin
      .from('registration_contexts')
      .select('email, user_agent, accept_language, ip, geo, client, browser_location, created_at')
      .eq('email', email)
      .maybeSingle()
    context = (data as RegistrationContext | null) ?? null
  }

  const lines = describeRegistration({
    email: email || null,
    userId: String(claimed.user_id),
    createdAt: String(claimed.created_at),
    context,
  })

  const receivedPt = new Date(claimed.created_at).toLocaleString('en-US', {
    timeZone: 'America/Los_Angeles',
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })

  const html = buildEmail({
    email: email || null,
    userId: String(claimed.user_id),
    receivedAt: receivedPt,
    lines,
  })

  const result = await sendResendEmail(
    { apiKey: RESEND_API_KEY, from: FROM_EMAIL },
    {
      to: TO_EMAIL,
      subject: `New registration: ${email || 'unknown address'} — indivisiblefairoaks.org`,
      html,
      text: htmlToText(html),
      idempotencyKey: `registration-notify/${id}`,
      tags: [{ name: 'type', value: 'registration-notify' }],
    },
  )

  if (!result.ok) {
    console.error(`[registration:${id}] notification send failed:`, result.error)
    await releaseClaim(id)
    return c.json({ ok: false, error: 'send-failed' }, 502)
  }

  console.log(`[registration:${id}] notification sent to ${TO_EMAIL}`)
  return c.json({ ok: true, emailed: true })
})

Deno.serve({ port: Number(Deno.env.get('FUNCTION_PORT') ?? 8000) }, (req) => app.fetch(req))
