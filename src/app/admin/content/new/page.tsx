import { ContentEditor } from '@/components/admin/content/ContentEditorClient';
import { requireAdminPage } from '@/lib/admin-auth';
import { CONTENT_TYPES, type ContentType } from '@/lib/content';
import { contentTypeModule } from '@/lib/content-types';
import { env } from '@/lib/env';

export const instant = false;

interface AdminContentNewPageProps {
  searchParams?: Promise<{ type?: string }>;
}

export async function generateMetadata({ searchParams }: AdminContentNewPageProps) {
  const params = await searchParams;
  // The type module owns the noun. Comparing against `'post'` here made a new
  // action item and a new event both announce themselves as "New Page", and a
  // badge label would disagree with the editor's own "Action item".
  const typeModule = contentTypeModule(params?.type);
  const noun = typeModule.singular;
  return {
    title: `New ${noun.charAt(0).toUpperCase()}${noun.slice(1)} — Admin · Indivisible Fair Oaks`,
    description: `Write and publish a new ${typeModule.singular}.`,
    robots: { index: false, follow: false },
  };
}

export default async function AdminContentNewPage({ searchParams }: AdminContentNewPageProps) {
  await requireAdminPage();
  const params = await searchParams;
  const requestedType = params?.type as ContentType | undefined;
  const initialType: ContentType =
    requestedType && CONTENT_TYPES.includes(requestedType) ? requestedType : 'page';

  return (
    <ContentEditor
      siteHost={new URL(env.NEXT_PUBLIC_SITE_URL).host}
      initial={{
        title: '',
        slug: '',
        excerpt: null,
        publishedAt: null,
        metadata: null,
        // A new page starts as a draft. Creating something live by accident is
        // much harder to undo than promoting a draft afterwards.
        type: initialType,
        status: 'draft',
        body: null,
        featuredImage: null,
      }}
    />
  );
}
