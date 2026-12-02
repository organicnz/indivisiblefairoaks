// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  compareCommunityPublishers,
  ICE_COMMUNITY_PUBLISHERS,
  isCommunityPublisherUrl,
} from '../../../supabase/functions/_shared/ice-community-publishers';
import { isFederalNewsroomUrl } from '../../../supabase/functions/_shared/ice-source-policy';

describe('curated ICE community publishers', () => {
  it('keeps ids, domains and feed URLs unique, on HTTPS, and non-federal', () => {
    const ids = ICE_COMMUNITY_PUBLISHERS.map(({ id }) => id);
    const domains = ICE_COMMUNITY_PUBLISHERS.flatMap(({ domains }) => domains);
    const urls = ICE_COMMUNITY_PUBLISHERS.map(({ url }) => url);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(domains).size).toBe(domains.length);
    expect(new Set(urls).size).toBe(urls.length);
    for (const publisher of ICE_COMMUNITY_PUBLISHERS) {
      expect(new URL(publisher.url).protocol).toBe('https:');
      expect(publisher.domains.length).toBeGreaterThan(0);
      expect(isFederalNewsroomUrl(publisher.url)).toBe(false);
    }
  });

  it('includes the regional publishers added for the Midwest, Southeast, Texas and the border', () => {
    const labels = ICE_COMMUNITY_PUBLISHERS.map(({ label }) => label);
    expect(labels).toEqual(
      expect.arrayContaining([
        'CapRadio',
        'Documented',
        'Mission Local',
        'Immigrant Defense Project',
        'Borderless Magazine',
        'Enlace Latino NC',
        'El Paso Matters',
        'The Border Chronicle',
      ])
    );
  });

  it('adds statewide and immigrant newsrooms for the regions without a curated outlet', () => {
    const labels = ICE_COMMUNITY_PUBLISHERS.map(({ label }) => label);
    expect(labels).toEqual(
      expect.arrayContaining([
        'The Texas Tribune',
        'Arizona Mirror',
        'Nevada Current',
        'Colorado Newsline',
        'Minnesota Reformer',
        'Georgia Recorder',
        'Florida Phoenix',
        'New Jersey Monitor',
        'Feet in 2 Worlds',
      ])
    );
  });

  it('matches publisher subdomains and sorts community URLs ahead of other outlets', () => {
    expect(isCommunityPublisherUrl('https://www.documentedny.com/report')).toBe(true);
    expect(isCommunityPublisherUrl('https://sub.missionlocal.org/report')).toBe(true);
    expect(isCommunityPublisherUrl('https://documentedny.com.example/report')).toBe(false);

    const urls = [
      'https://example.com/national',
      'https://capradio.org/local',
      'https://example.com/other',
    ];
    expect(urls.sort(compareCommunityPublishers)).toEqual([
      'https://capradio.org/local',
      'https://example.com/national',
      'https://example.com/other',
    ]);
  });
});
