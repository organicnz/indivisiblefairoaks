'use client';

import {
  type BlockTemplate,
  ROW_TEMPLATES,
} from '@/components/visual-edit/block-library-templates';

/**
 * The admin document editor's row starters.
 *
 * The list comes from the same registry the element library renders, and
 * `BlockEditor` materializes each one through `materializeTemplate`; this
 * component only draws the buttons.
 */
export function RowStarterButtons({ onInsert }: { onInsert: (template: BlockTemplate) => void }) {
  return (
    <>
      {ROW_TEMPLATES.map((template) => {
        const Icon = template.icon;
        return (
          <button
            key={template.id}
            type="button"
            onClick={() => onInsert(template)}
            className="inline-flex items-center gap-2 rounded-xl border border-dashed border-border px-4 py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span aria-hidden="true">
              <Icon size={16} />
            </span>
            {template.title}
          </button>
        );
      })}
    </>
  );
}
