# Two-Factor Authentication

How 2FA works in this codebase, what each gate does, and why several of them
exist in the shape they do. Read this before changing anything under
`src/app/auth/mfa/`, `src/lib/mfa-guard.ts`, or `src/components/account/MfaSettings.tsx`.

Supabase GoTrue owns the factors. This site owns three things: which surfaces
require a step-up, what the user is told when they cannot pass it, and what
happens when the answer is "they have no authenticator at all".

---

## Who must use it

**Administrators must keep MFA on. Every other account chooses it.**

| Account | Enrollment | Step-up |
|---|---|---|
| Administrator | Required. `/admin/*` passes `requireEnrollment: true`, and `/account` auto-opens enrollment for an admin with no verified TOTP factor. | Required for admin pages, admin actions and account mutations. |
| Ordinary user | Optional. "Enable 2FA" in account settings. | Only after the user enrolls. With no verified TOTP factor there is nothing to challenge and account routes pass. |

The invariant for administrators is "at least one verified TOTP factor".
`unenrollMfaFactorAction` reads the profile role before it removes anything and
refuses to remove an administrator's last one; adding a second authenticator
and then removing the first is allowed. A role read that fails stops the
removal rather than guessing, because the account might be an admin. The count
uses `verifiedTotpFactors()` from the guard, so the gate and the removal check
cannot disagree about which factors count, and an id the SDK reports in both
buckets is counted once. The check and the removal are separate requests, so
two simultaneous removals are not serialized; if that ever happens the admin
gate sends the account back to enrollment before `/admin` loads.

A redeemed recovery code is the deliberate exception: it resets the TOTP
factor so the user can sign in again, and an administrator is then sent back to
enrollment before `/admin` will load.

---

## The two assurance levels

`getAuthenticatorAssuranceLevel()` returns two values, and confusing them is the
source of most of the bugs this file records:

| | Meaning | Set by |
|---|---|---|
| `currentLevel` | What this session proves | Sign-in |
| `nextLevel` | What this account could prove | The verified factors on the user |

A session with 2FA enrolled is **AAL1** after sign-in and **AAL2** after
`mfa.verify()`. The upgrade is written to the session cookies by GoTrue, so it
persists across a reload — it is not client-side state.

```
signInWithPassword ──▶ AAL1 session ──▶ gate fires ──▶ /auth/mfa
                                                       │
                                            challenge + verify
                                                       │
                                              /account, AAL2 session
```

**The step-up is not part of signing in.** `login/page.tsx` never inspects AAL and
never mentions MFA. The gate fires on the *destination* route, which is why the
same account lands differently depending on where it was headed.

---

## Where the gate lives

The gates, and they are not interchangeable.

| Surface | Gate | On failure |
|---|---|---|
| `/account` | `account/page.tsx` | `redirect('/auth/mfa?next=…')`, **or redirect to `/auth/mfa`** when the factor list itself cannot be read |
| `/admin/*` (pages) | `requireAdmin()` in `lib/admin-auth.ts` | redirect to `/auth/mfa?next=/admin`, redirect to enrollment for an admin with no TOTP factor, **or throw** for a fault |
| `/admin/*` (actions) | `requireAdminClient()` in `app/admin/actions.ts` | `throw` with `name = 'MfaStepUpRequired'` or `name = 'MfaEnrollmentRequired'` |
| account settings writes | `assertMfaVerified()` via `actions/settings.ts` | `return { error, reason }` |
| `/account/update-password` | `updatePasswordAction` via `account/update-password/actions.ts` | `return { error, reason }`; the page renders the step-up prompt on `step_up_required` |
| verified-factor removal | `unenrollMfaFactorAction` via `actions/settings.ts` | `return { error, reason }`; the panel renders the step-up link on `step_up_required`, and the action refuses an administrator's last verified TOTP factor |
| recovery-code generation | `generateMfaRecoveryCodesAction` via `actions/mfa-recovery.ts` | requires AAL2 and a verified TOTP factor; returns `{ error, reason }` otherwise |
| recovery-code redemption | `redeemMfaRecoveryCodeAction` via `actions/mfa-recovery.ts` | consumes one code and removes verified TOTP factors; the user must sign in and re-enroll |
| `/auth/mfa` itself | `middleware.ts` matcher | `redirect('/login?next=…')` for a visitor with no session at all |

