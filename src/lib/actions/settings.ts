'use server';

import { revalidatePath } from 'next/cache';
import { hasEnabledEmailMfa } from '@/lib/email-mfa';
import { assertMfaVerified, verifiedTotpFactors } from '@/lib/mfa-guard';
import type { UserSettings } from '@/lib/store/settings';
import { createServerClient } from '@/lib/supabase-server';
import type { Json } from '@/types/supabase';

/**
 * Server Action to update user settings.
 * This provides a secure way to update settings and handles cache invalidation.
 */
export async function updateUserSettingsAction(settings: Partial<UserSettings>) {
  // The argument is deserialized at the server-action boundary. `null` used to
  // reach the `in` operator and throw a TypeError instead of returning an error.
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return { error: 'Invalid settings update.' };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    return { error: 'Unauthorized or missing email' };
  }

  // Step-up: MFA-enrolled sessions must be AAL2 before mutating account data.
  //
  // `reason` travels with the error so the caller can tell "go enter a code"
  // from "we could not read your MFA state". Collapsing both into one string is
  // why this action used to tell a volunteer whose session was fine to try a
  // hard reload.
  const mfa = await assertMfaVerified(supabase);
  if (!mfa.ok) return { error: mfa.error, reason: mfa.reason };

  // Allowlist, not a denylist: a new key must be added deliberately.
  // `preferred_currency` was removed here along with the dead currency picker —
  // the storefront has one price list, so the setting had no effect.
  const allowedKeys: (keyof UserSettings)[] = ['marketing_emails', 'order_updates'];
  const filteredSettings: Partial<UserSettings> = {};

  for (const key of allowedKeys) {
    if (key in settings) {
      const value = settings[key];
      if (typeof value !== 'boolean') {
        return { error: 'Invalid settings update.' };
      }
      (filteredSettings as Record<string, unknown>)[key] = value;
    }
  }

  // Fetch current settings to merge
  let { data: profile, error: fetchError } = await supabase
    .from('profiles')
    .select('settings')
    .eq('user_id', user.id)
    .single();

  if (fetchError && fetchError.code === 'PGRST116' && user.email) {
    // Try by email if user_id match fails (for legacy profiles)
    const { data: emailData, error: emailError } = await supabase
      .from('profiles')
      .select('settings')
      .eq('email', user.email)
      .single();

    if (emailError) {
      fetchError = emailError;
    } else {
      profile = emailData;
      fetchError = null;
    }
  }

  if (fetchError && fetchError.code !== 'PGRST116') {
    console.error('Fetch error in updateUserSettingsAction:', fetchError);
    // The upsert replaces the whole `settings` object rather than merging it
    // server-side. Writing after a failed read would drop every setting the
    // caller did not send, so stop before the write instead.
    return { error: 'Could not read your current settings. Try again before saving.' };
  }

  const existingSettings =
    profile?.settings && typeof profile.settings === 'object' && !Array.isArray(profile.settings)
      ? (profile.settings as Record<string, unknown>)
      : {};

  const updatedSettings = {
    ...existingSettings,
    ...filteredSettings,
  };

  const { error: upsertError } = await supabase.from('profiles').upsert(
    {
      id: user.id,
      user_id: user.id,
      email: user.email,
      settings: updatedSettings as Json,
    },
    {
      onConflict: 'user_id',
    }
  );

  if (upsertError) {
    // Final fallback by email if user_id conflict occurs or fails
    const { error: emailError } = await supabase.from('profiles').upsert(
      {
        id: user.id,
        email: user.email,
        user_id: user.id,
        settings: updatedSettings,
      },
      {
        onConflict: 'email',
      }
    );

    if (emailError) {
      console.error('Upsert error in updateUserSettingsAction:', emailError);
      return { error: emailError.message };
    }
  }

  // Revalidate the entire app since settings can affect many pages (currency, etc)
  revalidatePath('/', 'layout');

  return { success: true, settings: updatedSettings };
}

export type UnenrollMfaResult = { success: true } | { error: string; reason?: string };

/**
 * Remove a verified MFA factor behind the step-up gate.
 *
 * Every factor mutation used to be `supabase.auth.mfa.*` straight from the
 * browser, with no server in the path at all — so no step-up could apply.
 * A session obtained by stealing only the password (AAL1, no second factor
 * presented) could call `unenroll` and permanently remove the account's 2FA,
 * and unlike a password rotation the victim cannot undo it: per `docs/mfa.md`
 * the only exit is an out-of-band dashboard reset.
 *
 * Only *removal of a verified factor* goes through here. Clearing an
 * *unverified* factor — the abandoned-enrollment cleanup in `startEnrollment`
 * and the dialog-cancel path — stays client-side on purpose: an unverified
 * factor is not a way in (the guard itself ignores it), so removing one cannot
 * reduce the account's security, and gating cleanup on AAL2 would strand
 * half-finished enrollments behind a challenge the user has no reason to
 * complete.
 *
 * `reason` travels with the error in the same shape as
 * `updateUserSettingsAction`, so the panel can render the step-up link for a
 * step-up request and the reload hint for everything else.
 */
export async function unenrollMfaFactorAction(factorId: string): Promise<UnenrollMfaResult> {
  if (!factorId || typeof factorId !== 'string') {
    return { error: 'No factor to remove.' };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not signed in. Sign in again and retry.' };

  const mfa = await assertMfaVerified(supabase);
  if (!mfa.ok) return { error: mfa.error, reason: mfa.reason };

  /*
   * Administrators must keep two-factor authentication on. The admin gate
   * already sends an administrator with no factor to enrollment; this stops the
   * removal itself, rather than letting the account lose the mandate until its
   * next admin visit. A role read that fails is not a pass, because the account
   * might be an administrator.
   */
  // The user-scoped client, not the service role: profiles RLS lets an account
  // read its own row, and this action has no reason to see anyone else's.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('is_admin')
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .single();
  if (profileError && profileError.code !== 'PGRST116') {
    return { error: 'Could not verify your account role. Nothing was removed — try again.' };
  }

  if (profile?.is_admin === true) {
    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    if (factorsError || !factors) {
      return { error: 'Could not verify your enrolled authenticators. Try again.' };
    }
    // Same predicate as the admin gate, so the two cannot disagree about what
    // counts as enrollment.
    const verifiedTotp = verifiedTotpFactors(factors);
    const emailSecondFactor = hasEnabledEmailMfa(user);
    if (
      !emailSecondFactor &&
      verifiedTotp.some((factor) => factor.id === factorId) &&
      verifiedTotp.length === 1
    ) {
      return {
        error:
          'Administrator accounts must keep at least one second factor. Add email codes or another authenticator before removing this one.',
      };
    }
  }

  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return { error: error.message };

  return { success: true };
}
