'use client';

import { AlertCircle } from 'lucide-react';
import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useImageDimensionsProbe } from '@/components/editor/blocks/use-image-dimensions-probe';
import { useImageUpload } from '@/components/editor/blocks/use-image-upload';
import {
  type MediaLibraryAsset,
  MediaSelectionControl,
} from '@/components/media/MediaSelectionControl';
import { deleteContentImage } from '@/lib/actions/content';

interface Props {
  value: string;
  /**
   * `dimensions` carries the intrinsic size, so the block can emit `width` /
   * `height` and the browser can reserve the image's box before the bytes
   * arrive.
   *
   * It is optional because the hero field has no use for it — it renders in a
   * fixed 16/9 frame — and because a URL that cannot be measured yields `null`
   * for both, which is "unknown", not "zero".
   */
  onChange: (url: string, dimensions?: { width: number | null; height: number | null }) => void;
  label: string;
  hint?: string;
  /** Rendered small by default; the featured image wants a bigger frame. */
  aspect?: 'thumb' | 'wide';
}

/**
 * Image input for the content editor: drop, paste, upload or pick from storage.
 *
 * The editor previously accepted a URL only, which made adding a photo of
 * something that happened yesterday a three-step detour through an external
 * host — the single biggest reason a "visual" editor feels like a text box.
 *
 * Uploads land in the site's public `media` bucket and come back as an
 * absolute URL with their server-measured size. The rule and the transaction
 * live in `@/lib/content-image` and `useImageUpload`; the trigger markup and
 * the library come from `MediaSelectionControl`, shared with the visual
 * composer's image inspector, so the two cannot accept different files, offer
 * different sources or describe a refusal differently.
 */
export function ContentImageInput({ value, onChange, label, hint, aspect = 'thumb' }: Props) {
  const [dragging, setDragging] = useState(false);
  const urlInputRef = useRef<HTMLInputElement>(null);

  // A pick into an empty field happens after the wide trigger unmounts. The
  // click that started it lived on that trigger, so without moving focus the
  // browser drops it to `body` — a keyboard user loses their place exactly when
  // the image arrives. The URL input is the field's stable continuation, so it
  // takes focus once the value is committed. A replacement of an existing image
  // does not move focus: the author is already where they meant to be.
  const valueRef = useRef(value);
  valueRef.current = value;
  const focusAfterSelectRef = useRef(false);

  const selectImage = useCallback(
    (url: string, dimensions?: { width: number | null; height: number | null }) => {
      if (!valueRef.current) focusAfterSelectRef.current = true;
      onChange(url, dimensions);
    },
    [onChange]
  );

  useEffect(() => {
    if (!focusAfterSelectRef.current || !value) return;
    focusAfterSelectRef.current = false;
    urlInputRef.current?.focus();
  }, [value]);

  // The dimensions ride along with the URL, so the block gets them in the same
  // update that sets `src` and undo treats the pair as one step.
  const { busy, error, upload } = useImageUpload(({ url, width, height }) =>
    selectImage(url, { width, height })
  );

  const applyLibraryAsset = useCallback(
    (asset: MediaLibraryAsset) =>
      selectImage(asset.url, { width: asset.width, height: asset.height }),
    [selectImage]
  );

  // One prop set for the control's two placements; only the layout differs.
  const selection = { busy, onFile: upload, onAsset: applyLibraryAsset };

  // Paste-to-upload. An author who screenshots something and hits Cmd+V
  // expects the image to appear, not to be inserted as a filename.
  const onPaste = useCallback(
    (event: React.ClipboardEvent) => {
      const file = [...event.clipboardData.files].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      event.preventDefault();
      void upload(file);
    },
    [upload]
  );

  // Typed URLs are measured by the same hook the visual composer's image
  // inspector uses, so both presentations write the same `width` / `height`
  // metadata from the same rule. Uploaded and library files skip it: the
  // server already measured those from the bytes it wrote.
  useImageDimensionsProbe(value, onChange);

  const remove = useCallback(async () => {
    const previous = value;
    onChange('');
    if (!previous) return;
    // Fire and forget: the reference is already gone from the document, and a
    // failed cleanup must not block the author from removing the image. The
    // server refuses to delete a file that anything still points at, and the
    // two reasons it says no mean different things to the author.
    try {
      const { deleted, retained } = await deleteContentImage(previous);
      if (deleted) return;
      toast.info(
        retained === 'referenced'
          ? 'Removed from the page. The file is still used elsewhere, so it was kept.'
          : 'Removed from the page; the stored file was left in place.'
      );
    } catch {
      toast.info('Removed from the page; the stored file was left in place.');
    }
  }, [onChange, value]);

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>

      <section
        aria-label={`${label} upload area`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) void upload(file);
        }}
        onPaste={onPaste}
        className={`rounded-xl border-2 border-dashed p-3 transition-colors ${
          dragging ? 'border-primary bg-blue-50' : 'border-border bg-surface-muted'
        }`}
      >
        {value ? (
          <div className="flex items-start gap-3">
            <Image
              src={value}
              alt=""
              width={aspect === 'thumb' ? 96 : 320}
              height={aspect === 'thumb' ? 96 : 180}
              unoptimized
              className={`shrink-0 rounded-lg bg-surface-muted object-cover ${
                aspect === 'thumb' ? 'h-16 w-16' : 'h-28 w-48'
              }`}
            />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="truncate text-xs text-muted-foreground">{value}</p>
              <button
                type="button"
                onClick={remove}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-rose-50 hover:text-accent-red focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
              >
                Remove
              </button>
            </div>
          </div>
        ) : (
          <MediaSelectionControl
            {...selection}
            variant="inline-wide"
            uploadLabel="Drop an image, paste, or click to choose"
            libraryLabel="Storage"
            hint={hint}
          />
        )}
      </section>

      {/* A URL is still valid input — plenty of the chapter's photography
          already lives somewhere else — so this is a real alternative, not a
          fallback hidden behind a disclosure. When an image is already set the
          same control sits here to replace it or pick another library asset. */}
      <div className="flex items-center gap-2">
        <input
          ref={urlInputRef}
          type="url"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="…or paste a full image URL"
          aria-label={`${label} URL`}
          className="flex-1 rounded-lg border border-border px-3 py-2 text-xs focus-visible:ring-2 focus-visible:ring-primary"
        />
        {value && (
          <MediaSelectionControl
            {...selection}
            variant="inline"
            uploadLabel="Replace"
            libraryLabel="Storage"
          />
        )}
      </div>

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs font-medium text-accent-red">
          <AlertCircle size={13} className="mt-px shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
