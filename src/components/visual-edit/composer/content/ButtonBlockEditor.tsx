'use client';

import { ButtonBlockFields } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';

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

export function ButtonBlockEditor({
  currentBlock,
  setCurrentBlock,
  buttonLabelId = 'button-label-input',
  buttonHrefId = 'button-href-input',
}: ButtonBlockEditorProps) {
  return (
    <div className="space-y-3">
      <ButtonBlockFields
        surface="inspector"
        label={currentBlock.label}
        href={currentBlock.href}
        labelId={buttonLabelId}
        hrefId={buttonHrefId}
        onLabelChange={(label) => setCurrentBlock({ ...currentBlock, label })}
        onHrefChange={(href) => setCurrentBlock({ ...currentBlock, href })}
      >
        {/* 1-Click Civic Destination Shortcuts. These are a composer preset,
            not a second set of button fields. */}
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
      </ButtonBlockFields>
    </div>
  );
}
