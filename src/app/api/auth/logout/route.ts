import { NextResponse } from 'next/server';
import { signOutWithLocalFallback } from '@/lib/auth-sign-out';
import { createServerClient } from '@/lib/supabase-server';

export async function POST(request: Request) {
  const supabase = await createServerClient();

  const result = await signOutWithLocalFallback(supabase);
  if (!result.ok) {
    // Do not send the browser home as if the session ended when the cookie is
    // still live. A failed logout is a failed request, not a success redirect.
    console.error('[auth/logout] sign-out failed:', result.error);
    return NextResponse.json(
      { error: 'Could not sign out. Check your connection and try again.' },
      { status: 502 }
    );
  }

  return NextResponse.redirect(new URL('/', request.url), {
    status: 302,
  });
}
