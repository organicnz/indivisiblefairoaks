'use client';

import { useEffect, useState } from 'react';
import { MfaPanelLoading } from '@/components/account/MfaPanelLoading';
import { MfaSettings } from '@/components/account/MfaSettings';
import { MfaSettingsErrorBoundary } from '@/components/account/MfaSettingsErrorBoundary';

type MfaSettingsPanelProps = {
  autoEnroll?: boolean;
  returnTo?: string;
  /** Administrators must keep MFA on; ordinary accounts opt in. */
  required?: boolean;
};

/**
 * The account page's MFA section.
 *
 * **This used to be `dynamic(..., { ssr: false })`.** That is the defect behind
 * the production panel that disappeared: the server rendered an `aria-hidden`
 * skeleton, and the real panel existed only after a separate client chunk
 * resolved. When that chunk request stalled or failed, the server skeleton was
 * all the user ever got — a blank security section with no error.
 *
 * The component is now a normal client island with a static import, so it is
 * in the account route's own bundle; there is no second chunk that can fail.
 * The server renders `MfaPanelLoading`, which has the real heading, role copy
 * and a visible status line. After hydration the panel mounts behind an error
 * boundary, and its factor query has its own visible error/retry state.
 *
 * The `mounted` gate is deliberate: `MfaSettings` calls `createBrowserClient`
 * and TanStack Query during render. Keeping those on the client means the
 * server HTML is deterministic and the first paint cannot fail because of a
 * browser-only API. The visible loading section is also the fallback if
 * hydration never finishes, which is strictly better than blank space.
 */
export function MfaSettingsPanel(props: MfaSettingsPanelProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <MfaSettingsErrorBoundary required={props.required}>
      {mounted ? (
        <MfaSettings {...props} />
      ) : (
        <MfaPanelLoading required={props.required === true} />
      )}
    </MfaSettingsErrorBoundary>
  );
}
