import { Loader2 } from 'lucide-react';
import { MfaPanelHeader } from '@/components/account/MfaPanelHeader';

/**
 * A fallback that still tells the user what is loading.
 *
 * The previous fallback was an `aria-hidden` pulsing rectangle. If the client
 * chunk never arrived, it looked like an empty section of the page, and screen
 * readers had no indication that security settings were loading. This one
 * carries the same heading and role policy as the finished panel, plus a
 * polite status line, so the section is never invisible.
 */
export function MfaPanelLoading({ required }: { required: boolean }) {
  return (
    <section
      data-testid="mfa-settings-loading"
      className="civic-panel mt-12 overflow-hidden p-8"
      aria-busy="true"
    >
      <MfaPanelHeader required={required} active={false} />
      <div
        role="status"
        aria-live="polite"
        className="flex items-center gap-3 rounded-2xl border border-border bg-surface-muted p-4"
      >
        <Loader2
          className="animate-spin text-primary dark:text-primary-on-dark"
          size={20}
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-muted-foreground">Loading two-factor settings…</p>
      </div>
    </section>
  );
}
