'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { DataPoint } from '@/components/ui/DataPoint';
import { useDataPoints } from '@/hooks/useDataPoints';
import { signOutWithLocalFallback } from '@/lib/auth-sign-out';
import { useSettingsStore } from '@/lib/store/settings';
import { createClient } from '@/lib/supabase';

export function LogoutButton() {
  const { dataPoints } = useDataPoints('account');
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const supabase = createClient();

  const handleLogout = async () => {
    setIsLoggingOut(true);
    setError('');
    try {
      const result = await signOutWithLocalFallback(supabase);
      if (!result.ok) {
        // The helper returns a technical reason for logs/diagnostics. The
        // volunteer gets one action they can take, not "storage blocked".
        setError('Could not sign out. Check your connection and try again.');
        return;
      }
      useSettingsStore.getState().reset();
      router.push('/');
      router.refresh();
    } catch (err) {
      if (typeof window !== 'undefined' && 'Sentry' in window) {
        (
          window as unknown as { Sentry: { captureException: (e: unknown) => void } }
        ).Sentry.captureException(err);
      }
      setError('Could not sign out. Check your connection and try again.');
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={handleLogout}
        disabled={isLoggingOut}
        className="inline-flex items-center gap-4 px-10 py-5 bg-primary hover:bg-primary-dark dark:bg-primary-bright dark:hover:bg-primary-light text-white rounded-full font-black uppercase tracking-[0.2em] text-sm transition-all group shadow-xl shadow-primary/20 border border-transparent dark:border-white/10 disabled:opacity-50 cursor-pointer"
      >
        {isLoggingOut ? (
          <DataPoint as="span" name="account.btn.signing_out" initialData={dataPoints}>
            Signing Out...
          </DataPoint>
        ) : (
          <DataPoint as="span" name="account.btn.sign_out" initialData={dataPoints}>
            Sign Out Now
          </DataPoint>
        )}
        <LogOut size={18} className="group-hover:translate-x-1 transition-transform" />
      </button>
      {error && (
        <p
          role="alert"
          className="max-w-xs text-center text-xs font-semibold text-rose-600 dark:text-rose-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}
