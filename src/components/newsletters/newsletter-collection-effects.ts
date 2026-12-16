import { toast } from 'sonner';
import { deleteCivicNewsletter } from '@/lib/actions/civic';
import type { NewsletterCollectionEffects } from './newsletter-collection';

/**
 * The default runtime adapter for the bulletin collection effects port.
 *
 * This is the only module in the bulletin collection path that binds the
 * collection policy to the server delete action and Sonner toasts. The hook
 * receives this adapter by default and accepts an injected effects object in
 * tests or another transport; the pure collection module stays free of both
 * dependencies. It does not authorize, persist, render, navigate, filter or
 * own the editor dialog lifecycle.
 */
export const newsletterCollectionEffects: NewsletterCollectionEffects = {
  deleteNewsletter: deleteCivicNewsletter,
  notify: {
    success: (message) => toast.success(message),
    error: (message) => toast.error(message),
  },
};
