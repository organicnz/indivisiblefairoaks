import { Suspense } from 'react';
import { ContentList } from '@/components/admin/content/ContentList';
import { parseContentListParams } from '@/components/admin/content/content-list-params';
import { getContentList } from '@/lib/actions/content';
import { requireAdminPage } from '@/lib/admin-auth';

export const instant = false;

const PAGE_SIZE = 25;

export async function generateMetadata() {
  return {
    title: 'Pages & Posts — Admin · Indivisible Fair Oaks',
    description:
      'Create, edit and publish the pages, posts and action items on the Indivisible Fair Oaks–Carmichael site.',
    robots: { index: false, follow: false },
  };
}

export default async function AdminContentPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    type?: string;
    q?: string;
    page?: string;
    hide?: string;
  }>;
}) {
  await requireAdminPage();
  const { status, type, query, page, hideUnreachable } = parseContentListParams(await searchParams);

  const { rows, totalCount, hiddenCount } = await getContentList({
    status,
    type,
    query,
    page,
    pageSize: PAGE_SIZE,
    hideUnreachable,
  });

  return (
    // useSearchParams needs a Suspense boundary under Cache Components.
    <Suspense
      fallback={<div className="py-16 text-center text-sm text-muted-foreground">Loading…</div>}
    >
      <ContentList
        initialRows={rows}
        initialTotal={totalCount}
        initialPage={page}
        pageSize={PAGE_SIZE}
        hideUnreachable={hideUnreachable}
        hiddenCount={hiddenCount}
      />
    </Suspense>
  );
}
