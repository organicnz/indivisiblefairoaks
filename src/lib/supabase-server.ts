import { createServerClient as createSupabaseServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { fetchWithTimeout } from '@/lib/service-fetch';
import { supabaseServerUrl } from '@/lib/supabase-url';
import type { Database } from '@/types/supabase';

/**
 * One cookie name for the session, independent of the origin each client uses.
 * The browser talks to the public /api/supabase proxy and the server talks to
 * the gateway directly; without a fixed name the two would derive different
 * `sb-<host>-auth-token` keys and never see the same session.
 */
export const AUTH_COOKIE_NAME = 'sb-indivisible-auth-token';
const authCookieOptions = {
  name: AUTH_COOKIE_NAME,
  path: '/',
  sameSite: 'lax' as const,
};

// Every public read goes through this fetch. Without a deadline, a Supabase
// network stall holds the whole page open even though the query's caller has a
// fallback ready and the request may never return.
const serviceFetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  fetchWithTimeout(input, init)) as typeof fetch;

export const createServerClient = async () => {
  const supabaseUrl = supabaseServerUrl();
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('[Supabase] Missing environment variables:', {
      url: !!supabaseUrl,
      key: !!supabaseKey,
    });
    throw new Error('Supabase environment variables are not configured');
  }

  const cookieStore = await cookies();
  const requestHeaders = await headers();
  // Follow the request, not NODE_ENV: the e2e build runs in production mode
  // on http://127.0.0.1, and a Secure cookie there is silently dropped.
  const secure = (requestHeaders.get('x-forwarded-proto') ?? 'http') === 'https';

  return createSupabaseServerClient<Database>(supabaseUrl, supabaseKey, {
    cookieOptions: { ...authCookieOptions, secure },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // The `setAll` method was called from a Server Component.
          // This can be ignored if you have middleware refreshing
          // user sessions.
        }
      },
    },
    global: { fetch: serviceFetch },
  });
};

/**
 * Public client that doesn't use cookies.
 * Ideal for public data fetches (products, categories) to avoid stale JWT issues.
 */
export const createPublicClient = () => {
  const supabaseUrl = supabaseServerUrl();
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('[Supabase] Missing environment variables for public client');
    throw new Error('Supabase environment variables are not configured');
  }

  return createSupabaseServerClient<Database>(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return [];
      },
      setAll() {},
    },
    global: { fetch: serviceFetch },
  });
};

/**
 * Admin client that bypasses RLS. Use ONLY for secure server-side operations.
 */
export const createAdminClient = async () => {
  const serviceRoleKey = process.env.SUPABASE_SECRET_KEY;
  const supabaseUrl = supabaseServerUrl();

  if (!serviceRoleKey) {
    throw new Error('SUPABASE_SECRET_KEY is not configured — admin operations will fail');
  }
  if (!supabaseUrl) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is not configured');
  }

  return createSupabaseServerClient<Database>(supabaseUrl, serviceRoleKey, {
    cookies: {
      getAll() {
        return [];
      },
      setAll() {},
    },
  });
};

/**
 * Supabase's SSR client stores the session in `sb-<project-ref>-auth-token`,
 * split into numbered chunks when large. A cookie-less request is a static
 * prerender or a signed-out visitor: there is no user to load, and building
 * the SSR client makes `getUser()` read the current clock inside the prerender.
 */
function hasSupabaseAuthCookie(cookieList: { name: string }[]): boolean {
  return cookieList.some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));
}

/**
 * Server-side settings fetcher with caching
 */
export const getSettings = cache(async () => {
  try {
    const cookieStore = await cookies();
    if (!hasSupabaseAuthCookie(cookieStore.getAll())) return null;

    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return null;

    const { data, error } = await supabase
      .from('profiles')
      .select('settings')
      .eq('user_id', user.id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        // Try by email if user_id match fails (for legacy profiles)
        if (!user.email) return null;

        const { data: emailData, error: emailError } = await supabase
          .from('profiles')
          .select('settings')
          .eq('email', user.email)
          .single();

        if (!emailError) return emailData?.settings;
      }
      return null;
    }

    return data?.settings;
  } catch (error) {
    // Under Cache Components, cookies() rejects once the static shell completes
    // prerendering; React retries this read at request time. Don't log that signal.
    if (!(error instanceof Error && /prerender/i.test(error.message))) {
      console.error('Error in getSettings:', error);
    }
    return null;
  }
});
