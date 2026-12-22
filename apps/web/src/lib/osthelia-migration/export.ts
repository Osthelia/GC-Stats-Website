/**
 * GC-Stats - osthelia-migration/export
 *
 * Reads every account and organization from the GC-Stats database and builds
 * the document the Osthelia ID import writes: users with their password hash,
 * 2FA (decrypted with GC-Stats' key, encrypted again for Osthelia ID), linked
 * social logins and socials, organizations and their members. Passkeys don't
 * move; the users who had one are listed for the notice after the move.
 *
 * Rows that can't move as they are become blockers. The export refuses to
 * produce a document while there are any, unless asked to leave them out.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import type { Pool, PoolClient } from "pg";
import { decrypt } from "@/lib/encryption";
import {
  SOCIAL_LIMITS,
  type SocialLink,
  type SocialProvider,
  isBase32Secret,
  isSkippedProvider,
  isSocialProvider,
  isValidOstheliaUsername,
  ostheliaName,
  parseRecoveryCodes,
  pronounsText,
  splitOrganizationSocials,
  splitUserSocials,
} from "./mapping";

/** Encrypts a value the way Osthelia ID stores 2FA secrets and backup codes, and decrypts it again for the verification. */
export interface OstheliaCipher {
  encrypt(plaintext: string): Promise<string>;
  decrypt(ciphertext: string): Promise<string>;
}

export type ExportedUser = {
  id: string;
  /** Lowercased: Osthelia ID looks emails up lowercased. */
  email: string;
  emailVerified: boolean;
  name: string;
  /** As the user typed it; Osthelia ID stores it lowercased plus this form for display. */
  username: string | null;
  image: string | null;
  pronouns: string | null;
  bio: string | null;
  createdAt: string;
  /** GC-Stats' last sign-in, else the creation time: the user's last visit to GC-Stats for Osthelia ID's `user_site`. */
  lastSeenAt: string;
  /** bcrypt, copied unchanged. Osthelia ID checks it with bcrypt and rehashes it at the next sign-in. */
  passwordHash: string | null;
  /** Both encrypted for Osthelia ID. The secret is `base32:<secret>`, the codes a JSON array of the unused codes. */
  twoFactor: { secret: string; backupCodes: string } | null;
  socials: SocialLink[];
  accounts: { provider: SocialProvider; accountId: string; providerUsername: string | null }[];
};

export type ExportedOrganization = {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  socials: SocialLink[];
  countryCode: string | null;
  secondaryCountryCode: string | null;
  members: { userId: string; role: "owner" | "member" }[];
};

export type IssueCode =
  | "missing_email"
  | "duplicate_email"
  | "email_taken_in_osthelia"
  | "missing_name"
  | "duplicate_username"
  | "username_taken_in_osthelia"
  | "unknown_pronouns"
  | "unknown_login_provider"
  | "linked_account_taken_in_osthelia"
  | "two_factor_without_secret"
  | "two_factor_unreadable"
  | "two_factor_cipher_missing"
  | "invalid_socials"
  | "slug_taken_in_osthelia"
  | "username_breaks_rules"
  | "social_too_long"
  | "too_many_socials"
  | "unconfirmed_two_factor_dropped"
  | "login_provider_skipped"
  | "name_from_username"
  | "member_left_out";

export type Issue = { code: IssueCode; userId?: string; organizationId?: string; detail?: string };

export type ExportReport = {
  counts: {
    users: number;
    usersWithPassword: number;
    usersWithTwoFactor: number;
    linkedAccounts: Record<SocialProvider, number>;
    socials: number;
    organizations: number;
    members: number;
    owners: number;
    /** Users who had a GC-Stats passkey. Passkeys don't move; these users get the notice. */
    passkeyUsers: number;
    /** Had a passkey and nothing else to sign in with (no password, no linked login). They reset their password by email. */
    passkeyOnlyUsers: number;
  };
  /** Rows that can't move as they are. */
  blockers: Issue[];
  /** Rows that move, with something worth knowing. */
  warnings: Issue[];
  /** Users and organizations left out because of a blocker (only with `skipBlocked`). */
  skipped: { users: string[]; organizations: string[] };
};

export type ExportDocument = {
  format: "gc-stats-osthelia-export";
  version: 1;
  exportedAt: string;
  users: ExportedUser[];
  organizations: ExportedOrganization[];
  /** Every user who had a GC-Stats passkey, for the notice after the move. */
  passkeyUserIds: string[];
  report: ExportReport;
};

