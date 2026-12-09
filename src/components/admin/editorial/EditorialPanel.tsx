import type { ReactNode } from 'react';

/**
 * The card used by every authoring panel.
 *
 * The content editor and the newsletter editor previously spelled the same
 * border, radius, background and shadow classes independently. One primitive
 * keeps the two surfaces visibly one workspace and makes a future editor panel
 * a composition rather than a copy.
 */
export function EditorialPanel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-border bg-surface-card p-5 shadow-xs ${className}`.trim()}
    >
      {children}
    </div>
  );
}

export function EditorialPanelHeading({
  children,
  aside,
}: {
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{children}</p>
      {aside ? <p className="text-xs text-muted-foreground">{aside}</p> : null}
    </div>
  );
}