The account and admin gates go through `assertMfaVerified()` (`src/lib/mfa-guard.ts`).
Recovery-code redemption is the deliberate exception: its proof is the one-time
code, not the session's assurance level.

The password page and the factor panel are client components, so each has a client
gate too — a step-up prompt rendered *before* the volunteer types — but those
gates are UX, not enforcement: the write goes through the server action either
way. A table that lists a client gate as if it were a server gate is how the
password rotation shipped with no enforcement while reading as guarded.

### `assertMfaVerified` returns a reason, not just an error

```ts
type MfaFailureReason =
  | 'not_authenticated'   // no session
  | 'unavailable'         // this client exposes no MFA API
  | 'state_unknown'       // factors or AAL could not be read — a fault
  | 'step_up_required'    // enrolled, verified factor, AAL1 session
  | 'enrollment_required'; // admin surface, no verified TOTP factor
```

Only `step_up_required` is answerable by a code. `enrollment_required` is
answerable by enrolling, and everything else is a fault.
`isStepUpChallenge()` and `isMfaEnrollmentRequired()` are the single places that
decide, so neither is ever sent to the wrong screen.

**Why this matters.** `requireAdmin()` used to redirect on *every* non-ok result.
So a `listFactors` failure on an admin page redirected to `/auth/mfa`, which
could not read its own factors either, pushed to `/login`, and middleware bounced
the still-signed-in user off `/login` to a gated route. Four silent hops, no
message, no way out. A fault now throws from `requireAdmin()` and is shown as a
fault — while `/account` still *redirects* on a factor-list error, because a
server component there has no error boundary that can render the fault inline.
Two behaviours, one sentence would be a lie; the table above says which is
which.

`state_unknown` still **fails closed** — an outage must not become a write path.
The cost is that a Supabase blip locks a user out of `/admin` until it clears,
which is the correct trade for a surface holding other people's data.

---

## Which factors can be answered

The challenge page answers **TOTP only**, and filters on `factor_type`.

`listFactors().all` mixes `totp`, `phone` and `webauthn`. Picking the first
verified factor of *any* type and rendering a 6-digit box means:

- a phone factor gets an SMS from `challenge()`, and
- the digits the user then types fail `verify()` permanently, with no explanation.

Both the mount gate and the submit handler filter to
`factor_type === 'totp'`. A verified non-TOTP factor produces a page that names
what the account actually has rather than an unanswerable form.

The guard asks the same question. It used to count a verified factor in *any*
modality bucket while both pages required TOTP, so an account whose only
verified factor was a phone was caught in a permanent loop: the guard said
`step_up_required`, the challenge said `no-factor`, `/auth/mfa` redirected to
`/account`, whose gate declines to redirect precisely because there is no TOTP
factor to answer with — and retrying the write returned to the guard. The
`mfa-guard.test.ts` suite pinned the guard's half of the disagreement, which is
how the loop survived review. Now `assertMfaVerified` requires a verified TOTP
factor (in `totp` or in `all` with an explicit `factor_type`), and a phone-only
account passes the gate rather than being sent somewhere it cannot arrive. That
is weaker than demanding a second factor, and it is honest: the alternative is a
requirement no interface the site offers can satisfy.

---

## Why the gates read live factors and not just AAL

`getAuthenticatorAssuranceLevel()` reads `session.user.factors` from the **cookie
snapshot**. `listFactors()` calls `getUser()` and reads **live** `/user` factors.

When they disagree — 2FA unenrolled from another browser after this session was
issued — an AAL-only gate redirects to a challenge the user cannot pass, producing
an endless "Invalid TOTP code". Both `/account` and `/auth/mfa` therefore read
`listFactors()` before rendering a code box — *after* the AAL gate, not instead
of it. AAL is checked first and the live factor read second: a stale cookie
saying AAL1 sends the volunteer to the challenge unnecessarily (annoying,
safe), while a stale AAL2 shows the form and the server action refuses the write.
Either order fails safe; the live read is what makes the common case kind.

### A correction to a commit message

`adfdcf6` ("only challenge with a verified TOTP factor, not AAL alone") states
that Supabase "can still report `nextLevel='aal2'` if the user started (but never
finished) enrollment". That is **not reachable** on the installed
`@supabase/auth-js` (`^2.115.0` in `package.json`):
`_getAuthenticatorAssuranceLevel` filters `status === 'verified'` before returning
`aal2` (`GoTrueClient.js`, both the JWT and cookie paths). The version is a
range, not a pin, so a major SDK bump can invalidate this claim — nothing
re-derives it, which is why it is stated with the range attached rather than as
a bare number.

