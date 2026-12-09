import { resolve } from 'node:path';
import { loadEnvLocal } from './load-env-local.mjs';
import { createClient } from '@supabase/supabase-js';
import { generateTotp, msRemainingInStep } from '../e2e/helpers/totp.ts';

/**
 * Seed the e2e fixtures the browser suites need: an MFA-enrolled admin and a
 * member with no MFA factor.
 *
 * The admin is used by `e2e/auth.setup.ts`, `e2e/admin-authenticated.spec.ts`
 * and `e2e/mfa-challenge.spec.ts`. The member is used by
 * `e2e/account-load.spec.ts`: the account panel shows different policy for an
 * ordinary account, and that role needs no TOTP challenge. The member is not a
 * parallel admin path — it is non-admin and cannot reach an admin page.
 *
 * What it does:
 *   1. find-or-create the auth user (service_role), confirm the email, set a
 *      generated password;
 *   2. update `profiles` without touching `is_admin` — the priv-esc trigger
 *      blocks a key-based grant, and rewriting the row must not demote an
 *      existing admin;
 *   3. sign in and remove every existing MFA factor. If a verified TOTP factor
 *      is already there, step up first with E2E_ADMIN_TOTP_SECRET so the
 *      removal is allowed; an unknown secret stops the script rather than
 *      creating a second factor;
 *   4. enroll one TOTP factor, verify it with a locally computed code, and leave
 *      it verified;
 *   5. find-or-create the member, confirm the email, set a generated password,
 *      and assert it has no MFA factor.
 *
 * The generated passwords and TOTP secret are written to the git-ignored
 * `.env.local` for local runs, and their names are printed for the GitHub
 * secrets store — **values are never printed**. It deliberately does NOT set
 * E2E_ALLOW_DB_WRITES: the MFA lifecycle test creates and deletes a real auth
 * user, and that switch stays a separate opt-in.
 *
 * Usage: E2E_SEED_ALLOW_REMOTE=1 bun scripts/seed-e2e-users.mjs
 *        E2E_SEED_ALLOW_REMOTE=1 bun scripts/seed-e2e-users.mjs --member-only
 *
 * `--member-only` creates or rotates just the member and writes
 * E2E_MEMBER_EMAIL / E2E_MEMBER_PASSWORD. It does not touch the admin password
 * or TOTP factor, so it is the safe way to add the member to an existing seed.
 *
 * The opt-in is required for any non-loopback Supabase URL: this script creates
 * auth factors and rotates an admin password, so it must never be pointed at a
 * project by an inherited `.env.local` alone.
 */

// `loadEnvLocal` rather than `process.loadEnvFile`: the latter is a Node
// builtin, and this project does not have a Node runtime. The loader also
// strips the surrounding quotes Bun's own `.env` parser strips.
await loadEnvLocal({ path: resolve(process.cwd(), '.env.local') });

const SUPABASE_URL = Bun.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = Bun.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = Bun.env.SUPABASE_SECRET_KEY ?? Bun.env.SUPABASE_SERVICE_ROLE_KEY;

for (const [name, value] of [
  ['NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL],
  ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', ANON_KEY],
  ['SUPABASE_SECRET_KEY', SERVICE_KEY],
]) {
  if (!value) {
    console.error(`Missing ${name} — add it to .env.local first.`);
    process.exit(1);
  }
}

// The suite's staging and production target share one Supabase project in this
// repository, so a loopback check is not enough to prove isolation. Require an
// explicit confirmation before writing an auth factor or rotating a password
// on anything remote; never let an inherited .env.local choose the target.
const configuredHost = new URL(SUPABASE_URL).hostname;
const isLoopback =
  configuredHost === 'localhost' || configuredHost === '127.0.0.1' || configuredHost === '::1';
if (!isLoopback && Bun.env.E2E_SEED_ALLOW_REMOTE !== '1') {
  console.error(
    `Refusing to seed ${configuredHost}: this rotates the admin password and TOTP factor. ` +
      'Confirm the configured project is the disposable target, then set ' +
      'E2E_SEED_ALLOW_REMOTE=1 for this run.'
  );
  process.exit(1);
}

const ADMIN = {
  email: 'e2e-admin@example.com',
  fullName: 'E2E Admin',
};

const MEMBER = {
  email: 'e2e-member@example.com',
  fullName: 'E2E Member',
};

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function generatePassword() {
  // WebCrypto's `getRandomValues` rather than `node:crypto`'s `randomBytes` —
  // a Web standard, and the same CSPRNG either way.
  //
  // `toBase64({ alphabet: 'base64url' })` keeps the `=` padding, where Node's
  // `toString('base64url')` strips it, so the padding is removed here.
  return crypto
    .getRandomValues(new Uint8Array(24))
    .toBase64({ alphabet: 'base64url' })
    .replace(/=+$/, '');
}

async function findUser(email) {
  let page = 1;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const found = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (found) return found;
    if (data.users.length < 100) return null;
    page += 1;
    if (page > 20) throw new Error('user list exceeds 2000 rows — refusing to page further');
  }
}

