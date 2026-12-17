import type { CRMContact, CRMContactStatus } from '@/types/unified';

export interface CrmContactSaveOverrides {
  status: CRMContactStatus;
  tags: string[];
}

/**
 * Build the full-row payload shared by the contact status and tag mutations.
 *
 * Owns the field selection, the nullable district fallback and the overrides
 * for status and tags. The caller supplies the contact, the next status and
 * the next tags; the helper does not call the action, authorize, persist,
 * present toasts or decide state updates.
 */
export function buildCrmContactSavePayload(
  contact: CRMContact,
  { status, tags }: CrmContactSaveOverrides
) {
  return {
    id: contact.id,
    email: contact.email,
    first_name: contact.first_name,
    last_name: contact.last_name,
    phone: contact.phone,
    address: contact.address,
    city: contact.city,
    zip_code: contact.zip_code,
    district: contact.district ?? undefined,
    notes: contact.notes,
    tags,
    status,
    updated_at: contact.updated_at,
  };
}
