'use client';

import { useEffect, useState } from 'react';
import { previewCRMBroadcast } from '@/lib/actions/crm';

/**
 * The message preview is the message, not an illustration of it: rendered by
 * the same builder the sender uses and shown in a sandboxed iframe, so what the
 * author approves is what lands in the inbox. A failed preview says so rather
 * than asking the author to add a subject that is already there.
 */
export function useBroadcastPreview(subject: string, body: string) {
  const [previewMode, setPreviewMode] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    if (!previewMode) {
      setPreviewHtml(null);
      setPreviewFailed(false);
      return;
    }
    let active = true;
    const load = async () => {
      setPreviewLoading(true);
      try {
        const result = await previewCRMBroadcast({ subject, body });
        if (active) {
          setPreviewHtml(result.html);
          setPreviewFailed(false);
        }
      } catch {
        if (active) {
          setPreviewHtml(null);
          setPreviewFailed(true);
        }
      } finally {
        if (active) setPreviewLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [body, previewMode, subject]);

  return {
    previewMode,
    setPreviewMode,
    previewHtml,
    previewLoading,
    previewFailed,
  };
}