function printGrantInstructions(email) {
  console.log(`  MANUAL GRANT NEEDED for ${email}.`);
  console.log('  The dashboard SQL editor cannot grant this either: auth.uid() is null, so');
  console.log('  profiles_block_priv_esc rejects the update. On a STAGING project only, as');
  console.log('  the project owner, disable the trigger for this one statement:');
  console.log('    alter table public.profiles disable trigger profiles_block_priv_esc;');
  console.log(`    update public.profiles set is_admin = true where email = '${email}';`);
  console.log('    alter table public.profiles enable trigger profiles_block_priv_esc;');
  console.log('  Never run that on production. See docs/staging-editor-save-test.md.');
}

/**
 * Update the profile without ever writing `is_admin`.
 *
 * The old upsert always sent `is_admin`, so a blocked grant was retried with
 * `false` — which silently demoted an admin that already had the grant. The
 * column is deliberately absent here: the owner grants it once, and re-seeding
 * credentials must leave it alone.
 */
async function upsertProfile(userId, email, fullName, announceGrant = true) {
  const { data: existing, error: readError } = await admin
    .from('profiles')
    .select('id, is_admin')
    .or(`id.eq.${userId},user_id.eq.${userId}`)
    .maybeSingle();
  if (readError) throw new Error(`profile read failed for ${email}: ${readError.message}`);

  if (existing) {
    const { error } = await admin
      .from('profiles')
      .update({
        email: email.toLowerCase(),
        full_name: fullName,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id);
    if (error) throw new Error(`profile update failed for ${email}: ${error.message}`);
    console.log(`  profile updated (is_admin=${existing.is_admin})`);
    if (!existing.is_admin && announceGrant) printGrantInstructions(email);
    return existing.is_admin ? 'ok' : 'grant-needed';
  }

  const { error } = await admin.from('profiles').insert({
    id: userId,
    user_id: userId,
    email: email.toLowerCase(),
    full_name: fullName,
    is_admin: false,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`profile insert failed for ${email}: ${error.message}`);
  console.log('  profile created (is_admin=false)');
  if (announceGrant) printGrantInstructions(email);
  return 'grant-needed';
}

/**
 * Remove every existing factor.
 *
 * A verified TOTP factor cannot be unenrolled from an AAL1 session. The seed
 * knows the existing secret only when it was written to `.env.local` by a
 * previous run; if it is absent, stop with an actionable error instead of
 * enrolling a second factor and leaving the fixture with two possible codes.
 */
async function clearFactors(userClient, email, existingSecret = Bun.env.E2E_ADMIN_TOTP_SECRET) {
  const { data, error } = await userClient.auth.mfa.listFactors();
  if (error) throw new Error(`listFactors failed for ${email}: ${error.message}`);
  const factors = data.all ?? [];
  const verifiedTotp = factors.find(
    (factor) => factor.factor_type === 'totp' && factor.status === 'verified'
  );

  if (verifiedTotp) {
    if (!existingSecret) {
      throw new Error(
        `${email} already has a verified TOTP factor and E2E_ADMIN_TOTP_SECRET is not set. ` +
          'Restore the secret to .env.local, or remove the factor in the Supabase dashboard, then re-run.'
      );
    }
    if (msRemainingInStep() < 5_000) {
      await Bun.sleep(msRemainingInStep() + 1000);
    }
    const { data: challenge, error: challengeError } = await userClient.auth.mfa.challenge({
      factorId: verifiedTotp.id,
    });
    if (challengeError) {
      throw new Error(`challenge failed for ${email}: ${challengeError.message}`);
    }
    const { error: verifyError } = await userClient.auth.mfa.verify({
      factorId: verifiedTotp.id,
      challengeId: challenge.id,
      code: await generateTotp(existingSecret),
    });
    if (verifyError) {
      throw new Error(
        `could not step up ${email} with E2E_ADMIN_TOTP_SECRET (${verifyError.message}). ` +
          'The factor and the secret disagree; update the secret or remove the factor, then re-run.'
      );
    }
    console.log('  stepped up with the existing TOTP factor before clearing it');
  }

  for (const factor of factors) {
    const { error: unenrollError } = await userClient.auth.mfa.unenroll({ factorId: factor.id });
    if (unenrollError) {
      throw new Error(`unenroll failed for ${email}: ${unenrollError.message}`);
    }
    console.log(`  removed pre-existing ${factor.factor_type} factor (${factor.id})`);
  }
}

/** Enroll TOTP and verify it, returning the shared secret. Retries across a code rollover. */
async function enrollTotp(userClient, email) {
  const { data: enrollData, error: enrollError } = await userClient.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: 'e2e-seed',
  });
  if (enrollError) throw new Error(`enroll failed for ${email}: ${enrollError.message}`);
  const factorId = enrollData.id;
  const secret = enrollData.totp?.secret;
  if (!secret) throw new Error(`enroll returned no secret for ${email}`);

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    if (msRemainingInStep() < 5_000) {
      // `Bun.sleep` rather than a promise wrapped around `setTimeout`. It is
      // the same wait, expressed as the thing it is: a sleep.
      await Bun.sleep(msRemainingInStep() + 1000);
    }
    const { data: challengeData, error: challengeError } = await userClient.auth.mfa.challenge({
      factorId,
    });
    if (challengeError) throw new Error(`challenge failed for ${email}: ${challengeError.message}`);
    const code = await generateTotp(secret);
    const { error: verifyError } = await userClient.auth.mfa.verify({
      factorId,
      challengeId: challengeData.id,
      code,
    });
    if (!verifyError) return secret;
    console.log(`  verify attempt ${attempt} failed (${verifyError.message}) — retrying`);
  }
  throw new Error(`TOTP verify failed 3 times for ${email}`);
}

