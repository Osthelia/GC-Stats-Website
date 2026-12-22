/**
 * GC-Stats - osthelia-migration/verify
 *
 * The check after an import: reads the GC-Stats database again and compares
 * every user and organization with what the Osthelia ID database holds, field
 * by field. 2FA is checked by generating codes from both sides. Optionally
 * signs in as sample users against a running Osthelia ID.
 *
 * The report passes only with no mismatch and nothing left unchecked.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import crypto from "node:crypto";
import { generate } from "otplib";
import type { Pool } from "pg";
import { decrypt } from "@/lib/encryption";
import { type OstheliaCipher, type SourceData, lastSeen, readSource } from "./export";
import { GC_STATS_SITE_SLUG } from "./import";
import { SOCIAL_PROVIDERS, isSocialProvider, ostheliaName, parseRecoveryCodes, pronounsText, splitOrganizationSocials, splitUserSocials } from "./mapping";

export type Mismatch = { userId?: string; organizationId?: string; field: string };

export type VerificationReport = {
  passed: boolean;
  counts: Record<string, { gcStats: number; osthelia: number }>;
  mismatches: Mismatch[];
  /** Checks that couldn't run, so the report can't pass. */
  unchecked: Mismatch[];
  /** Users in Osthelia ID that aren't GC-Stats users (accounts made in Osthelia ID). */
  ostheliaOnlyUsers: number;
  twoFactorChecked: number;
  sampleLogins: { email: string; ok: boolean; detail: string }[];
};

type TargetUser = {
  id: string;
  name: string;
  email: string;
  email_verified: boolean;
  email_ever_verified: boolean;
  image: string | null;
  created_ms: number;
  two_factor_enabled: boolean | null;
  username: string | null;
  display_username: string | null;
  pronouns: string | null;
  bio: string | null;
};

