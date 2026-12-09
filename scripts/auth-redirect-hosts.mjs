/**
 * The hosts a Supabase auth redirect may legitimately name.
 *
 * Derived from the configured public origin instead of a literal list. An apex
 * cutover or a preview host changes `NEXT_PUBLIC_SITE_URL`; it must not also
 * require editing a second allowlist in this repository. The apex, `www` and
 * `test` siblings are kept because the redirect allow-list keeps them for
 * rollback and local development.
 *
 * `AUTH_REDIRECT_ALLOWED_HOSTS` is an escape hatch for a host outside that
 * shape. It is a variable, not a code change, so a temporary rollback host can
 * be named without weakening the default.
 */
export function knownAuthHosts(origin, extra = Bun.env.AUTH_REDIRECT_ALLOWED_HOSTS ?? '') {
  const hosts = new Set(['localhost']);

  let hostname;
  try {
    hostname = new URL(origin).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    hostname = '';
  }

  if (hostname) {
    hosts.add(hostname);
    const labels = hostname.split('.');
    const base =
      labels.length > 2 && (labels[0] === 'test' || labels[0] === 'www')
        ? labels.slice(1).join('.')
        : hostname;
    hosts.add(base);
    if (base.includes('.')) hosts.add(`www.${base}`);
    if (base.split('.').length === 2) hosts.add(`test.${base}`);
  }

  for (const value of String(extra).split(',')) {
    const host = value.trim().toLowerCase();
    if (host) hosts.add(host);
  }

  return hosts;
}
