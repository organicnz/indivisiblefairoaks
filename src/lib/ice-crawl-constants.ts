/**
 * The nationwide discovery lane is stored as a disabled federal-URL sentinel.
 * Its URL is the identity `getOrCreateDiscoverySource` uses, so the cleanup
 * must preserve it even though it matches the federal-domain policy.
 */
export const DISCOVERY_SOURCE_URL = 'https://www.ice.gov/';
export const DISCOVERY_SOURCE_LABEL = 'Nationwide web discovery';
