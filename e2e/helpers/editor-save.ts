import type { Page } from '@playwright/test';

/**
 * Fulfill one editor save server action with a synthetic success.
 *
 * Staging and production share one Supabase project, so the read-only browser
 * suite must not write a content or newsletter row. The Next.js server-action
 * response is a small flight stream whose second row is the action's return
 * value; intercepting only the matching save action lets the browser exercise
 * the real shared editor save path — action bar, session baseline, toast and
 * close/navigation — without touching the database. Non-save actions such as
 * the read-only link check continue to the real server.
 */
export async function fulfillEditorSave(
  page: Page,
  options: {
    /** Selects the save action by its serialized arguments. */
    match: (payload: string) => boolean;
    result: (payload: string) => unknown;
    /** Optional hold, so a browser test can assert the in-flight action state. */
    beforeResponse?: () => void | Promise<void>;
  }
): Promise<string[]> {
  const buildId = (await Bun.file('.next/BUILD_ID').text()).trim();
  const payloads: string[] = [];

  await page.route('**/*', async (route) => {
    const request = route.request();
    if (request.method() !== 'POST' || !request.headers()['next-action']) {
      return route.continue();
    }
    const payload = request.postData() ?? '';
    if (!options.match(payload)) return route.continue();

    payloads.push(payload);
    await options.beforeResponse?.();
    const query = new URL(page.url()).search;
    const body =
      `0:{"a":"$@1","q":${JSON.stringify(query)},"i":false,"b":${JSON.stringify(buildId)}}\n` +
      `1:${JSON.stringify(options.result(payload))}\n`;
    return route.fulfill({
      status: 200,
      contentType: 'text/x-component',
      body,
    });
  });

  return payloads;
}

/** The first argument of a Next.js server-action JSON payload. */
export function firstActionArgument(payload: string): Record<string, unknown> {
  const parsed = JSON.parse(payload) as unknown;
  if (!Array.isArray(parsed) || typeof parsed[0] !== 'object' || parsed[0] === null) {
    throw new Error('Expected a server-action argument object');
  }
  return parsed[0] as Record<string, unknown>;
}
