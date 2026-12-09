import { Shield, ShieldCheck } from 'lucide-react';
import { DataPoint } from '@/components/ui/DataPoint';

/**
 * The one heading and role-policy block for every MFA panel state.
 *
 * The panel can render before its factor query resolves, after that query
 * fails, or after a client error boundary catches a crash. All three still owe
 * the signed-in user the same answer to "is this required for me?" — a loading
 * skeleton with no heading is indistinguishable from a missing feature, which
 * is exactly how the panel disappeared on production.
 *
 * The policy sentence is deliberately outside a `DataPoint`. The seeded
 * `account.mfa.subtitle` is "Secure your account with TOTP" and is editable in
 * the CMS; rendering the policy through that key made the administrator and
 * member distinctions disappear behind stored copy.
 */
export function MfaPanelHeader({ required, active }: { required: boolean; active: boolean }) {
  return (
    <>
      <div className="mb-6 flex items-center gap-4">
        <div
          className={`rounded-2xl p-3 ${active ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400' : 'bg-surface-muted text-muted-foreground'}`}
        >
          {active ? <ShieldCheck size={24} /> : <Shield size={24} />}
        </div>
        <div>
          <h3 className="text-lg font-black uppercase tracking-tight text-foreground">
            <DataPoint as="span" name="account.mfa.title">
              Two-Factor Authentication
            </DataPoint>
          </h3>
          {/* Policy copy, not editable data. See the module comment. */}
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            {required ? 'Required for administrators' : 'Optional for your account'}
          </p>
        </div>
      </div>

      {required && (
        <p
          role="note"
          className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          Administrator accounts must keep two-factor authentication on. Keep at least one
          authenticator enrolled.
        </p>
      )}
    </>
  );
}
