import type { Metadata } from 'next';
import { NationalResources } from '@/components/news/NationalResources';
import { NewslettersCallout } from '@/components/news/NewslettersCallout';
import { NewsMasthead } from '@/components/news/NewsMasthead';
import { ActionAlertsSubscription } from '@/components/ui/ActionAlertsSubscription';
import { InteractivePostsList } from '@/components/ui/InteractivePostsList';
import { MeetingMaterials } from '@/components/ui/MeetingMaterials';
import { siteUrl } from '@/config/site';
import { withE2ENewsFixtures } from '@/lib/e2e-news-fixture';
import { env } from '@/lib/env';
import { pageMetadata } from '@/lib/metadata';
import { selectLatestNewsletter } from '@/lib/news-text';
import { getDataPoints, getNewsletters } from '@/lib/queries/civic';
import { getPublishedPosts } from '@/lib/queries/content';

export const metadata: Metadata = pageMetadata({
  title: 'News & Chapter Updates',
  description:
    'Read the latest chapter news, reports, and dispatches, then find meeting materials, bulletins, and ways to stay involved across Sacramento County.',
  path: '/news',
  feeds: { rss: siteUrl('/news/feed.xml'), json: siteUrl('/news/feed.json') },
});

export default async function NewsPage() {
  const [postsRows, dataPoints, newsletters] = await Promise.all([
    getPublishedPosts().catch(() => []),
    getDataPoints('news'),
    getNewsletters().catch(() => []),
  ]);

  const posts = withE2ENewsFixtures(postsRows, env.NEXT_E2E_BUILD === 'true');

  return (
    <div className="civic-page w-full min-h-screen bg-background pb-20 text-foreground pt-(--header-clearance)">
      <NewsMasthead />

      <div className="site-shell py-16 space-y-12">
        {/* News leads the page. Everything below is supporting chapter material. */}
        <InteractivePostsList initialPosts={posts} />

        {/* The archive lives on its own page; the newest real issue is the route to it. */}
        <NewslettersCallout latest={selectLatestNewsletter(newsletters)} />

        {/* Meeting Reviews, Minutes & Printable Handouts */}
        <MeetingMaterials />

        {/* Interactive Action Alerts Subscription */}
        <ActionAlertsSubscription initialData={dataPoints} />

        {/* National Indivisible Wire */}
        <NationalResources dataPoints={dataPoints} />
      </div>
    </div>
  );
}