The fix in that commit is correct and worth keeping. The cause it names is the
snapshot-vs-live divergence described above. The comment above the gate now says
so, because a wrong rationale in an authoritative file is worse than no rationale.

---

## Recovery is a second factor and a code

Two layers keep a lost phone from becoming a permanent lockout:

1. **Multiple authenticators.** `MfaSettings` lists every verified TOTP factor
   with its own removal, and "Add another authenticator" is offered alongside.
   When more than one is enrolled, `/auth/mfa` shows a selector and challenges
   the one the user chooses; a factor removed in another tab falls back to one
   that still exists.
2. **One-time recovery codes.** The first authenticator enrollment issues ten
   80-bit codes, shown once and stored only as SHA-256 hashes in
   `mfa_recovery_codes`. The table has RLS enabled with no client policies and
   is reachable only through the service role. Each code can be claimed once.
   Adding a second authenticator keeps the existing set; replacing it is an
   explicit action. The save dialog offers copy, download and print, so a
   volunteer can keep the set in whatever form they will actually find again.

Generating a set requires AAL2 and a verified TOTP factor. Redeeming a code
consumes it and removes the account's verified TOTP factors through the Admin
API. That signs out the account's other sessions; the user signs in again and
is sent to enrollment. A recovery code is deliberately **not** an app-level AAL2
claim: an application cookie must never pretend to be Supabase's assurance
level. Resetting the factor is the only safe way to turn "I still have the
recovery sheet" into a session the Auth server will trust.

The hosted Auth server does not currently expose Supabase's native recovery-code
API, so this set is app-owned. If hosted support arrives, the native API can
replace the storage layer, but the reset-and-re-enroll semantics must stay: a
recovery code is not a second factor that GoTrue will accept for AAL2.

The panel states the fallback conditionally — with one factor enrolled it says
so explicitly, because the failure it prevents is silent and total.

### Enrollment details worth knowing

- **Issuer** comes from `SITE_NAME` in `src/config/site.ts`, not a literal. It is
  the label every user sees in their authenticator app.
- **`friendlyName`** is chosen from the labels already in use, so two factors are
  distinguishable when deciding which to remove.
- **Manual entry** is exposed. `data.totp.secret` was available from the
  enrollment response and being discarded; a camera that will not focus, a laptop
  with no working camera, and a password manager that cannot read a QR all land
  on that path — and the alternative was being locked out with no way to enroll.
- **Cancelling the dialog unenrolls the in-progress factor.** Supabase allows one
  in-progress enrollment per user, so abandoning it left a stale unverified
  factor blocking every later enrollment attempt until someone cleared it. (An
  unverified factor is not a way into the account — the guard ignores it — so
  the stakes were a wedged setup flow, not a lockout.)
- **Recovery codes are shown once.** The server action returns plaintext only
  from the generation response; the database stores hashes. The panel opens the
  save dialog immediately after the first authenticator enrollment and again if
  the set is explicitly replaced.
- **The verify button disables while in flight.** It used to stay enabled, so a
  second click issued a second `challenge()` against a factor already mid-challenge.
- **A rejected code is reported inside the dialog.** `MfaEnrollmentDialog`
  received `error` and never rendered it; the panel behind the Radix overlay did.
  A sighted volunteer therefore saw the button re-enable with nothing on screen —
  which reads as a dead control — and `aria-describedby` pointed across the portal
  at text they could not see. The dialog owns `#mfa-enroll-error` and its own
  `enrollmentError` state; the panel's `panelError` renders under
  `#mfa-settings-error`, so neither surface can display the other's message.
- **Enter verifies, and pasted separators are dropped.** The field and button
  were not a form, so a click was the only way to submit a code. They are one
  now, with a guard against a second implicit submit while the request is in
  flight; the input strips non-digits exactly as the challenge form does.
- **Every mutation is single-flight.** Enrollment start, TOTP verification,
  factor removal, recovery-code generation (including the automatic set after a
  first enrollment), the challenge form and the recovery-code form each take a
  ref lock before their first await. A disabled button is rendered a commit later, so a second click
  or Enter in the same commit used to issue a second `enroll()`, `unenroll` or
  `challenge()`; the first succeeded, the second failed, and the failure
  overwrote the success the volunteer had just earned.
