'use client';

export function MfaMethodSwitch({
  method,
  onChange,
}: {
  method: 'totp' | 'email';
  onChange: (method: 'totp' | 'email') => void;
}) {
  return (
    <fieldset
      aria-label="Verification method"
      className="mb-8 grid grid-cols-2 gap-2 rounded-sm border border-border bg-surface-muted p-1"
    >
      <button
        type="button"
        aria-pressed={method === 'totp'}
        onClick={() => onChange('totp')}
        className={`rounded-sm px-3 py-2.5 text-[10px] font-black uppercase tracking-widest transition-colors ${
          method === 'totp'
            ? 'bg-primary text-white shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        Authenticator app
      </button>
      <button
        type="button"
        aria-pressed={method === 'email'}
        onClick={() => onChange('email')}
        className={`rounded-sm px-3 py-2.5 text-[10px] font-black uppercase tracking-widest transition-colors ${
          method === 'email'
            ? 'bg-primary text-white shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        Email code
      </button>
    </fieldset>
  );
}