type SourceUser = {
  id: string;
  email: string | null;
  email_verified: Date | null;
  name: string | null;
  username: string | null;
  image: string | null;
  password_hash: string | null;
  pronouns: number | null;
  bio: string | null;
  socials: unknown;
  two_factor_secret: string | null;
  two_factor_recovery_codes: string | null;
  two_factor_confirmed_at: Date | null;
  created_at: Date;
  last_login_at: Date | null;
};
type SourceAccount = { user_id: string; type: string; provider: string; provider_account_id: string; provider_username: string | null };
type SourceOrganization = {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  socials: unknown;
  country_code: string | null;
  secondary_country_code: string | null;
};
type SourceAccess = { organization_id: string; user_id: string; is_owner: boolean };

export type SourceData = {
  users: SourceUser[];
  accounts: SourceAccount[];
  passkeyUserIds: string[];
  organizations: SourceOrganization[];
  access: SourceAccess[];
};

/** One consistent, read-only snapshot of everything the export needs. */
export async function readSource(source: Pool): Promise<SourceData> {
  const client = await source.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const users = await client.query<SourceUser>(
      `SELECT id, email, email_verified, name, username, image, password_hash, pronouns, bio, socials,
              two_factor_secret, two_factor_recovery_codes, two_factor_confirmed_at, created_at, last_login_at
       FROM users ORDER BY created_at, id`,
    );
    const accounts = await client.query<SourceAccount>(
      `SELECT user_id, type, provider, provider_account_id, provider_username FROM accounts ORDER BY user_id, provider, provider_account_id`,
    );
    const passkeys = await client.query<{ user_id: string }>(`SELECT DISTINCT user_id FROM authenticators ORDER BY user_id`);
    const organizations = await client.query<SourceOrganization>(
      `SELECT id::text AS id, name, slug, bio, socials, rtrim(country_code) AS country_code, rtrim(secondary_country_code) AS secondary_country_code
       FROM organizations ORDER BY id`,
    );
    const access = await client.query<SourceAccess>(
      `SELECT organization_id::text AS organization_id, user_id, is_owner FROM organization_access ORDER BY organization_id, id`,
    );
    await client.query("COMMIT");
    return {
      users: users.rows,
      accounts: accounts.rows,
      passkeyUserIds: passkeys.rows.map((row) => row.user_id),
      organizations: organizations.rows,
      access: access.rows,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** What already exists in the Osthelia ID database under another ID: an import would collide with it. */
export type TargetTaken = {
  emails: Map<string, string>;
  usernames: Map<string, string>;
  linkedAccounts: Map<string, string>;
  slugs: Map<string, string>;
};

function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

/** When the user was last seen on GC-Stats: the last sign-in, else the creation. */
export const lastSeen = (user: Pick<SourceUser, "created_at" | "last_login_at">) =>
  user.last_login_at && user.last_login_at > user.created_at ? user.last_login_at : user.created_at;

const accountKey = (provider: string, accountId: string) => `${provider}:${accountId}`;

export async function readTargetTaken(target: Pool | PoolClient): Promise<TargetTaken> {
  const users = await target.query<{ id: string; email: string; username: string | null }>(
    `SELECT id, lower(email) AS email, lower(username) AS username FROM "user"`,
  );
  const accounts = await target.query<{ user_id: string; provider_id: string; account_id: string }>(
    `SELECT user_id, provider_id, account_id FROM account WHERE provider_id <> 'credential'`,
  );
  const organizations = await target.query<{ id: string; slug: string }>(`SELECT id, slug FROM organization`);
  return {
    emails: new Map(users.rows.map((row) => [row.email, row.id])),
    usernames: new Map(users.rows.filter((row) => row.username !== null).map((row) => [row.username!, row.id])),
    linkedAccounts: new Map(accounts.rows.map((row) => [accountKey(row.provider_id, row.account_id), row.user_id])),
    slugs: new Map(organizations.rows.map((row) => [row.slug, row.id])),
  };
}

const takenByOther = (taken: Map<string, string>, key: string, id: string) => {
  const owner = taken.get(key);
  return owner !== undefined && owner !== id;
};

function duplicates(values: (string | null)[]) {
  const seen = new Map<string, number>();
  for (const value of values) if (value !== null) seen.set(value, (seen.get(value) ?? 0) + 1);
  return new Set([...seen].filter(([, count]) => count > 1).map(([value]) => value));
}

function checkSocials(links: SocialLink[], invalidKeys: string[], at: Pick<Issue, "userId" | "organizationId">, blockers: Issue[], warnings: Issue[]) {
  if (invalidKeys.length) blockers.push({ code: "invalid_socials", ...at, detail: invalidKeys.join(", ") });
  if (links.length > SOCIAL_LIMITS.count) warnings.push({ code: "too_many_socials", ...at, detail: String(links.length) });
  for (const link of links) {
    if (link.handle.length > SOCIAL_LIMITS.handle || link.platform.length > SOCIAL_LIMITS.platform) {
      warnings.push({ code: "social_too_long", ...at, detail: link.platform });
    }
  }
}

/** Decrypts GC-Stats' 2FA, checks it, and encrypts it for Osthelia ID. Problems go to `blockers`. */
async function exportTwoFactor(user: SourceUser, cipher: OstheliaCipher | undefined, blockers: Issue[]): Promise<ExportedUser["twoFactor"]> {
  let secret: string;
  let codes: string[] | undefined;
  try {
    secret = decrypt(user.two_factor_secret!);
    codes = user.two_factor_recovery_codes === null ? [] : parseRecoveryCodes(decrypt(user.two_factor_recovery_codes));
  } catch {
    blockers.push({ code: "two_factor_unreadable", userId: user.id, detail: "decryption failed" });
    return null;
  }
  if (!isBase32Secret(secret) || codes === undefined) {
    blockers.push({ code: "two_factor_unreadable", userId: user.id, detail: "unexpected format" });
    return null;
  }
  if (!cipher) {
    blockers.push({ code: "two_factor_cipher_missing", userId: user.id });
    return null;
  }
  return { secret: await cipher.encrypt(`base32:${secret}`), backupCodes: await cipher.encrypt(JSON.stringify(codes)) };
}

export type ExportOptions = {
  /** Osthelia ID's 2FA encryption. Without it, every user with 2FA is a blocker. */
  cipher?: OstheliaCipher;
  /** What already exists in Osthelia ID, so collisions are found before the import. */
  taken?: TargetTaken;
  /** Leave blocked users and organizations out instead of refusing. For dry runs only. */
  skipBlocked?: boolean;
  now?: Date;
};

export class ExportBlockedError extends Error {
  constructor(readonly report: ExportReport) {
    super(`The export has ${report.blockers.length} blocker(s); fix them, or pass skipBlocked for a dry run`);
  }
}

export async function buildExport(data: SourceData, options: ExportOptions = {}): Promise<ExportDocument> {
  const taken = options.taken ?? { emails: new Map(), usernames: new Map(), linkedAccounts: new Map(), slugs: new Map() };
  const blockers: Issue[] = [];
  const warnings: Issue[] = [];

  const accountsByUser = groupBy(data.accounts, (account) => account.user_id);
  const passkeyUsers = new Set(data.passkeyUserIds);
  const duplicateEmails = duplicates(data.users.map((user) => user.email?.toLowerCase() ?? null));
  const duplicateUsernames = duplicates(data.users.map((user) => user.username?.toLowerCase() ?? null));

  const exported: ExportedUser[] = [];
  const blockedUsers = new Set<string>();
  for (const user of data.users) {
    const own: Issue[] = [];
    const at = { userId: user.id };
    const email = user.email?.trim().toLowerCase() ?? "";
    if (!email) own.push({ code: "missing_email", ...at });
    else if (duplicateEmails.has(email)) own.push({ code: "duplicate_email", ...at });
    else if (takenByOther(taken.emails, email, user.id)) own.push({ code: "email_taken_in_osthelia", ...at });

    const name = ostheliaName(user);
    if (name === undefined) own.push({ code: "missing_name", ...at });
    else if (name !== user.name) warnings.push({ code: "name_from_username", ...at });

    const username = user.username;
    if (username !== null) {
      if (duplicateUsernames.has(username.toLowerCase())) own.push({ code: "duplicate_username", ...at });
      else if (takenByOther(taken.usernames, username.toLowerCase(), user.id)) own.push({ code: "username_taken_in_osthelia", ...at });
      if (!isValidOstheliaUsername(username)) warnings.push({ code: "username_breaks_rules", ...at });
    }

    const pronouns = pronounsText(user.pronouns);
    if (pronouns === undefined) own.push({ code: "unknown_pronouns", ...at, detail: String(user.pronouns) });

    const accounts: ExportedUser["accounts"] = [];
    for (const account of accountsByUser.get(user.id) ?? []) {
      // Passkey logins (Auth.js keeps one `webauthn` account per passkey) don't move.
      if (account.type === "webauthn") continue;
      if (isSkippedProvider(account.provider)) {
        warnings.push({ code: "login_provider_skipped", ...at, detail: account.provider });
        continue;
      }
      if (!isSocialProvider(account.provider)) {
        own.push({ code: "unknown_login_provider", ...at, detail: account.provider });
        continue;
      }
      if (takenByOther(taken.linkedAccounts, accountKey(account.provider, account.provider_account_id), user.id)) {
        own.push({ code: "linked_account_taken_in_osthelia", ...at, detail: account.provider });
      }
      accounts.push({ provider: account.provider, accountId: account.provider_account_id, providerUsername: account.provider_username });
    }

    const { links: socials, invalidKeys } = splitUserSocials(user.socials);
    checkSocials(socials, invalidKeys, at, own, warnings);

    // GC-Stats only enforces 2FA once the setup is confirmed; an unfinished setup never gated sign-in.
    let twoFactor: ExportedUser["twoFactor"] = null;
    if (user.two_factor_confirmed_at) {
      if (user.two_factor_secret === null) own.push({ code: "two_factor_without_secret", ...at });
      else twoFactor = await exportTwoFactor(user, options.cipher, own);
    } else if (user.two_factor_secret !== null) {
      warnings.push({ code: "unconfirmed_two_factor_dropped", ...at });
    }

    if (own.length) {
      blockers.push(...own);
      blockedUsers.add(user.id);
      continue;
    }
    exported.push({
      id: user.id,
      email,
      emailVerified: user.email_verified !== null,
      name: name!,
      username,
      image: user.image,
      pronouns: pronouns ?? null,
      bio: user.bio,
      createdAt: user.created_at.toISOString(),
      lastSeenAt: lastSeen(user).toISOString(),
      passwordHash: user.password_hash,
      twoFactor,
      socials,
      accounts,
    });
  }

  const accessByOrganization = groupBy(data.access, (access) => access.organization_id);
  const organizations: ExportedOrganization[] = [];
  const blockedOrganizations: string[] = [];
  for (const organization of data.organizations) {
    const own: Issue[] = [];
    const at = { organizationId: organization.id };
    if (takenByOther(taken.slugs, organization.slug, organization.id)) own.push({ code: "slug_taken_in_osthelia", ...at });
    const { links: socials, invalidKeys } = splitOrganizationSocials(organization.socials);
    checkSocials(socials, invalidKeys, at, own, warnings);
    if (own.length) {
      blockers.push(...own);
      blockedOrganizations.push(organization.id);
      continue;
    }
    const members: ExportedOrganization["members"] = [];
    for (const access of accessByOrganization.get(organization.id) ?? []) {
      if (blockedUsers.has(access.user_id)) {
        warnings.push({ code: "member_left_out", organizationId: organization.id, userId: access.user_id });
        continue;
      }
      members.push({ userId: access.user_id, role: access.is_owner ? "owner" : "member" });
    }
    organizations.push({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      bio: organization.bio,
      socials,
      countryCode: organization.country_code,
      secondaryCountryCode: organization.secondary_country_code,
      members,
    });
  }

  const linkedAccounts = { discord: 0, twitch: 0, twitter: 0 };
  for (const user of exported) for (const account of user.accounts) linkedAccounts[account.provider]++;
  const withPassword = new Set(data.users.filter((user) => user.password_hash !== null).map((user) => user.id));
  const hasOtherLogin = (userId: string) =>
    withPassword.has(userId) || (accountsByUser.get(userId) ?? []).some((account) => isSocialProvider(account.provider));
  const members = organizations.flatMap((organization) => organization.members);

  const report: ExportReport = {
    counts: {
      users: exported.length,
      usersWithPassword: exported.filter((user) => user.passwordHash !== null).length,
      usersWithTwoFactor: exported.filter((user) => user.twoFactor !== null).length,
      linkedAccounts,
      socials: exported.reduce((sum, user) => sum + user.socials.length, 0),
      organizations: organizations.length,
      members: members.length,
      owners: members.filter((member) => member.role === "owner").length,
      passkeyUsers: passkeyUsers.size,
      passkeyOnlyUsers: [...passkeyUsers].filter((userId) => !hasOtherLogin(userId)).length,
    },
    blockers,
    warnings,
    skipped: { users: [...blockedUsers], organizations: blockedOrganizations },
  };
  if (blockers.length && !options.skipBlocked) throw new ExportBlockedError(report);

  return {
    format: "gc-stats-osthelia-export",
    version: 1,
    exportedAt: (options.now ?? new Date()).toISOString(),
    users: exported,
    organizations,
    passkeyUserIds: data.passkeyUserIds,
    report,
  };
}
