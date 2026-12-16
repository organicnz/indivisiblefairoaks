import type { PublishedPostSummary } from '@/lib/queries/content';
import { StoryCard } from './StoryCard';

type PostCardProps = {
  post: PublishedPostSummary;
  isAdmin: boolean;
  searchQuery?: string;
};

export function PostCard({ post, isAdmin, searchQuery }: PostCardProps) {
  return <StoryCard post={post} isAdmin={isAdmin} searchQuery={searchQuery} variant="card" />;
}
