'use client';

import {
  BLOCK_TEXT_FIELD_SPECS,
  buttonHrefWarning,
} from '@/components/editor/blocks/block-field-specs';
import type { Block } from '@/lib/blocks';
import { StudioInput } from '../ui';

export interface ButtonBlockEditorProps {
  currentBlock: Extract<Block, { type: 'button' }>;
  setCurrentBlock: (block: Block) => void;
  buttonLabelId?: string;
  buttonHrefId?: string;
}

const QUICK_CIVIC_ROUTES = [
  { label: 'Events Calendar', href: '/events' },
  { label: 'Donate to Cause', href: '/donate' },
  { label: 'Contact Organizers', href: '/contact' },
  { label: 'Voter Information', href: '/voter-info' },
  { label: 'About Indivisible', href: '/about' },
  { label: 'News & Updates', href: '/news' },
] as const;

const labelSpec = BLOCK_TEXT_FIELD_SPECS['button-label'];
const hrefSpec = BLOCK_TEXT_FIELD_SPECS['button-destination'];

export function ButtonBlockEditor({
  currentBlock,
  setCurrentBlock,
  buttonLabelId = 'button-label-input',
  buttonHrefId = 'button-href-input',
}: ButtonBlockEditorProps) {
  const hrefWarning = buttonHrefWarning(currentBlock.href);

  return (
    <div className="space-y-3">
      <StudioInput
        id={buttonLabelId}
        label={labelSpec.inspectorLabel}
        value={currentBlock.label}
        onChange={(val) => setCurrentBlock({ ...currentBlock, label: val })}
      />
      <StudioInput
        id={buttonHrefId}
        label={hrefSpec.inspectorLabel}
        value={currentBlock.href}
        onChange={(val) => setCurrentBlock({ ...currentBlock, href: val })}
        placeholder={hrefSpec.inspectorPlaceholder}
      />

      {/* The same publish-time link rule as the inline editor. Without this the
          composer happily kept a destination the sanitizer removes on publish. */}
      {hrefWarning && (
        <p
          role="alert"
          data-testid="block-link-warning"
          className="text-[11px] font-medium text-accent-red"
        >
          {hrefWarning}
        </p>
      )}

      {/* 1-Click Civic Destination Shortcuts */}
      <div className="space-y-1.5 pt-1">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Quick Destination Links
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {QUICK_CIVIC_ROUTES.map((route) => (
            <button
              key={route.href}
              type="button"
              onClick={() => setCurrentBlock({ ...currentBlock, href: route.href })}
              className={`rounded-lg border px-2 py-1 text-left text-[11px] font-medium transition-colors ${
                currentBlock.href === route.href
                  ? 'border-accent-gold/50 bg-accent-gold/20 text-accent-gold'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:border-white/20'
              }`}
            >
              {route.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
