// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { contentSlugTakenMessage } from '@/lib/content-admin-types';
import {
  contentAuditSnapshot,
  isContentPublishTransition,
  resolveSavedContentPublishedAt,
  resolveStatusPublishedAt,
} from '@/lib/content-publish';

const NOW = '2026-12-17T12:00:00.000Z';
const EARLIER = '2026-11-01T08:00:00.000Z';

describe('content publish rules', () => {
  it('builds the shared slug-conflict message', () => {
    expect(contentSlugTakenMessage('town-hall')).toBe(
      '/town-hall is already used by another page.'
    );
  });

  it('records only the audit snapshot fields', () => {
    expect(
      contentAuditSnapshot({
        slug: 'town-hall',
        title: 'Town hall',
        status: 'publish',
        published_at: EARLIER,
      })
    ).toEqual({
      slug: 'town-hall',
      title: 'Town hall',
      status: 'publish',
      published_at: EARLIER,
    });
  });

  it('audits only the first transition into publish', () => {
    expect(isContentPublishTransition('draft', 'publish')).toBe(true);
    expect(isContentPublishTransition(null, 'publish')).toBe(true);
    expect(isContentPublishTransition('publish', 'publish')).toBe(false);
    expect(isContentPublishTransition('publish', 'draft')).toBe(false);
  });

  it('resolves save publication dates: explicit values win, publish defaults to now, drafts keep none', () => {
    const common = {
      existingCopyRegion: false,
      existingPublishedAt: null,
      now: NOW,
    };
    expect(
      resolveSavedContentPublishedAt({
        ...common,
        status: 'publish',
        requestedPublishedAt: undefined,
      })
    ).toBe(NOW);
    expect(
      resolveSavedContentPublishedAt({
        ...common,
        status: 'draft',
        requestedPublishedAt: undefined,
      })
    ).toBeNull();
    expect(
      resolveSavedContentPublishedAt({
        ...common,
        status: 'draft',
        requestedPublishedAt: EARLIER,
      })
    ).toBe(EARLIER);
    expect(
      resolveSavedContentPublishedAt({
        ...common,
        status: 'publish',
        requestedPublishedAt: null,
      })
    ).toBeNull();
  });

  it('keeps a copy region’s own date and stamps now only when it is first published', () => {
    const common = {
      existingCopyRegion: true,
      existingPublishedAt: EARLIER,
      requestedPublishedAt: NOW,
      now: NOW,
    };
    expect(resolveSavedContentPublishedAt({ ...common, status: 'publish' })).toBe(EARLIER);
    expect(resolveSavedContentPublishedAt({ ...common, status: 'draft' })).toBe(EARLIER);

    const draftRegion = {
      existingCopyRegion: true,
      existingPublishedAt: null,
      requestedPublishedAt: null,
      now: NOW,
    };
    expect(resolveSavedContentPublishedAt({ ...draftRegion, status: 'publish' })).toBe(NOW);
    expect(resolveSavedContentPublishedAt({ ...draftRegion, status: 'draft' })).toBeNull();
  });

  it('resolves status-toggle dates without re-dating an existing publication', () => {
    expect(resolveStatusPublishedAt('publish', EARLIER, NOW)).toBe(EARLIER);
    expect(resolveStatusPublishedAt('publish', null, NOW)).toBe(NOW);
    expect(resolveStatusPublishedAt('draft', EARLIER, NOW)).toBe(EARLIER);
    expect(resolveStatusPublishedAt('draft', null, NOW)).toBeNull();
  });
});
