-- App-owned email MFA.
--
-- Supabase Auth upgrades a session to AAL2 only for TOTP, phone and WebAuthn.
-- It has no email factor, so email is a second factor owned by this
-- application:
--
--   * `email_mfa_challenges` stores a salted hash of a six-digit code. The
--     plaintext is sent once and never stored.
--   * `email_mfa_proofs` stores a hash of a 256-bit browser token. RLS limits a
--     proof to its user and to the Supabase `session_id` claim, so a token
--     copied to another browser session cannot pass.
--
-- Challenges are service-role-only: the browser never reads a code hash.
-- Proofs are readable by the owning user's current session through the RLS
-- policy below; every write to both tables uses the service role. App metadata
-- records whether email MFA is enabled; the address in that metadata is
-- compared with the live account email on every check, so an email change turns
-- the old setting off instead of sending a code to an address the account no
-- longer owns.

create table if not exists public.email_mfa_challenges (
    id          uuid primary key,
    user_id     uuid not null references auth.users(id) on delete cascade,
    purpose     text not null check (purpose in ('enroll', 'step_up')),
    email       text not null,
    code_hash   text not null,
    attempts    integer not null default 0 check (attempts between 0 and 5),
    created_at  timestamptz not null default now(),
    expires_at  timestamptz not null,
    consumed_at timestamptz
);

create index if not exists email_mfa_challenges_user_active_idx
    on public.email_mfa_challenges (user_id, created_at desc)
    where consumed_at is null;

-- At most one active challenge per user. Two concurrent sends both clear the
-- old row and then insert; without this index both inserts can succeed, leaving
-- two codes that each verify. The loser of the race gets a unique violation and
-- sends no mail.
create unique index if not exists email_mfa_challenges_one_active_idx
    on public.email_mfa_challenges (user_id)
    where consumed_at is null;

alter table public.email_mfa_challenges enable row level security;

revoke all on table public.email_mfa_challenges from anon, authenticated;
grant all on table public.email_mfa_challenges to service_role;

create table if not exists public.email_mfa_proofs (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references auth.users(id) on delete cascade,
    session_id  text not null,
    token_hash  text not null unique,
    email       text not null,
    created_at  timestamptz not null default now(),
    expires_at  timestamptz not null
);

create index if not exists email_mfa_proofs_user_session_idx
    on public.email_mfa_proofs (user_id, session_id);

alter table public.email_mfa_proofs enable row level security;

revoke all on table public.email_mfa_proofs from anon, authenticated;
grant select on table public.email_mfa_proofs to authenticated;
grant all on table public.email_mfa_proofs to service_role;

-- A proof is readable only by its own user, in the session that earned it, and
-- only until it expires. The guard queries by token hash through the caller's
-- session client, so this policy is the second check, not a UI convenience.
drop policy if exists "read own session email mfa proof" on public.email_mfa_proofs;
create policy "read own session email mfa proof"
    on public.email_mfa_proofs
    for select
    to authenticated
    using (
        user_id = (select auth.uid())
        and session_id = (select auth.jwt() ->> 'session_id')
        and expires_at > now()
    );

/*
 * Consume a challenge atomically.
 *
 * The row is locked before the comparison, so two concurrent submissions of
 * the same correct code cannot both succeed. A wrong code increments the
 * attempt counter and is refused; after five wrong attempts the row is dead
 * even if the sixth submission has the right digits.
 */
create or replace function public.consume_email_mfa_challenge(
    p_id uuid,
    p_code_hash text
)
returns table (
    challenge_user_id uuid,
    challenge_purpose text,
    challenge_email text,
    was_consumed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
    challenge public.email_mfa_challenges%rowtype;
begin
    select *
    into challenge
    from public.email_mfa_challenges
    where id = p_id
    for update;

    if not found then
        return query select null::uuid, null::text, null::text, false;
        return;
    end if;

    if challenge.consumed_at is not null
        or challenge.expires_at <= now()
        or challenge.attempts >= 5
    then
        return query select
            challenge.user_id,
            challenge.purpose,
            challenge.email,
            false;
        return;
    end if;

    if challenge.code_hash is distinct from p_code_hash then
        update public.email_mfa_challenges
        set attempts = attempts + 1
        where id = challenge.id;

        return query select
            challenge.user_id,
            challenge.purpose,
            challenge.email,
            false;
        return;
    end if;

    update public.email_mfa_challenges
    set consumed_at = now()
    where id = challenge.id;

    return query select
        challenge.user_id,
        challenge.purpose,
        challenge.email,
        true;
end;
$$;

revoke all on function public.consume_email_mfa_challenge(uuid, text)
    from public, anon, authenticated;
grant execute on function public.consume_email_mfa_challenge(uuid, text)
    to service_role;

comment on table public.email_mfa_challenges is
    'Hashed six-digit email MFA challenges. Service-role only.';
comment on table public.email_mfa_proofs is
    'Hashed email MFA proof tokens, scoped by RLS to one Supabase session.';
comment on function public.consume_email_mfa_challenge(uuid, text) is
    'Atomically consumes a matching email MFA challenge and counts wrong attempts.';
