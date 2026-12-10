import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import { assertMfaVerified, isMfaEnrollmentRequired, isStepUpChallenge } from '@/lib/mfa-guard';
import { getSafeNextPath } from '@/lib/safe-redirect';
import { createAdminClient, createServerClient } from '@/lib/supabase-server';

export type AdminSession = {
  adminUserId: string;
  adminEmail: string;
  /** Which second factor `assertMfaVerified(..., { requireEnrollment: true })` proved. */
  mfaLevel: 'aal2' | 'email';
  adminClient: Awaited<ReturnType<typeof createAdminClient>>;
};

/**
 * The admin gate, run once per request.
 *
 * An admin page used to run it once from `admin/layout.tsx`, once from the
 * page, and once more from every server read the page awaited. The CRM directory
 * did it six times per render, and each run is a `getUser()`, an MFA read
 * (factors plus AAL) and a profile query — every one of them on the shared
 * Fluid CPU budget. React's `cache()` scopes the result to the request, so
 * those calls share one answer.
 *
 * It does not widen anything. The cache lives for one request and is keyed on
 * nothing, because every call in a request is the same user. A redirect or a
 * fault is cached too, so the layout and the page fail the same way. A server
 * action invoked from the browser is its own request, so it still runs its own
 * check. Outside a React server render (the unit tests), `cache` passes the call
 * straight through.
 */
export const requireAdmin = cache(requireAdminUncached);

/**
 * Page/layout variant of the admin gate.
 *
 * `requireAdmin` is also called from server actions, where a rendering
 * dynamic signal is not the right tool. Admin routes call this wrapper so the
 * session read is explicitly request-time before a prefetch or partial shell
 * can reach Supabase's `getUser()`.
 */
export async function requireAdminPage(nextPath = '/admin'): Promise<AdminSession> {
  await connection();
  return requireAdmin(nextPath);
}

async function requireAdminUncached(nextPath = '/admin'): Promise<AdminSession> {
  /*
   * Where to send the operator after they authenticate.
   *
   * `/admin` is right for an admin route, but the composer is not under /admin
   * and a shared `/compose/23` link is the normal way to hand a page to a
   * colleague. Hard-coding `/admin` there meant signing in dropped them at the
   * section root and lost the row they were sent to. The value is validated
   * through the same helper the login page uses, so a caller cannot smuggle an
   * external URL into the redirect.
   */
  const returnTo = getSafeNextPath(nextPath, '/admin') ?? '/admin';
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);

  const adminClient = await createAdminClient();
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('is_admin, email')
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .single();

  /*
   * A database fault is not a denied role. `.single()` also reports zero rows
   * as PGRST116; that is the legitimate "no profile" case and still lands on
   * the account page. Anything else means the gate could not answer, and
   * redirecting would tell an admin they lack access when the truth is that the
   * check never completed — the same distinction `requireAdminApi` makes.
   */
  if (profileError && profileError.code !== 'PGRST116') {
    throw new Error('Could not verify admin access. Try again.');
  }

  if (!profile?.is_admin) {
    redirect('/account?error=admin_required');
  }

  // Admin surfaces require a second factor: either a verified TOTP factor at
  // AAL2, or the app-owned email factor with a proof for this session.
  //
  // Only `step_up_required` earns the challenge redirect. Redirecting on *every*
  // denial is what built the loop: a `listFactors` failure on this page pushed
  // the user to /auth/mfa, which could not read its own factors either, pushed
  // to /login, and middleware bounced the still-signed-in user off /login back
  // to a gated route. Four hops, no message. A fault is surfaced as a fault.
  const mfa = await assertMfaVerified(supabase, { requireEnrollment: true });
  if (!mfa.ok) {
    /*
     * `?next=/admin`, not a bare `/auth/mfa`. The challenge defaults to
     * `/account`, so a bare redirect dropped an admin onto their dashboard with
     * the order status still unsaved and no indication they had to redo it.
     * Every caller of this function is an admin route — the `/login?next=/admin`
     * above already says so — which is why the return path is the section
     * root rather than the exact page. The challenge re-validates it through
     * `getSafeNextPath`, so nothing untrusted reaches the redirect.
     */
    if (isStepUpChallenge(mfa)) redirect(`/auth/mfa?next=${encodeURIComponent(returnTo)}`);
    if (isMfaEnrollmentRequired(mfa)) {
      redirect(`/account?tab=settings&mfa=enroll&next=${encodeURIComponent(returnTo)}`);
    }
    throw new Error(mfa.error);
  }

  return {
    adminUserId: user.id,
    adminEmail: profile.email || user.email || '',
    mfaLevel: mfa.method === 'email' ? 'email' : 'aal2',
    adminClient,
  };
}

export async function isAdminUser(): Promise<boolean> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const adminClient = await createAdminClient();
  const { data: profile } = await adminClient
    .from('profiles')
    .select('is_admin')
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .single();

  return Boolean(profile?.is_admin);
}
