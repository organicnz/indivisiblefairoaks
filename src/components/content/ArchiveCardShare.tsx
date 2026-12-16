import { ShareLinkButton } from '@/components/content/ShareLinkButton';
import { siteUrl } from '@/config/site';

/**
 * The one share action for public archive cards.
 *
 * Card footers already know the public path used by their CTA link. This
 * wrapper converts that path through the shared `siteUrl()` helper and renders
 * `ShareLinkButton`, so the news and bulletin archives cannot drift on URL
 * building, placement or share behaviour. Draft previews do not pass a public
 * path and therefore render no share control.
 */
export function ArchiveCardShare({ href, title }: { href: string; title: string }) {
  return <ShareLinkButton url={siteUrl(href)} title={title} />;
}
