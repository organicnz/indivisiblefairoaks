/**
 * Shared Supabase Auth limits.
 *
 * The login form owns the pause, the storage guard owns the ceiling, and the
 * error copy owns the retry guidance. Keeping the policy values here stops
 * those three from drifting apart.
 */

/** Supabase's default per-address email send frequency, in seconds. */
export const EMAIL_SEND_COOLDOWN_SECONDS = 60;

/** Supabase clamps email cooldowns to one hour. */
export const EMAIL_COOLDOWN_MAX_SECONDS = 60 * 60;

export const EMAIL_COOLDOWN_MAX_MS = EMAIL_COOLDOWN_MAX_SECONDS * 1000;

/** A generic request-rate-limit pause; Supabase does not name a window. */
export const AUTH_REQUEST_COOLDOWN_SECONDS = 60;
