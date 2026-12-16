import type { PublishedPostSummary } from '@/lib/queries/content';
import { StoryCard } from './StoryCard';

type LeadStoryProps = {
  post: PublishedPostSummary;
  isAdmin: boolean;
  searchQuery?: string;
};

export function LeadStory({ post, isAdmin, searchQuery }: LeadStoryProps) {
  return <StoryCard post={post} isAdmin={isAdmin} searchQuery={searchQuery} variant="lead" />;
}
