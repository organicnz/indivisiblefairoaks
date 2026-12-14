/**
 * The one cookie name for the Supabase session, independent of the origin each
 * client uses.
 *
 * Browser code talks to the public `/api/supabase` proxy, server code talks to
 * the gateway, and edge middleware uses the public URL. If each client derived
 * `sb-<host>-auth-token` from its own URL, they would write and read different
 * cookies and never share a session. Every Supabase client passes this name as
 * `cookieOptions.name`; the value is stable across deploys.
 *
 * This module has no imports so the middleware (Edge runtime) and both server
 * and browser clients can all use it.
 */
export const AUTH_COOKIE_NAME = 'sb-indivisible-auth-token';
