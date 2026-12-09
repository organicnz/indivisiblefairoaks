'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { MfaPanelHeader } from '@/components/account/MfaPanelHeader';
import { Button } from '@/components/ui/Button';
import { reportBoundaryError } from '@/lib/report-boundary-error';

/**
 * Keep a crash in the MFA islands from becoming a blank security section.
 *
 * The panel is a client island inside a server-rendered account page. Before
 * this boundary, a render error in the panel was caught by the route-level
 * boundary, so the user lost the whole settings page; a load failure with the
 * old `ssr: false` dynamic component left nothing but an empty rectangle.
 *
 * The fallback repeats the role policy, says the account's factors were not
 * changed, and offers the only recovery that can replace a broken client
 * bundle: a reload. The error is reported through the shared boundary reporter,
 * so the failure is not silent in Sentry or the first-party beacon.
 */
export class MfaSettingsErrorBoundary extends Component<
  { required?: boolean; children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    reportBoundaryError(error, { componentStack: info.componentStack });
  }

  render() {
    if (!this.state.error) return this.props.children;

    const detail = process.env.NODE_ENV !== 'production' ? this.state.error.message.trim() : '';

    return (
      <section
        role="alert"
        data-testid="mfa-settings-error"
        className="civic-panel mt-12 overflow-hidden p-8"
      >
        <MfaPanelHeader required={this.props.required === true} active={false} />
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-accent-red dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Could not load your two-factor settings</p>
              <p className="mt-1 text-xs font-medium leading-relaxed">
                Your authenticators were not changed. Reload the page to try again.
              </p>
              {detail ? (
                <p className="mt-2 break-words font-mono text-[11px] leading-relaxed">{detail}</p>
              ) : null}
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="mt-4"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={14} className="mr-2" aria-hidden="true" />
            Reload settings
          </Button>
        </div>
      </section>
    );
  }
}