- **Cancel stays safe while a code is verifying.** The dialog can still be
  closed during a pending `verify()`. If that request succeeds after the close,
  the panel removes the factor again and suppresses the success sentence, so
  "Cancel" cannot silently leave 2FA enabled with nothing on screen to say so.
  Cancel while `enroll()` itself is pending has no factor id to clean up yet, so
  the response is checked against the cancellation and the newly returned
  factor is removed before it can wedge the next attempt. Each enrollment gets
  an attempt number and Cancel records the attempt it cancelled; a plain
  boolean was reset by the next enrollment, so a stale verify could land in the
  new dialog and close it with the previous factor's success. Verification
  locks are keyed by attempt too, so a hung request no longer leaves Enable
  disabled until reload (the token keeps its late result out of the next
  attempt).
- **A failed cancellation cleanup is reported and retryable.** If the
  post-Cancel removal loses the race with a successful `verify()` *and* the
  reconciliation removal fails, the authenticator is still on. The panel says
  so and leaves the verified row on screen to remove by hand instead of
  reporting a clean cancel. A failed close-dialog removal refetches the factor
  list too, so the next Enable clears the unverified setup before enrolling
  rather than failing with "a factor with this type already exists". Enable
  reads that list fresh rather than trusting the query cache, and treats a
  "factor not found" from the stale clear as the cleanup having won the race;
  a missing list aborts with a message instead of falling back to stale data.
  The warning is attempt-scoped: a late failure from an abandoned attempt
  cannot appear over a newer one.
- **The dialog scrolls inside the viewport.** The QR, the optional manual key
  and the code field make the modal taller than a 720 px laptop screen; Radix
  centres a fixed element with `translate`, so the submit button sat below the
  viewport with no way to reach it by pointer. `max-h-[calc(100dvh-2rem)]` plus
  `overflow-y-auto` keeps every control reachable, and `dvh` accounts for mobile
  browser chrome.
- **A removal confirmation names its consequence.** `ConfirmAction` moves focus
  to Confirm, and a screen reader announces only that button's own label unless
  the message is attached with `aria-describedby`. The consequence sentence is
  now the confirm and cancel controls' description.
- **Both removal outcomes have a focus destination.** Success focuses the
  `role="status"` region that says the authenticator was removed; failure
  returns focus to Remove once `busy` clears. Before this, the row unmounted
  under the focus and a keyboard user landed on `body`.
- **A refused removal reconciles the list.** If the factor was removed in
  another tab, GoTrue answers "factor not found"; the panel now refetches in
  every outcome, so a dead row cannot remain and fail every retry.
- **Only a stale TOTP setup is cleared.** `listFactors().all` also holds phone
  and webauthn factors; starting a TOTP enrollment clears an unverified factor
  only when that factor is TOTP, so an in-progress phone enrollment made
  elsewhere is left alone.

---

## Local development cannot reach any of this

`supabase/config.toml`:

```toml
[auth.mfa.totp]
enroll_enabled = false
verify_enabled = false
```

That is the **local CLI stack only** — the hosted project has its own settings in
the dashboard. It means the entire MFA flow is unreachable against a local
database, which is why `e2e/mfa-challenge.spec.ts` drives the hosted Supabase
project through a seeded admin rather than a local one.

---

## Tests

