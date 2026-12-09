import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { privateMetadata } from '@/lib/metadata';
import { devLoginRedirectUrl } from '@/lib/wildcard-redirect';

export const metadata: Metadata = privateMetadata({
  title: 'Sign In',
  description: 'Sign in to your member account.',
});

/**
 * The dev server prints a wildcard Network URL (`http://0.0.0.0:3031`).
 * A browser there is a dead page: Chromium treats the address as the public
 * address space, blocks the page's own loopback CSS and fonts under Private
 * Network Access, and React never hydrates — so the sign-in form stays
 * disabled. Redirect before the client page loads.
 *
 * This lives in a server layout, not middleware: the production build runs
 * `middleware.ts`, but the Turbopack dev server serves this route without it.
 * Production is served on a real host, so the check is development-only.
 *
 * The target is `NEXT_PUBLIC_SITE_URL`, the same variable the auth callback
 * uses, so a custom dev port or scheme is configuration, not code.
 */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV !== 'production') {
    const requestHeaders = await headers();
    const target = devLoginRedirectUrl(
      requestHeaders.get('host'),
      process.env.NEXT_PUBLIC_SITE_URL
    );
    if (target) redirect(target);
  }

  return children;
}
