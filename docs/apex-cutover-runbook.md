# Apex Cutover Plan — `indivisiblefairoaks.org`

**Status:** preflight review complete on 2026-11-14. **DNS has not been changed.**
The hosted Supabase auth configuration could not be verified without a management
token; see §2.
**Live today:** `test.indivisiblefairoaks.org` serves the app (200); the apex
and `www` still 302 to the legacy Google Site.
**Hosting:** the self-hosted Podman host behind a Cloudflare tunnel
([`ops/self-hosted-backend.md`](./ops/self-hosted-backend.md)).
**Predecessor:** [`infrastructure-and-email-recovery-log.md`](./infrastructure-and-email-recovery-log.md)

---

## 1. Verified current state

| Area | What was verified |
|---|---|
| App | `test.indivisiblefairoaks.org` serves the app over HTTPS with a valid certificate. |
| Site identity | `NEXT_PUBLIC_SITE_URL` is the test origin. It drives `metadataBase`, canonicals, `og:url`, `sitemap.xml` and `robots.txt`. |
| DNS | Cloudflare nameservers. Apex and `www` resolve to Cloudflare proxy addresses and return the observed **302** to Google Sites. `test` is a CNAME to the tunnel. There are **no CAA records** on the apex or `www`. |
| Auth | The hosted Supabase Site URL and redirect allow-list are not verified. A cutover that misses them strands every magic-link and OAuth user. |
| Email | Resend sends from `contact@indivisiblefairoaks.org`; the webhook endpoint is the test origin. |

---

## 2. Prerequisites

1. **Supabase auth URLs.** Add the apex and `www` to Authentication → URL
   Configuration, and keep the test origin until the cutover is verified.
2. **Edge `APP_URL`.** Set it to the apex and redeploy the edge functions.
3. **Resend webhook.** Point the endpoint at the apex and keep it disabled
   until the live route answers `400 Missing signature headers.`
4. **CAA records.** If any are added, they must authorise the certificate
   authority Cloudflare uses for the tunnel.

---

## 3. The cutover

1. **Render the host environment for the apex.** On the developer machine:

   ```bash
   bun scripts/render-backend-env.mjs --site-url=https://indivisiblefairoaks.org \
     | ssh backend 'umask 077; cat > /home/organic/dev/indivisiblefairoaks/.env.local'
   ```

2. **Deploy the current `main`.** Follow
   [`ops/self-hosted-backend.md`](./ops/self-hosted-backend.md). The build
   inlines `NEXT_PUBLIC_SITE_URL`, so the new origin takes effect only after a
   rebuild.
3. **Point the apex and `www` at the tunnel.** Replace the two 302 redirect
   rules with proxied records for the tunnel. Keep `test` as it is until the
   apex is verified.
4. **Verify the certificate and routing.** The apex must answer 200 over
   HTTPS, and `www` must answer 301 to the apex.
5. **Re-enable the Resend webhook** against the apex and send a test message.

---

## 4. Verification

```bash
curl -sI https://indivisiblefairoaks.org | head -1          # 200
curl -sI https://www.indivisiblefairoaks.org | head -1      # 301
curl -s https://indivisiblefairoaks.org/robots.txt          # no Disallow: /
curl -s https://indivisiblefairoaks.org/sitemap.xml | head  # apex URLs
```

Check `/`, `/news`, `/newsletters`, `/about` and `/api/health`. Health must
report `status: ok`, `database: up`, and the commit that is on `main`.

### Search Console

Submit `https://indivisiblefairoaks.org/sitemap.xml` after the apex is verified.
Do not claim the sitemap is processed until Search Console reports it.

---

## 5. Rollback

Before cutover, record:

- the exact Cloudflare A/AAAA/CNAME/TXT values, proxy state and TTLs;
- the two 302 redirect rules in full;
- the current host `.env.local` (or at least `NEXT_PUBLIC_SITE_URL`);
- the hosted Supabase auth URL configuration and edge `APP_URL`;
- the Resend webhook endpoint and disabled status.

| Failure | Action | Recovery |
|---|---|---|
| Bad deployment on the apex | Redeploy the previous image tag on the host | ~2 minutes |
| Apex app or metadata unacceptable | Restore the Cloudflare proxy records and 302 rules; the Google Site becomes the apex again | ~2–5 minutes, subject to propagation |
| DNS/SSL failure | Revert the apex/`www` records to the recorded Cloudflare values; re-proxy if needed | ~5 minutes |
| Auth redirects broken | Restore the hosted Supabase Site URL/allow-list and edge `APP_URL`; redeploy if the env changed | ~3 minutes |
| Email sender/webhook broken | Restore the previous webhook endpoint/status and `RESEND_FROM_EMAIL`; verify with a test message | ~5 minutes |
| Staging became indexable | Redirect or retire `test`; restoring the test env value and rebuilding restores the old noindex behavior | ~3 minutes |

Do **not** delete the Google Site until the apex has been live for at least one
full news cycle and Search Console shows the sitemap processed. It is the
zero-cost rollback.

---

## 6. Post-cutover

1. Submit the sitemap and confirm Search Console processing.
2. Monitor Sentry, server errors, 404s and Resend delivery/bounce events.
3. Keep `www` at 301 and confirm no second indexable host remains.
4. If `test` is retained, keep its noindex/redirect mitigation; after one
   release cycle, remove it from the Supabase redirect allow-list and from the
   CSP / image-host allow-lists.
5. Update the content rows only after the legal-copy decisions in
   `content-row-disposition.md` are approved.

---

## 7. Known follow-ups (not blocking)

- The CSP still allows Stripe script/frame/connect hosts from the removed
  commerce implementation. Tightening it is a separate security change.
- `HSTS` includes `includeSubDomains` and `preload`. Submitting to the preload
  list pins every subdomain to HTTPS; do not submit it as part of this cutover.
- `CRM_BROADCAST_FUNCTION_URL` is optional. Set it only if the broadcast
  feature is in use.
- The hosted Supabase auth configuration remains unverified until a management
  token is available. This is the one prerequisite that could not be closed
  read-only.
