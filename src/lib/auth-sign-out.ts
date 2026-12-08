/**
 * End the session, with a local fallback when GoTrue cannot be reached.
 *
 * `supabase.auth.signOut()` reports transport failures as `{ error }` rather
 * than throwing. Treating that return as success left the UI on a signed-out
 * screen while the auth cookie — and therefore the session — was still live,
 * so the next gated navigation let the volunteer straight back in. Calling
 * `signOut({ scope: 'local' })` removes the browser's session without a server
 * round trip; the remote session expires on its own schedule, while this
 * browser is genuinely signed out.
 *
 * Returns a result instead of throwing so each caller can decide whether the
 * remaining failure needs to be shown.
 */
type SignOutClient = {
  auth: {
    signOut: (options?: {
      scope?: 'global' | 'local' | 'others';
    }) => Promise<{ error: { message?: string } | null }>;
    getSession?: () => Promise<{ data: { session: unknown | null } }>;
  };
};

export type SignOutOutcome =
  | { ok: true; usedLocalFallback: boolean }
  | { ok: false; error: string };

/**
 * A sign-out must not wait forever. The MFA gate uses ten seconds; this is the
 * same order of magnitude and still long enough for a slow mobile network.
 */
const SIGN_OUT_TIMEOUT_MS = 8_000;

/**
 * Reject after the deadline rather than waiting on a dead request.
 *
 * The underlying promise is still handled by `race`, so a late resolution or
 * rejection cannot become an unhandled rejection.
 */
function withDeadline<T>(call: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Sign-out timed out. Try again.')),
      SIGN_OUT_TIMEOUT_MS
    );
  });
  return Promise.race([call, deadline]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * `local` removes storage before it revokes the refresh token, so auth-js can
 * return a network error *after* this browser is already signed out. The error
 * is not the postcondition: read the session and judge that instead.
 */
async function sessionIsGone(supabase: SignOutClient): Promise<boolean> {
  if (!supabase.auth.getSession) return false;
  try {
    const { data } = await withDeadline(supabase.auth.getSession());
    return data.session == null;
  } catch {
    // The deadline fired or the read failed; we cannot prove the session is
    // gone, so the caller must not claim success.
    return false;
  }
}

export async function signOutWithLocalFallback(supabase: SignOutClient): Promise<SignOutOutcome> {
  let remoteError: string | null = null;

  try {
    const { error } = await withDeadline<{ error: { message?: string } | null }>(
      supabase.auth.signOut()
    );
    if (!error) return { ok: true, usedLocalFallback: false };
    remoteError = error.message ?? 'Could not sign out.';
  } catch {
    remoteError = 'Could not reach the sign-out service.';
  }

  try {
    const { error } = await withDeadline<{ error: { message?: string } | null }>(
      supabase.auth.signOut({ scope: 'local' })
    );
    if (!error) return { ok: true, usedLocalFallback: true };
    if (await sessionIsGone(supabase)) return { ok: true, usedLocalFallback: true };
    return {
      ok: false,
      error: error.message ?? remoteError ?? 'Could not sign out.',
    };
  } catch {
    if (await sessionIsGone(supabase)) return { ok: true, usedLocalFallback: true };
    return {
      ok: false,
      error: remoteError ?? 'Could not clear this browser session.',
    };
  }
}