/** The member fixture must stay factor-free; that is what its panel asserts. */
async function assertNoFactors(userClient, email) {
  const { data, error } = await userClient.auth.mfa.listFactors();
  if (error) throw new Error(`listFactors failed for ${email}: ${error.message}`);
  const factors = data.all ?? [];
  if (factors.length > 0) {
    throw new Error(
      `${email} already has ${factors.length} MFA factor(s); the member fixture must have none. ` +
        'Remove them in the Supabase dashboard, then re-run.'
    );
  }
}

async function seedMember() {
  console.log(`Seeding ${MEMBER.email} ...`);
  const password = generatePassword();

  let user = await findUser(MEMBER.email);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: MEMBER.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: MEMBER.fullName },
    });
    if (error) throw new Error(`createUser failed for ${MEMBER.email}: ${error.message}`);
    user = data.user;
    console.log(`  auth user created (${user.id})`);
  } else {
    const { error } = await admin.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
    });
    if (error) throw new Error(`password reset failed for ${MEMBER.email}: ${error.message}`);
    console.log(`  existing auth user found (${user.id}) — password rotated, email confirmed`);
  }

  // The member is deliberately non-admin, so the grant instructions do not
  // apply. `is_admin` is never written by this helper; fail if the fixed email
  // already carries an admin grant instead of silently accepting it.
  const profileState = await upsertProfile(user.id, MEMBER.email, MEMBER.fullName, false);
  if (profileState === 'ok') {
    throw new Error(
      `${MEMBER.email} is an admin; the member fixture must be non-admin. ` +
        'Remove the profiles.is_admin grant for this account, then re-run.'
    );
  }

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: signInError } = await userClient.auth.signInWithPassword({
    email: MEMBER.email,
    password,
  });
  if (signInError) throw new Error(`sign-in failed for ${MEMBER.email}: ${signInError.message}`);
  await assertNoFactors(userClient, MEMBER.email);
  await userClient.auth.signOut();
  return password;
}

