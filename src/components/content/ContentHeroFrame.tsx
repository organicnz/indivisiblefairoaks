import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type ContentHeroFrameProps = {
  children: ReactNode;
  /**
   * The public page keeps its bordered reading frame; the editor preview keeps
   * the softer card frame that sits inside its dialog. The reserved 16:9 box
   * is the same, so a hero cannot shift between the draft and the live page.
   */
  variant?: 'page' | 'preview';
};

/** The one 16:9 frame for an authored article hero. */
export function ContentHeroFrame({ children, variant = 'page' }: ContentHeroFrameProps) {
  return (
    <div
      className={cn(
        'mb-12 aspect-[16/9] w-full overflow-hidden',
        variant === 'page'
          ? 'relative border border-border bg-surface-muted'
          : 'rounded-3xl bg-surface-muted shadow-lg'
      )}
    >
      {children}
    </div>
  );
}