const RFC4648 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Decode(text: string) {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of text.toUpperCase().replace(/=+$/, "")) {
    const index = RFC4648.indexOf(char);
    if (index < 0) throw new Error("Not base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * The 6-digit code for a time step, derived the way Osthelia ID derives it from an imported secret (`base32:` prefix:
 * the base32 text decoded to the HMAC key), written out independently of otplib so the two can be compared.
 */
export function ostheliaTotp(storedSecret: string, step: number) {
  if (!storedSecret.startsWith("base32:")) throw new Error("Imported secrets are stored as base32:<secret>");
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto
    .createHmac("sha1", base32Decode(storedSecret.slice("base32:".length)))
    .update(counter)
    .digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
}

/** The code GC-Stats' own TOTP library generates for a secret at a time. */
export const gcStatsTotp = (secret: string, epochSeconds: number) => generate({ secret, epoch: epochSeconds });

const json = (value: unknown) => JSON.stringify(value);

export type VerifyOptions = {
  /** Osthelia ID's 2FA encryption, to read the imported secrets back. Without it, 2FA secrets count as unchecked. */
  cipher?: OstheliaCipher;
  /** Sign in as these users against a running Osthelia ID. Note: a sign-in rehashes the password in Osthelia ID. */
  sampleLogins?: { email: string; password: string }[];
  /** Where Osthelia ID listens, and the site origin the sign-ins are made for (sent as Origin and forwarded host). */
  ostheliaUrl?: string;
  siteOrigin?: string;
};

export async function verifyImport(source: Pool, target: Pool, options: VerifyOptions = {}): Promise<VerificationReport> {
  const data = await readSource(source);
  const mismatches: Mismatch[] = [];
  const unchecked: Mismatch[] = [];
  let twoFactorChecked = 0;

  const targetUsers = new Map(
    (
      await target.query<TargetUser>(
        `SELECT id, name, email, email_verified, email_ever_verified, image, (extract(epoch FROM created_at) * 1000)::float8 AS created_ms, two_factor_enabled, username, display_username, pronouns, bio FROM "user"`,
      )
    ).rows.map((row) => [row.id, row]),
  );
  const targetAccounts = await target.query<{
    user_id: string;
    provider_id: string;
    account_id: string;
    provider_username: string | null;
    password: string | null;
  }>(`SELECT user_id, provider_id, account_id, provider_username, password FROM account ORDER BY provider_id, account_id`);
  const targetTwoFactor = new Map(
    (
      await target.query<{ user_id: string; secret: string; backup_codes: string; verified: boolean | null }>(
        `SELECT user_id, secret, backup_codes, verified FROM two_factor`,
      )
    ).rows.map((row) => [row.user_id, row]),
  );
  const targetSocials = await target.query<{ user_id: string; platform: string; handle: string }>(
    `SELECT user_id, platform, handle FROM user_social ORDER BY user_id, position, id`,
  );
  const siteLinks = new Map(
    (
      await target.query<{ user_id: string; first_ms: number; last_ms: number }>(
        `SELECT user_id, (extract(epoch FROM first_seen_at) * 1000)::float8 AS first_ms, (extract(epoch FROM last_seen_at) * 1000)::float8 AS last_ms
         FROM user_site JOIN site ON site.id = user_site.site_id WHERE site.slug = $1`,
        [GC_STATS_SITE_SLUG],
      )
    ).rows.map((row) => [row.user_id, row]),
  );
  const targetPasskeys = await target.query<{ count: string }>(`SELECT count(*)::text AS count FROM passkey`);

  const accountsOf = (rows: { user_id: string }[]) => {
    const map = new Map<string, typeof rows>();
    for (const row of rows) map.set(row.user_id, [...(map.get(row.user_id) ?? []), row]);
    return map;
  };
  const targetAccountsByUser = accountsOf(targetAccounts.rows) as Map<string, typeof targetAccounts.rows>;
  const targetSocialsByUser = accountsOf(targetSocials.rows) as Map<string, typeof targetSocials.rows>;
  const sourceAccountsByUser = accountsOf(data.accounts) as Map<string, SourceData["accounts"]>;

  const now = Math.floor(Date.now() / 1000);
  for (const user of data.users) {
    const at = { userId: user.id };
    const found = targetUsers.get(user.id);
    if (!found) {
      mismatches.push({ ...at, field: "missing" });
      continue;
    }
    const expect = (field: string, ok: boolean) => ok || mismatches.push({ ...at, field });
    const twoFactorOn = user.two_factor_confirmed_at !== null && user.two_factor_secret !== null;
    expect("email", found.email === user.email?.trim().toLowerCase());
    expect("emailVerified", found.email_verified === (user.email_verified !== null));
    expect("emailEverVerified", found.email_ever_verified);
    expect("name", found.name === ostheliaName(user));
    expect("username", found.username === (user.username?.toLowerCase() ?? null) && found.display_username === user.username);
    expect("image", found.image === user.image);
    expect("pronouns", found.pronouns === pronounsText(user.pronouns));
    expect("bio", found.bio === user.bio);
    expect("createdAt", user.created_at.getTime() === Math.round(found.created_ms));
    // Later visits recorded by Osthelia ID only move the last visit forward.
    const link = siteLinks.get(user.id);
    expect("gcStatsSite", !!link && Math.round(link.first_ms) === user.created_at.getTime() && Math.round(link.last_ms) >= lastSeen(user).getTime());
    expect("twoFactorEnabled", (found.two_factor_enabled ?? false) === twoFactorOn);

    const accounts = targetAccountsByUser.get(user.id) ?? [];
    const credentials = accounts.filter((account) => account.provider_id === "credential");
    expect("password", user.password_hash === null ? credentials.length === 0 : credentials.length === 1 && credentials[0]!.password === user.password_hash);
    const linked = (rows: { provider: string; id: string; username: string | null }[]) =>
      json(rows.map((row) => `${row.provider}:${row.id}:${row.username ?? ""}`).sort());
    expect(
      "linkedAccounts",
      linked(
        (sourceAccountsByUser.get(user.id) ?? [])
          .filter((account) => isSocialProvider(account.provider))
          .map((account) => ({ provider: account.provider, id: account.provider_account_id, username: account.provider_username })),
      ) ===
        linked(
          accounts
            .filter((account) => (SOCIAL_PROVIDERS as readonly string[]).includes(account.provider_id))
            .map((account) => ({ provider: account.provider_id, id: account.account_id, username: account.provider_username })),
        ),
    );
    expect(
      "socials",
      json(splitUserSocials(user.socials).links) === json((targetSocialsByUser.get(user.id) ?? []).map(({ platform, handle }) => ({ platform, handle }))),
    );

    const stored = targetTwoFactor.get(user.id);
    if (!twoFactorOn) {
      expect("twoFactor", stored === undefined);
      continue;
    }
    if (!stored || stored.verified !== true) {
      mismatches.push({ ...at, field: "twoFactor" });
      continue;
    }
    if (!options.cipher) {
      unchecked.push({ ...at, field: "twoFactor" });
      continue;
    }
    const gcSecret = decrypt(user.two_factor_secret!);
    const gcCodes = user.two_factor_recovery_codes === null ? [] : parseRecoveryCodes(decrypt(user.two_factor_recovery_codes));
    let storedSecret: string;
    let storedCodes: string[] | undefined;
    try {
      storedSecret = await options.cipher.decrypt(stored.secret);
      storedCodes = parseRecoveryCodes(await options.cipher.decrypt(stored.backup_codes));
    } catch {
      mismatches.push({ ...at, field: "twoFactorDecrypt" });
      continue;
    }
    expect("twoFactorBackupCodes", storedCodes !== undefined && json(storedCodes) === json(gcCodes));
    // Codes for the previous, current and next step must agree, generated by GC-Stats' library and Osthelia ID's derivation.
    let codesAgree = true;
    for (const step of [-1, 0, 1]) {
      const epoch = now + step * 30;
      if ((await gcStatsTotp(gcSecret, epoch)) !== ostheliaTotp(storedSecret, Math.floor(epoch / 30))) codesAgree = false;
    }
    expect("twoFactorCode", codesAgree);
    twoFactorChecked++;
  }

  const organizations = new Map(
    (
      await target.query<{
        id: string;
        name: string;
        slug: string;
        bio: string | null;
        socials: unknown;
        country_code: string | null;
        secondary_country_code: string | null;
      }>(`SELECT id, name, slug, bio, socials, country_code, secondary_country_code FROM organization`)
    ).rows.map((row) => [row.id, row]),
  );
  const targetMembers = await target.query<{ organization_id: string; user_id: string; role: string }>(`SELECT organization_id, user_id, role FROM member`);
  const membersOf = (rows: { organization_id: string; user_id: string; role: string }[], id: string) =>
    json(
      rows
        .filter((row) => row.organization_id === id)
        .map((row) => `${row.user_id}:${row.role}`)
        .sort(),
    );
  for (const organization of data.organizations) {
    const at = { organizationId: organization.id };
    const found = organizations.get(organization.id);
    if (!found) {
      mismatches.push({ ...at, field: "missing" });
      continue;
    }
    const expect = (field: string, ok: boolean) => ok || mismatches.push({ ...at, field });
    expect("name", found.name === organization.name);
    expect("slug", found.slug === organization.slug);
    expect("bio", found.bio === organization.bio);
    // jsonb orders object keys its own way, so compare the links field by field.
    const links = Array.isArray(found.socials)
      ? (found.socials as { platform?: unknown; handle?: unknown }[]).map(({ platform, handle }) => ({ platform, handle }))
      : found.socials;
    expect("socials", json(links) === json(splitOrganizationSocials(organization.socials).links));
    expect("countryCode", found.country_code === organization.country_code && found.secondary_country_code === organization.secondary_country_code);
    expect(
      "members",
      membersOf(targetMembers.rows, organization.id) ===
        membersOf(
          data.access.map((access) => ({ organization_id: access.organization_id, user_id: access.user_id, role: access.is_owner ? "owner" : "member" })),
          organization.id,
        ),
    );
  }

  const highest = data.organizations.reduce((max, organization) => (BigInt(organization.id) > max ? BigInt(organization.id) : max), 0n);
  if (highest > 0n) {
    const {
      rows: [sequence],
    } = await target.query<{ last_value: string; is_called: boolean }>(`SELECT last_value::text, is_called FROM organization_id_seq`);
    const next = sequence ? BigInt(sequence.last_value) + (sequence.is_called ? 1n : 0n) : 0n;
    if (next <= highest) mismatches.push({ field: "organizationSequence" });
  }

  const sourceIds = new Set(data.users.map((user) => user.id));
  const counts: VerificationReport["counts"] = {
    users: { gcStats: data.users.length, osthelia: [...targetUsers.keys()].filter((id) => sourceIds.has(id)).length },
    passwords: {
      gcStats: data.users.filter((user) => user.password_hash !== null).length,
      osthelia: targetAccounts.rows.filter((row) => row.provider_id === "credential" && sourceIds.has(row.user_id)).length,
    },
    twoFactor: {
      gcStats: data.users.filter((user) => user.two_factor_confirmed_at !== null && user.two_factor_secret !== null).length,
      osthelia: [...targetTwoFactor.keys()].filter((id) => sourceIds.has(id)).length,
    },
    linkedAccounts: {
      gcStats: data.accounts.filter((account) => isSocialProvider(account.provider)).length,
      osthelia: targetAccounts.rows.filter((row) => (SOCIAL_PROVIDERS as readonly string[]).includes(row.provider_id) && sourceIds.has(row.user_id)).length,
    },
    gcStatsSiteLinks: { gcStats: data.users.length, osthelia: [...siteLinks.keys()].filter((id) => sourceIds.has(id)).length },
    organizations: { gcStats: data.organizations.length, osthelia: data.organizations.filter((organization) => organizations.has(organization.id)).length },
    members: {
      gcStats: data.access.length,
      osthelia: targetMembers.rows.filter((row) => data.organizations.some((organization) => organization.id === row.organization_id)).length,
    },
    passkeys: { gcStats: data.passkeyUserIds.length, osthelia: Number(targetPasskeys.rows[0]?.count ?? 0) },
  };

  const sampleLogins = [];
  for (const login of options.sampleLogins ?? []) sampleLogins.push(await sampleLogin(data, login, options));

  return {
    passed: mismatches.length === 0 && unchecked.length === 0 && sampleLogins.every((login) => login.ok),
    counts,
    mismatches,
    unchecked,
    ostheliaOnlyUsers: [...targetUsers.keys()].filter((id) => !sourceIds.has(id)).length,
    twoFactorChecked,
    sampleLogins,
  };
}

/** Signs in with email and password through Osthelia ID's API, completing 2FA with a code from the GC-Stats secret. */
async function sampleLogin(data: SourceData, login: { email: string; password: string }, options: VerifyOptions) {
  const result = (ok: boolean, detail: string) => ({ email: login.email, ok, detail });
  if (!options.ostheliaUrl || !options.siteOrigin) return result(false, "no Osthelia ID URL or site origin given");
  const site = new URL(options.siteOrigin);
  // As the site's `/o-id` rewrite forwards a request. Osthelia ID refuses forwarded requests without the client's address.
  const headers = {
    "content-type": "application/json",
    origin: site.origin,
    "x-forwarded-host": site.host,
    "x-forwarded-proto": site.protocol.slice(0, -1),
    "x-forwarded-for": "127.0.0.1",
  };
  const user = data.users.find((candidate) => candidate.email?.trim().toLowerCase() === login.email.trim().toLowerCase());
  if (!user) return result(false, "not a GC-Stats user");

  const signIn = await fetch(new URL("/o-id/sign-in/email", options.ostheliaUrl), { method: "POST", headers, body: JSON.stringify(login) });
  const signInBody = (await signIn.json().catch(() => null)) as { twoFactorRedirect?: boolean; user?: { id?: string } } | null;
  if (!signIn.ok) return result(false, `sign-in answered ${signIn.status}`);
  if (!signInBody?.twoFactorRedirect) return signInBody?.user?.id === user.id ? result(true, "password") : result(false, "signed in as someone else");

  if (!user.two_factor_secret) return result(false, "2FA asked for a user without 2FA in GC-Stats");
  const cookie = signIn.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  const code = await gcStatsTotp(decrypt(user.two_factor_secret), Math.floor(Date.now() / 1000));
  const verify = await fetch(new URL("/o-id/two-factor/verify-totp", options.ostheliaUrl), {
    method: "POST",
    headers: { ...headers, cookie },
    body: JSON.stringify({ code }),
  });
  const verifyBody = (await verify.json().catch(() => null)) as { user?: { id?: string } } | null;
  if (!verify.ok) return result(false, `2FA answered ${verify.status}`);
  return verifyBody?.user?.id === user.id ? result(true, "password and TOTP") : result(false, "signed in as someone else");
}