async function writeEnvLocal(entries) {
  const path = resolve(process.cwd(), '.env.local');
  let text = '';
  try {
    text = await Bun.file(path).text();
  } catch {}
  const lines = text.length > 0 ? text.split('\n') : [];
  const wanted = new Map(Object.entries(entries));
  const out = lines.map((line) => {
    const match = line.match(/^([A-Z0-9_]+)=/);
    if (match && wanted.has(match[1])) {
      const value = wanted.get(match[1]);
      wanted.delete(match[1]);
      return `${match[1]}=${value}`;
    }
    return line;
  });
  for (const [key, value] of wanted) out.push(`${key}=${value}`);
  await Bun.write(path, `${out.join('\n').replace(/\n+$/, '\n')}`);
}

async function main() {
  if (process.argv.includes('--member-only')) {
    const memberPassword = await seedMember();
    await writeEnvLocal({
      E2E_MEMBER_EMAIL: MEMBER.email,
      E2E_MEMBER_PASSWORD: memberPassword,
    });
    console.log('\nWrote the member fixture to .env.local (git-ignored) for local runs.');
    console.log('Set these GitHub Actions secrets from that file (values are not printed):');
    for (const key of ['E2E_MEMBER_EMAIL', 'E2E_MEMBER_PASSWORD']) console.log(`  ${key}`);
    return;
  }

  console.log(`Seeding ${ADMIN.email} ...`);
  const password = generatePassword();

  let user = await findUser(ADMIN.email);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: ADMIN.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: ADMIN.fullName },
    });
    if (error) throw new Error(`createUser failed for ${ADMIN.email}: ${error.message}`);
    user = data.user;
    console.log(`  auth user created (${user.id})`);
  } else {
    const { error } = await admin.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
    });
    if (error) throw new Error(`password reset failed for ${ADMIN.email}: ${error.message}`);
    console.log(`  existing auth user found (${user.id}) — password rotated, email confirmed`);
  }

  await upsertProfile(user.id, ADMIN.email, ADMIN.fullName);

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: signInError } = await userClient.auth.signInWithPassword({
    email: ADMIN.email,
    password,
  });
  if (signInError) throw new Error(`sign-in failed for ${ADMIN.email}: ${signInError.message}`);

  await clearFactors(userClient, ADMIN.email);
  const secret = await enrollTotp(userClient, ADMIN.email);
  console.log('  TOTP factor enrolled and verified');
  await userClient.auth.signOut();

  // Persist the rotated admin credentials before the member step. If member
  // creation fails, a local run still has the admin values the factor now uses.
  await writeEnvLocal({
    E2E_ADMIN_EMAIL: ADMIN.email,
    E2E_ADMIN_PASSWORD: password,
    E2E_ADMIN_TOTP_SECRET: secret,
  });
  const memberPassword = await seedMember();
  await writeEnvLocal({
    E2E_MEMBER_EMAIL: MEMBER.email,
    E2E_MEMBER_PASSWORD: memberPassword,
  });
  console.log('\nWrote the fixtures to .env.local (git-ignored) for local runs.');
  console.log('Set these GitHub Actions secrets from that file (values are not printed):');
  for (const key of [
    'E2E_ADMIN_EMAIL',
    'E2E_ADMIN_PASSWORD',
    'E2E_ADMIN_TOTP_SECRET',
    'E2E_MEMBER_EMAIL',
    'E2E_MEMBER_PASSWORD',
  ]) {
    console.log(`  ${key}`);
  }
  console.log(
    '\nE2E_ALLOW_DB_WRITES intentionally not set — the MFA lifecycle and CRM write tests stay skipped.'
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
