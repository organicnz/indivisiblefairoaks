'use client';

import { FolderOpen, ImagePlus, Loader2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CRMMediaLibraryModal } from '@/components/admin/crm/composer/CRMMediaLibraryModal';
import { probeRemoteImageSize } from '@/components/editor/blocks/use-image-dimensions-probe';
import { CONTENT_IMAGE_ACCEPT } from '@/lib/content-image';

export interface MediaLibraryAsset {
  url: string;
  width: number | null;
  height: number | null;
}

export interface MediaSelectionControlProps {
  /** A file the author just chose. The surface owns validation and the write. */
  onFile: (file: File) => void;
  /** An asset that already exists in the media library. */
  onAsset: (asset: MediaLibraryAsset) => void;
  /**
   * Fired before the library opens, so a caller can scope the pick to the block
   * that started the interaction rather than whichever block is selected when
   * the pick arrives.
   */
  onLibraryOpen?: () => void;
  uploadLabel: string;
  libraryLabel?: string;
  busy?: boolean;
  hint?: string;
  variant?: 'inline' | 'inline-wide' | 'studio';
}

const UPLOAD_CLASS = {
  inline:
    'inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60',
  'inline-wide':
    'flex w-full flex-col items-center gap-1.5 rounded-lg py-5 text-center focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60',
  studio:
    'inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 transition-colors hover:border-accent-gold/40 hover:text-white focus-visible:ring-2 focus-visible:ring-accent-gold disabled:opacity-60',
} as const;

const LIBRARY_CLASS = {
  inline:
    'inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface-card px-3 py-2 text-xs font-bold text-foreground shadow-2xs transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-primary',
  'inline-wide':
    'inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-card px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-primary',
  studio:
    'inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-slate-300 transition-colors hover:border-accent-gold/40 hover:text-white focus-visible:ring-2 focus-visible:ring-accent-gold',
} as const;

/**
 * The one media-selection control: upload a file, or pick an existing asset.
 *
 * The inline content field and the visual composer's image inspector used to
 * own separate triggers and separate library wiring, which is how the composer
 * ended up unable to reach the library at all while the inline field could.
 * Both now render this control, so the hidden file input, the value reset and
 * the modal contract exist once.
 *
 * A library listing does not carry an image's intrinsic size, so a pick without
 * one is measured once before it is handed on. That makes the width and height
 * a block receives the same kind of value whether it came from an upload, the
 * catalogue or a probe — and keeps a picked image from shifting the page it is
 * placed on.
 */
export function MediaSelectionControl({
  onFile,
  onAsset,
  onLibraryOpen,
  uploadLabel,
  libraryLabel = 'Storage',
  busy = false,
  hint,
  variant = 'inline',
}: MediaSelectionControlProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const isWide = variant === 'inline-wide';
  const isStudio = variant === 'studio';
  const label = busy ? 'Uploading…' : uploadLabel;

  // A library pick may be measured before it is written. If the control is
  // gone by then — the composer unmounts an inspector when another block is
  // selected — the result must not be delivered at all.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyLibraryAsset = async (media: {
    url: string;
    width?: number | null;
    height?: number | null;
  }) => {
    setLibraryOpen(false);
    const dimensions =
      media.width != null && media.height != null
        ? { width: media.width, height: media.height }
        : await probeRemoteImageSize(media.url);
    if (!mountedRef.current) return;
    onAsset({
      url: media.url,
      width: dimensions?.width ?? null,
      height: dimensions?.height ?? null,
    });
  };

  return (
    <div
      className={
        isWide ? 'flex w-full flex-col items-center gap-2' : 'flex flex-wrap items-center gap-2'
      }
    >
      <button
        type="button"
        data-testid="block-image-upload"
        aria-busy={busy}
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className={UPLOAD_CLASS[variant]}
      >
        {busy ? (
          <Loader2
            size={isWide ? 20 : isStudio ? 12 : 13}
            className={`animate-spin ${isWide ? 'text-primary dark:text-primary-on-dark' : ''}`}
            aria-hidden="true"
          />
        ) : isWide ? (
          <ImagePlus size={20} className="text-muted-foreground" aria-hidden="true" />
        ) : (
          <Upload size={isStudio ? 12 : 13} aria-hidden="true" />
        )}
        <span className={isWide ? 'text-xs font-semibold text-muted-foreground' : undefined}>
          {label}
        </span>
        {isWide && hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
      </button>

      <button
        type="button"
        data-testid="block-image-library"
        onClick={() => {
          onLibraryOpen?.();
          setLibraryOpen(true);
        }}
        className={LIBRARY_CLASS[variant]}
        title="Browse the media library"
      >
        <FolderOpen
          size={13}
          className={isStudio ? undefined : 'text-primary dark:text-primary-on-dark'}
          aria-hidden="true"
        />
        <span>{libraryLabel}</span>
      </button>

      {isStudio && hint && <span className="text-[10px] text-slate-400">{hint}</span>}

      <input
        ref={inputRef}
        type="file"
        accept={CONTENT_IMAGE_ACCEPT}
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          // Reset so re-picking the same file fires onChange again.
          event.target.value = '';
        }}
      />

      {libraryOpen && (
        <CRMMediaLibraryModal
          isOpen
          onClose={() => setLibraryOpen(false)}
          initialFolder="content"
          onSelectMedia={(media) => {
            void applyLibraryAsset(media);
          }}
        />
      )}
    </div>
  );
}
