import { expect, test } from '@playwright/test';

/**
 * A renamed page keeps its old URL as a permanent redirect.
 *
 * The unit suites prove the destination policy and the database contract. These
 * specs prove the part they cannot: the proxy sends a real 308 before the PPR
 * shell, and the database trigger follows a real rename.
 *
 * The first test uses an E2E-build fixture so the default suite needs no shared
 * database write. Its destination still goes through the real destination
 * policy; the second test is the opt-in write-through proof.
 */
test('an old page slug redirects permanently to its new page', async ({ request }) => {
  const response = await request.get('/e2e-renamed-page?utm=campaign', { maxRedirects: 0 });

  expect(response.status()).toBe(308);
  expect(response.headers().location).toBe('/e2e-renamed-destination?utm=campaign');
});

test('a real rename writes the alias and redirects before the shell', async ({ request }) => {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;

  if (!process.env.E2E_ALLOW_DB_WRITES || !supabaseUrl || !serviceKey) {
    test.skip();
    return;
  }

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };
  const slug = `e2e-redirect-${Date.now()}`;
  const renamed = `${slug}-renamed`;
  let id: number | undefined;

  try {
    const inserted = await request.post(`${supabaseUrl}/rest/v1/content`, {
      headers: { ...headers, Prefer: 'return=representation' },
      data: {
        title: 'E2E renamed page',
        slug,
        body: '<p>Fixture for the renamed-page redirect test.</p>',
        status: 'publish',
        type: 'page',
      },
    });
    expect(inserted.ok()).toBe(true);
    const rows = (await inserted.json()) as { id: number }[];
    id = rows[0]?.id;
    expect(id).toBeTruthy();

    const patched = await request.patch(`${supabaseUrl}/rest/v1/content?id=eq.${id}`, {
      headers: { ...headers, Prefer: 'return=minimal' },
      data: { slug: renamed },
    });
    expect(patched.ok()).toBe(true);

    const oldUrl = await request.get(`/${slug}`, { maxRedirects: 0 });
    expect(oldUrl.status()).toBe(308);
    expect(oldUrl.headers().location).toBe(`/${renamed}`);

    const newUrl = await request.get(`/${renamed}`);
    expect(newUrl.status()).toBe(200);
  } finally {
    if (id) {
      await request.delete(`${supabaseUrl}/rest/v1/content?id=eq.${id}`, { headers });
    } else {
      await request.delete(`${supabaseUrl}/rest/v1/content?slug=eq.${encodeURIComponent(slug)}`, {
        headers,
      });
    }
  }
});