| Suite | What it can and cannot see |
|---|---|
| `src/lib/__tests__/mfa-guard.test.ts` | The decision, with a mocked client. Every `reason`, every fail-closed path, TOTP in either bucket — and the phone-only cases asserting *no* step-up, which is what keeps the dead-end loop from returning. |
| `src/lib/__tests__/supabase-auth-cookie.test.ts` | The shape of a usable session: a single cookie, complete chunks, a missing chunk, chunks that do not start at zero, invalid JSON and a session without both tokens. The e2e helper uses the same parser. |
| `src/lib/__tests__/admin-auth.test.ts` | The redirect-vs-throw decision: `step_up_required` redirects with `?next=/admin`, a fault throws, a signed-out visitor goes to sign-in. Two of its assertions fail against a bare `/auth/mfa` redirect. |
| `src/lib/__tests__/mfa.test.ts` | The `otpauth://totp/` prefix validator. |
| `src/lib/__tests__/mfa-recovery.test.ts` | Code entropy, normalization, formatting and hashing. |
| `src/lib/__tests__/mfa-recovery-actions.test.ts` | AAL2-only generation, ten hashes stored, status counts, one-time redemption and TOTP-only factor removal. |
| `src/lib/__tests__/settings-action.test.ts` | The removal action's step-up gate, plus the administrator invariant: the last verified TOTP factor cannot be removed, two factors allow one removal, an ordinary user can remove their only one, a factor reported in both SDK buckets counts once, an omitted `factor_type` counts as TOTP, and an unreadable role fails closed. |
| `src/app/auth/mfa/__tests__/MfaChallengePage.test.tsx` | The rendered gate: which factors render a box, the explained (not bounced) `no-factor` state, `?next=` handling including the dot-segment cases, the submit path's own re-filter, choosing among multiple authenticators, the disappeared-factor fallback, and recovery-code redemption. |
| `src/components/account/__tests__/MfaEnrollmentDialog.test.tsx` | The enrollment dialog's own contract: a rejected code is announced inside the modal, Enter submits through the form, a second submit while in flight is ignored, and a pasted code is stripped to its digits. |
| `src/components/account/__tests__/MfaSettings.test.tsx` | The panel's mutation owners: one `enroll()` for a double click, one challenge for a double verify, every removal control disabled while one is in flight, focus handed to the removal outcome, one recovery-set replacement for a double confirm, no second generation while the automatic first set is in flight, a verification that succeeds after Cancel is removed again, a late verify cannot touch or unlock a newer attempt, a failed cleanup says so in an alert before its refetch settles and its immediate retry clears the stale setup even when the close removal already won, an abandoned cleanup's late error cannot surface over a newer attempt, a malformed fresh list stops the retry rather than reusing cached data, an enrollment cancelled before its response is removed, an unverified phone factor left untouched, a stale factor row refetched away after a refused removal, and the role-aware policy: optional copy for an ordinary account, required copy for an administrator, and no removal control for an administrator's last authenticator. |
| `e2e/mfa-challenge.spec.ts` | The thing no unit test can: that GoTrue actually upgrades the session to AAL2 and the destination gate then lets the page through. |
| `e2e/mfa-lifecycle.spec.ts` | The full lifecycle on a **disposable** user: enroll, remove the only factor, enroll again — through the real settings panel, dialogs, recovery sheets and server action. Opt-in (`E2E_ALLOW_DB_WRITES=1`) because it creates and deletes an auth user; it skips rather than leaving an account behind. |
| `e2e/auth-session-cookie.spec.ts` | The two helpers that hid a lost session: a chunk-truncated cookie jar is rejected (this fails against a name-only check), a complete chunk set is accepted, and a forced stalled navigation is recovered (this fails if the branch in `submitLoginForm` is removed). |

`mfa.ts`, `mfa-guard.ts` and `admin-auth.ts` are in `vitest.config.mts`'s
`include` list and carry the global 90% threshold. Each was previously in
neither, despite having a dedicated suite — a suite that exists is not a gate
that runs.

### The e2e spec shares one seeded admin

`E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` and `E2E_ADMIN_TOTP_SECRET`. Admin pages
require a verified TOTP factor, so a non-MFA admin cannot reach them. The same
MFA-enrolled admin drives the authenticated admin suite and this step-up suite.
The setup project obtains its session once, in the shard that consumes the
storage state; the `admin-session` project runs those storage specs before any
spec that verifies a challenge, and the suite uses one worker. A successful
verify revokes every other session of the user, so that ordering is a
correctness requirement, not a speed choice (see the section below). The
separate `E2E_MEMBER_EMAIL` / `E2E_MEMBER_PASSWORD` fixture has no factor and
covers the account panel's optional policy. All five are optional; the specs
`test.skip` when they are absent rather than weakening an assertion.

`E2E_ADMIN_TOTP_SECRET` is a base32 seed and is the most sensitive of the three:
it is a *current* credential for an admin account at every 30-second step, with
no expiry. A real enrollment reveals it exactly once, at QR-scan time, which is
why it must be seeded and not captured. `e2e/helpers/admin-auth.ts` reads it only
when `NEXT_E2E_BUILD=true` or `CI=true`; the local seed script also reads it to
step up before rotating the factor. Application code never imports it.

The codes are derived locally — HMAC-SHA1 over the 30-second counter, ~20 lines in
`e2e/helpers/totp.ts`, no dependency and no network call. The RFC 6238 SHA-1
vectors are asserted **in the e2e suite**, because vitest excludes `e2e/**` and
the helper has to be verified somewhere.

