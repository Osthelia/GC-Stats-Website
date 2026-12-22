/**
 * GC-Stats - osthelia-migration/import
 *
 * Writes an export document into the Osthelia ID database, keeping user and
 * organization IDs. One transaction: either everything is imported or
 * nothing. Re-runnable: each run brings the imported rows back to what the
 * export says (users and organizations are updated in place, their imported
 * credential, linked accounts, 2FA, socials and members replaced), so the
 * final cutover can run it again after an earlier attempt.
 *
 * Every imported user is linked to GC-Stats' site (`user_site`), so GC-Stats
 * gets their webhooks from the start.
 *
 * Writes the tables directly: no webhooks are queued and no activity is
 * logged for the import.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { ExportDocument } from "./export";
import { SOCIAL_PROVIDERS } from "./mapping";

// Osthelia ID's timestamps have no time zone and hold UTC.
const utc = (parameter: string) => `(${parameter}::timestamptz AT TIME ZONE 'UTC')`;
const NOW = "(now() AT TIME ZONE 'UTC')";

/** The slug of GC-Stats' row in Osthelia ID's `site` table. */
export const GC_STATS_SITE_SLUG = "gc-stats";

export class MissingSiteError extends Error {
  constructor() {
    super(`Osthelia ID has no site with the slug "${GC_STATS_SITE_SLUG}": add GC-Stats' site row before the import`);
  }
}

export type ImportResult = { users: number; organizations: number; members: number; organizationSequence: string | null };

export function assertExportDocument(document: unknown): asserts document is ExportDocument {
  const candidate = document as Partial<ExportDocument> | null;
  if (candidate?.format !== "gc-stats-osthelia-export" || candidate.version !== 1) throw new Error("Not a GC-Stats export for Osthelia ID (format or version)");
  if (!Array.isArray(candidate.users) || !Array.isArray(candidate.organizations)) throw new Error("The export has no users or organizations list");
}

export async function importExport(target: Pool, document: ExportDocument): Promise<ImportResult> {
  assertExportDocument(document);
  const client = await target.connect();
  try {
    await client.query("BEGIN");
    // Every imported user has used GC-Stats: the site gets their webhooks and may revoke their sessions.
    const {
      rows: [site],
    } = await client.query<{ id: string }>(`SELECT id FROM site WHERE slug = $1`, [GC_STATS_SITE_SLUG]);
    if (!site) throw new MissingSiteError();

    for (const user of document.users) {
      await client.query(
        `INSERT INTO "user" (id, name, email, email_verified, email_ever_verified, image, image_account_id, created_at, updated_at,
                             two_factor_enabled, username, display_username, pronouns, bio)
         VALUES ($1, $2, $3, $4, true, $5, NULL, ${utc("$6")}, ${NOW}, $7, lower($8), $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name, email = EXCLUDED.email, email_verified = EXCLUDED.email_verified, email_ever_verified = true,
           image = EXCLUDED.image, image_account_id = NULL, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at,
           two_factor_enabled = EXCLUDED.two_factor_enabled, username = EXCLUDED.username, display_username = EXCLUDED.display_username,
           pronouns = EXCLUDED.pronouns, bio = EXCLUDED.bio`,
        [user.id, user.name, user.email, user.emailVerified, user.image, user.createdAt, user.twoFactor !== null, user.username, user.pronouns, user.bio],
      );

      // Visits Osthelia ID recorded since an earlier run are kept: the earliest first and the latest last visit win.
      await client.query(
        `INSERT INTO user_site (user_id, site_id, first_seen_at, last_seen_at) VALUES ($1, $2, ${utc("$3")}, ${utc("$4")})
         ON CONFLICT (user_id, site_id) DO UPDATE SET
           first_seen_at = LEAST(user_site.first_seen_at, EXCLUDED.first_seen_at),
           last_seen_at = GREATEST(user_site.last_seen_at, EXCLUDED.last_seen_at)`,
        [user.id, site.id, user.createdAt, user.lastSeenAt],
      );

      await client.query(`DELETE FROM account WHERE user_id = $1 AND provider_id = ANY($2)`, [user.id, ["credential", ...SOCIAL_PROVIDERS]]);
      if (user.passwordHash !== null) {
        // Better Auth's credential row: the account ID is the user ID.
        await client.query(
          `INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
           VALUES ($1, $2, 'credential', $2, $3, ${utc("$4")}, ${NOW})`,
          [randomUUID(), user.id, user.passwordHash, user.createdAt],
        );
      }
      // Provider and provider user ID only: tokens aren't copied, the next sign-in with the provider stores fresh ones.
      for (const account of user.accounts) {
        await client.query(
          `INSERT INTO account (id, account_id, provider_id, user_id, provider_username, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, ${NOW}, ${NOW})`,
          [randomUUID(), account.accountId, account.provider, user.id, account.providerUsername],
        );
      }

      await client.query(`DELETE FROM two_factor WHERE user_id = $1`, [user.id]);
      if (user.twoFactor !== null) {
        await client.query(`INSERT INTO two_factor (id, secret, backup_codes, user_id, verified) VALUES ($1, $2, $3, $4, true)`, [
          randomUUID(),
          user.twoFactor.secret,
          user.twoFactor.backupCodes,
          user.id,
        ]);
      }

      await client.query(`DELETE FROM user_social WHERE user_id = $1`, [user.id]);
      for (const [position, social] of user.socials.entries()) {
        await client.query(`INSERT INTO user_social (id, user_id, platform, handle, position) VALUES ($1, $2, $3, $4, $5)`, [
          randomUUID(),
          user.id,
          social.platform,
          social.handle,
          position,
        ]);
      }
    }

    let members = 0;
    for (const organization of document.organizations) {
      // created_at has no GC-Stats source: it's when the organization arrived in Osthelia ID, and stays on re-runs.
      await client.query(
        `INSERT INTO organization (id, name, slug, logo, created_at, metadata, bio, socials, country_code, secondary_country_code)
         VALUES ($1, $2, $3, NULL, ${NOW}, NULL, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name, slug = EXCLUDED.slug, bio = EXCLUDED.bio, socials = EXCLUDED.socials,
           country_code = EXCLUDED.country_code, secondary_country_code = EXCLUDED.secondary_country_code`,
        [
          organization.id,
          organization.name,
          organization.slug,
          organization.bio,
          JSON.stringify(organization.socials),
          organization.countryCode,
          organization.secondaryCountryCode,
        ],
      );
      await client.query(`DELETE FROM member WHERE organization_id = $1`, [organization.id]);
      for (const member of organization.members) {
        await client.query(`INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES ($1, $2, $3, $4, ${NOW})`, [
          randomUUID(),
          organization.id,
          member.userId,
          member.role,
        ]);
        members++;
      }
    }

    // New organizations are numbered by this sequence; it must never hand out an imported number.
    const {
      rows: [highest],
    } = await client.query<{ id: string | null }>(`SELECT max(id::bigint)::text AS id FROM organization WHERE id ~ '^[0-9]+$'`);
    let organizationSequence: string | null = null;
    if (highest?.id) {
      const {
        rows: [sequence],
      } = await client.query<{ value: string }>(
        `SELECT setval('organization_id_seq', GREATEST($1::bigint, (SELECT CASE WHEN is_called THEN last_value ELSE last_value - 1 END FROM organization_id_seq)), true)::text AS value`,
        [highest.id],
      );
      organizationSequence = sequence?.value ?? null;
    }

    await client.query("COMMIT");
    return { users: document.users.length, organizations: document.organizations.length, members, organizationSequence };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
