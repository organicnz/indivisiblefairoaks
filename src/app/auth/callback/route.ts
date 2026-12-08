import { NextResponse } from 'next/server';
import { getSafeNextPath } from '@/lib/safe-redirect';
import { createServerClient } from '@/lib/supabase-server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const explicitNext = getSafeNextPath(searchParams.get('next'));

  if (code) {
    const supabase = await createServerClient();
    // Supabase reports most failures as `{ error }`, but a transport or SDK
    // throw used to escape this handler as a 500. The reset link is a normal
    // failure path: send it to the same explainable sign-in error instead.
    let exchangeFailed = false;
    try {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      exchangeFailed = Boolean(error);
    } catch {
      exchangeFailed = true;
    }
    if (!exchangeFailed) {
      if (explicitNext) {
        return NextResponse.redirect(`${origin}${explicitNext}`);
      }

      // If no explicit destination was requested, route admins to the admin panel
      try {
        if (typeof supabase.auth?.getUser === 'function') {
          const {
            data: { user },
          } = await supabase.auth.getUser();

          if (user && typeof supabase.from === 'function') {
            const { data: profile } = await supabase
              .from('profiles')
              .select('is_admin')
              // Match the admin gates exactly. The email fallback could match
              // a different profile and interpolated a user-controlled value
              // into a raw PostgREST filter.
              .or(`id.eq.${user.id},user_id.eq.${user.id}`)
              .maybeSingle();

            if (profile?.is_admin) {
              return NextResponse.redirect(`${origin}/admin`);
            }
          }
        }
      } catch {
        // Fall through to /account on any lookup error
      }

      return NextResponse.redirect(`${origin}/account`);
    }
  }

  // Return the user to an error page with instructions. Keep a safe
  // destination so a fresh link still lands on the page they wanted.
  const loginUrl = new URL('/login', origin);
  loginUrl.searchParams.set('error', 'Invalid_Token');
  if (explicitNext) loginUrl.searchParams.set('next', explicitNext);
  return NextResponse.redirect(loginUrl);
}
