'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { uploadContentImage } from '@/lib/actions/content';
import { contentImageFileError } from '@/lib/content-image';

export interface UploadedContentImage {
  url: string;
  width: number | null;
  height: number | null;
}

export interface ImageUploadController {
  /** True while the bytes are in flight; every trigger should be disabled. */
  busy: boolean;
  /** The last refusal or failure, in the author's words. */
  error: string | null;
  upload: (file: File) => Promise<void>;
}

/**
 * Upload one image through the shared rules, for every authoring surface.
 *
 * The inline image field and the visual composer's image inspector are two
 * presentations of the same transaction: validate here, upload there, then
 * write the URL and the server-measured dimensions into the block as one
 * update. Keeping the controller shared is what stops the composer from being
 * the surface where an image can only be referenced by URL.
 *
 * `onUploaded` is read through a ref so an inline arrow does not re-create
 * `upload` on every render, and so a callback that captured a block the
 * inspector has since replaced cannot write a stale block when the upload
 * finishes.
 */
export function useImageUpload(
  onUploaded: (image: UploadedContentImage) => void
): ImageUploadController {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;

  // The composer keys one inspector per block, so switching blocks unmounts
  // this instance while its upload may still be in flight. Writing the result
  // afterwards would put the old block's image on the newly selected block;
  // the upload itself still lands in storage, which is the harmless half.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const upload = useCallback(async (file: File) => {
    const invalid = contentImageFileError(file);
    if (invalid) {
      setError(invalid);
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      // The server measures the image from the bytes it just wrote, so the
      // dimensions arrive with the URL rather than being reported by the
      // browser afterwards. They are what the serializer emits as `width` /
      // `height`, and they cannot be wrong the way a browser report or an
      // author's typed number can.
      const uploaded = await uploadContentImage(formData);
      if (mountedRef.current) {
        onUploadedRef.current(uploaded);
        toast.success('Image uploaded');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed';
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, error, upload };
}
