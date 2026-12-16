'use client';

import { useCallback, useRef, useState } from 'react';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';

export interface NewsletterEditorDialog {
  isOpen: boolean;
  editingNewsletter: CivicNewsletterRecord | null;
  openCreate: () => void;
  openEdit: (newsletter: CivicNewsletterRecord) => void;
  close: () => void;
}

/**
 * The one open/edit/close lifecycle for the bulletin editor modal.
 *
 * The public archive and the admin bulletin manager both mount the same
 * `CivicNewsletterEditorModal`. Each used to keep its own open flag, editing
 * record and opener ref; that is how one surface can lose focus return after a
 * close while the other keeps it. The hook records the control that launched
 * the modal, opens either a blank create or an existing row, and returns focus
 * after Radix unmounts the controlled dialog.
 */
export function useNewsletterEditorDialog(): NewsletterEditorDialog {
  const [isOpen, setIsOpen] = useState(false);
  const [editingNewsletter, setEditingNewsletter] = useState<CivicNewsletterRecord | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const rememberOpener = useCallback(() => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, []);

  const openCreate = useCallback(() => {
    rememberOpener();
    setEditingNewsletter(null);
    setIsOpen(true);
  }, [rememberOpener]);

  const openEdit = useCallback(
    (newsletter: CivicNewsletterRecord) => {
      rememberOpener();
      setEditingNewsletter(newsletter);
      setIsOpen(true);
    },
    [rememberOpener]
  );

  const close = useCallback(() => {
    setIsOpen(false);
    // The editor is controlled from a button outside Radix's trigger tree, so
    // the dialog cannot restore focus itself. Return it after the dialog has
    // unmounted; a disconnected opener (for example after a row was deleted)
    // is ignored.
    requestAnimationFrame(() => {
      const opener = openerRef.current;
      if (opener?.isConnected) opener.focus();
    });
  }, []);

  return { isOpen, editingNewsletter, openCreate, openEdit, close };
}
