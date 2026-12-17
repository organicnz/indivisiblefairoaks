'use client';

import { useEffect, useMemo, useState } from 'react';
import { useEditContext } from '@/components/layout/useEditContext';
import { NewsArchiveResults } from '@/components/news/NewsArchiveResults';
import { NewsFeedHeader } from '@/components/ui/NewsFeedHeader';
import { NewsLoadMore } from '@/components/ui/NewsLoadMore';
import { useNewsSearch } from '@/hooks/useNewsSearch';
import { searchNewsPosts } from '@/lib/news-text';
import type { PublishedPostSummary } from '@/lib/queries/content';

interface InteractivePostsListProps {
  initialPosts: PublishedPostSummary[];
}

/** The lead story plus ten cards: the same first screen `/news` used to fetch. */
const INITIAL_VISIBLE_POSTS = 11;

export function InteractivePostsList({ initialPosts }: InteractivePostsListProps) {
  const { isAdmin } = useEditContext('/news');
  const { searchQuery, setSearchQuery, effectiveQuery, searching, clearSearch } = useNewsSearch(
    '',
    { urlParam: 'q' }
  );
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_POSTS);
  const filteredPosts = useMemo(
    () => searchNewsPosts(initialPosts, effectiveQuery),
    [effectiveQuery, initialPosts]
  );
  // Search is archive-wide and must not be cropped by the browse limit.
  const visiblePosts = searching ? filteredPosts : filteredPosts.slice(0, visibleCount);
  const hasOlderPosts = !searching && visibleCount < filteredPosts.length;

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_POSTS);
  }, [initialPosts]);

  return (
    <section aria-labelledby="latest-news-heading">
      <NewsFeedHeader
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        isAdmin={isAdmin}
      />

      <NewsArchiveResults
        posts={visiblePosts}
        query={effectiveQuery}
        searching={searching}
        isAdmin={isAdmin}
        onClearSearch={clearSearch}
      />

      {!searching && filteredPosts.length > INITIAL_VISIBLE_POSTS ? (
        <NewsLoadMore
          visibleCount={visiblePosts.length}
          totalCount={filteredPosts.length}
          hasOlderPosts={hasOlderPosts}
          onLoadMore={() => setVisibleCount((count) => count + INITIAL_VISIBLE_POSTS)}
        />
      ) : null}
    </section>
  );
}
