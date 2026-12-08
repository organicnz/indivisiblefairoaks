// @vitest-environment node
import type { ElementType, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { renderedDataPointNames } = vi.hoisted(() => ({
  renderedDataPointNames: [] as string[],
}));

vi.mock('@/components/cms/CopyRegion', () => ({
  CopyRegion: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/home/HeroPhotoFrame', () => ({
  HeroPhotoFrame: () => null,
}));

vi.mock('@/components/ui/DataPoint', () => ({
  DataPoint: ({
    name,
    as: Component = 'span',
    children,
    initialData,
    ...props
  }: {
    name: string;
    as?: ElementType;
    children?: ReactNode;
    initialData?: Record<string, string>;
  }) => {
    renderedDataPointNames.push(name);
    return (
      <Component data-data-point={name} {...props}>
        {initialData?.[name] ?? children}
      </Component>
    );
  },
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children?: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { HomeHero } from '@/components/home/HomeHero';

const RETIRED_KEYS = ['home.impact.postcards', 'home.impact.postcards_label'];
const KEPT_KEYS = [
  'home.impact.neighbors',
  'home.impact.neighbors_label',
  'home.impact.funding',
  'home.impact.funding_label',
  'home.impact.districts',
  'home.impact.districts_label',
];

describe('HomeHero location stamp', () => {
  it('does not render the retired hero location stamp', () => {
    renderedDataPointNames.length = 0;
    const html = renderToStaticMarkup(
      <HomeHero
        photos={[]}
        dataPoints={{ 'home.hero.location_stamp': 'Fair Oaks · Carmichael, CA' }}
      />
    );

    expect(renderedDataPointNames).not.toContain('home.hero.location_stamp');
    expect(html).not.toContain('Fair Oaks · Carmichael, CA');
  });
});

describe('HomeHero impact metrics', () => {
  it('does not request the retired postcard keys even when their CMS values exist', () => {
    renderedDataPointNames.length = 0;
    const dataPoints = {
      'home.impact.neighbors': '500+',
      'home.impact.neighbors_label': 'Active Neighbors',
      'home.impact.postcards': '4,200+',
      'home.impact.postcards_label': 'Postcards Written',
      'home.impact.funding': '100%',
      'home.impact.funding_label': 'Grassroots Funded',
      'home.impact.districts': 'CA-03 / 06',
      'home.impact.districts_label': 'Congressional Districts',
    };

    const html = renderToStaticMarkup(<HomeHero photos={[]} dataPoints={dataPoints} />);

    for (const retired of RETIRED_KEYS) {
      expect(renderedDataPointNames).not.toContain(retired);
    }
    expect(renderedDataPointNames).toEqual(expect.arrayContaining(KEPT_KEYS));

    for (const retired of ['4,200+', 'Postcards Written', ...RETIRED_KEYS]) {
      expect(html).not.toContain(retired);
    }

    for (const kept of ['500+', 'Active Neighbors', '100%', 'Grassroots Funded', 'CA-03 / 06']) {
      expect(html).toContain(kept);
    }

    expect(html).toContain('sm:grid-cols-3');
    expect(html).not.toContain('sm:grid-cols-4');
  });
});