A skipped auth suite is not a passing suite. Treat it as an uncovered path.

---

## Concurrent MFA verification revokes every other session

On 2026-12-10 the `Auth session missing!` 403 was reproduced and traced to
GoTrue's MFA behavior, not to a truncated cookie or to the challenge page.

**A successful `mfa.verify()` revokes every other session of that user.** It is
not limited to another challenge; it includes a session that never challenged
and a session that challenged but did not verify. The user can be left signed
in on exactly the device that completed the step-up.

### Reproduction evidence

- **Stress, four workers:** `bun node_modules/@playwright/test/cli.js test e2e/mfa-challenge.spec.ts --project=chromium --repeat-each=10 --workers=4` → 2 failed, 5 flaky. The failure logs `[Account] could not read MFA factors: AuthSessionMissingError`.
- **Serial, one worker:** the same valid-code test with `--repeat-each=10 --workers=1` → 11 passed.
- **REST, two sessions:** password sign-ins A and B each receive a challenge. Verify A returns 200; verify B returns 403 `{"code":403,"error_code":"session_not_found","msg":"Session from session_id claim in JWT does not exist"}`.
- **REST, account-wide revocation:** after verify A, `/user` returns 403 for session B (challenged), session C (never challenged) and session D (challenged, not verified). Only A survives.
- **The losing request was authenticated:** in `test-results/mfa-challenge-…-repeat1/trace.zip` the challenge returns 200 and the verify 403, and both carry the same 839-byte `Authorization` token. The session was valid when sent and was revoked by the concurrent verify.

### Why it looked like the cookie

The 403 appears as a missing session on the next read, so the first hypothesis
was a partial cookie. It was not: the stored session was one 3,107-byte cookie,
below the `@supabase/ssr` 3,180-byte chunk threshold. The observed trigger was
concurrency. The old `waitForAuthCookie` checked only the cookie name, so it
could not tell a revoked session from a committed one; it let the server probe
pass and the later POST fail, and the retry hid the race.

### Fix in this repository

- `playwright.config.ts` uses `workers: 1` on every host, and the
  `admin-session` project runs the two storage-state specs before the
  `chromium` project can verify a challenge. The storage state is written once
  and consumed before any verify.
- `scripts/hooks/e2e-gate.mjs` also passes `--workers=1`. It used to force
  `--workers=2`, which overrode the config and would have restored the race on
  every pre-push run.
- `e2e/shards.ts` keeps both storage consumers in one shard. A second shard
  would start a second setup and a second verify; the config-load guard refuses
  that partition.
- The MFA gate's session-loss recovery stays as a fallback for a real user whose
  other session completes a step-up. It is no longer the path the suite takes.

The test suite is not the product: a user with two active devices can still
have one signed out by the other's verify. The fallback sends that tab back to
`/login` with its destination instead of showing a dead form.

### Tests that lock it

- `e2e/auth-session-cookie.spec.ts` → `rejects a chunked cookie when a chunk is missing` fails against a name-only `waitForAuthCookie`; `accepts the same cookie once both chunks are present` fails if the validation rejects a complete session.
- `e2e/auth-session-cookie.spec.ts` → `recovers one stalled sign-in navigation` holds the form's document navigation so the URL stays `/login` until the helper's timeout, and fails if the recovery branch is removed.
- `src/lib/__tests__/supabase-auth-cookie.test.ts` pins the parser: missing or non-contiguous chunks, invalid JSON, and a session without both tokens are rejected.
- `assertAdminSessionSpecs()` fails at config load if the storage consumers are spread over two shards.

## Things not to "fix"

- **Do not redirect `/auth/mfa` on an auth error.** That is the loop. Render the
  fault with a retry and say what happened.
- **Do not widen the guard's lock** to `getAuthenticatorAssuranceLevel()` alone.
  That reintroduces the stale-snapshot challenge.
- **Do not use `window.confirm()` on this surface.** It asks a blind question and
  cannot be automated, so everything behind it goes untested — which is why every
  destructive action here goes through `ConfirmAction`.
- **Do not treat a `state_unknown` as a prompt for a code.** It is a fault, and a
  volunteer sent to `/auth/mfa` on a Supabase blip is a volunteer who cannot sign
  in and has no idea why.
- **Do not store recovery codes in plaintext, log them, or turn one into an
  app-level AAL2 cookie.** They are high-entropy one-time secrets; a successful
  redemption resets the TOTP factor and forces re-enrollment.
