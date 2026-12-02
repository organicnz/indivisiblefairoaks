export const ICE_COMMUNITY_PUBLISHERS = [
  {
    id: 'capradio',
    label: 'CapRadio',
    url: 'https://feeds.feedburner.com/CapitalPublicRadioLatestNewsRSS',
    domains: ['capradio.org'],
  },
  {
    id: 'documented',
    label: 'Documented',
    url: 'https://documentedny.com/feed/',
    domains: ['documentedny.com'],
  },
  {
    id: 'mission-local',
    label: 'Mission Local',
    url: 'https://missionlocal.org/feed/',
    domains: ['missionlocal.org'],
  },
  {
    id: 'immigrant-defense-project',
    label: 'Immigrant Defense Project',
    url: 'https://www.immigrantdefenseproject.org/feed/',
    domains: ['immigrantdefenseproject.org'],
  },
  {
    id: 'borderless-magazine',
    label: 'Borderless Magazine',
    url: 'https://borderlessmag.org/feed/',
    domains: ['borderlessmag.org'],
  },
  {
    id: 'enlace-latino-nc',
    label: 'Enlace Latino NC',
    url: 'https://enlacelatinonc.org/feed/',
    domains: ['enlacelatinonc.org'],
  },
  {
    id: 'el-paso-matters',
    label: 'El Paso Matters',
    url: 'https://elpasomatters.org/feed/',
    domains: ['elpasomatters.org'],
  },
  {
    id: 'border-chronicle',
    label: 'The Border Chronicle',
    url: 'https://theborderchronicle.com/feed/',
    domains: ['theborderchronicle.com'],
  },
] as const;

const COMMUNITY_DOMAINS = ICE_COMMUNITY_PUBLISHERS.flatMap(({ domains }) => domains);

export function isCommunityPublisherUrl(url: string) {
  try {
    const host = new URL(url).hostname.replace(/\.$/, '');
    return COMMUNITY_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function compareCommunityPublishers(left: string, right: string) {
  return Number(isCommunityPublisherUrl(right)) - Number(isCommunityPublisherUrl(left));
}
