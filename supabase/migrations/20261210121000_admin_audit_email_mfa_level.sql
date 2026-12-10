-- Administrators can satisfy the admin gate with either Supabase AAL2 (TOTP)
-- or the app-owned email factor. Record which one was used. An app-level proof
-- must never be written down as `aal2`, because that claim belongs to Supabase
-- and the audit table is the record of what the Auth server actually proved.
alter table public.admin_audit_log
    drop constraint if exists admin_audit_log_mfa_level_check;

alter table public.admin_audit_log
    add constraint admin_audit_log_mfa_level_check
    check (mfa_level in ('aal1', 'aal2', 'email', 'unknown'));

comment on column public.admin_audit_log.mfa_level is
    'Second-factor proof used by the actor: Supabase AAL1/AAL2, the app-owned email factor, or unknown.';
