import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { devLoginRedirectUrl } from '@/lib/wildcard-redirect';
import { LoginView } from './LoginView';

/**
 * The dev server prints a wildcard Network URL (`http://0.0.0.0:3031`).
 * A browser there is a dead page: Chromium treats the address as the public
 * address space, blocks the page's own loopback CSS and fonts under Private
 * Network Access, and React never hydrates. Redirect before the client view
 * loads, and keep `?next=` so an admin deep link survives the move.
 *
 * This is a server page, not middleware: the production build runs
 * `middleware.ts`, but the Turbopack dev server serves this route without it.
 * Production is served on a real host, so the check is development-only.
 *
 * The target is `NEXT_PUBLIC_SITE_URL`, the same variable the auth callback
 * uses, so a custom dev port or scheme is configuration, not code.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  if (process.env.NODE_ENV !== 'production') {
    const requestHeaders = await headers();
    const params = await searchParams;
    const next = Array.isArray(params.next) ? params.next[0] : params.next;
    const target = devLoginRedirectUrl(
      requestHeaders.get('host'),
      process.env.NEXT_PUBLIC_SITE_URL,
      next
    );
    if (target) redirect(target);
  }

  return <LoginView />;
}
