/**
 * Create and delete throwaway auth users through the Supabase Admin API.
 *
 * The MFA lifecycle spec owns a user that must not be the seeded admin: it
 * removes the only factor. Keeping the lifecycle in one helper makes the
 * cleanup rule — a failed test still deletes its user, and a hard-killed run's
 * user is swept later — a property of the fixture rather than of one spec.
 */

const SUPABASE_URL = Bun.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = Bun.env.SUPABASE_SECRET_KEY;

function serviceHeaders(): Record<string, string> {
  return {
    apikey: SERVICE_KEY as string,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
  };
}

/** Both Admin API credentials are present. Opt-in specs skip without them. */
export function hasServiceCredentials(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_KEY);
}

export async function createDisposableUser(email: string, password: string): Promise<string> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: serviceHeaders(),
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const body = (await response.json().catch(() => null)) as {
    id?: string;
    message?: string;
    msg?: string;
  } | null;
  if (!response.ok || !body?.id) {
    throw new Error(
      `could not create the disposable user: ${response.status} ${body?.message ?? body?.msg ?? ''}`
    );
  }
  return body.id;
}

export async function deleteDisposableUser(id: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: 'DELETE',
    headers: serviceHeaders(),
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`could not delete the disposable user: ${response.status}`);
  }
}

/**
 * Remove users left by an interrupted run, but only ones old enough that they
 * cannot belong to a concurrent invocation of the same spec.
 */
export async function deleteStaleDisposableUsers(
  prefix: string,
  staleAfterMs: number
): Promise<number> {
  let deleted = 0;
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=100`, {
      headers: serviceHeaders(),
    });
    if (!response.ok) break;
    const body = (await response.json().catch(() => null)) as {
      users?: { id: string; email?: string; created_at?: string }[];
    } | null;
    const users = body?.users ?? [];
    for (const user of users) {
      if (!user.email?.startsWith(prefix)) continue;
      const createdAt = user.created_at ? Date.parse(user.created_at) : Number.NaN;
      if (!Number.isFinite(createdAt) || Date.now() - createdAt < staleAfterMs) continue;
      const remove = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
        method: 'DELETE',
        headers: serviceHeaders(),
      });
      if (remove.ok) deleted += 1;
    }
    if (users.length < 100) break;
  }
  return deleted;
}
