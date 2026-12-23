/**
 * Export, import and verification against two real, local databases: one with
 * GC-Stats' schema and one migrated with Osthelia ID's schema. Both are
 * emptied by these tests, so never point them at anything but throwaway
 * databases. Skipped unless both URLs are set:
 *
 *   OSTHELIA_MIGRATION_TEST_GC_STATS_URL   GC-Stats schema (packages/db migrations applied)
 *   OSTHELIA_MIGRATION_TEST_OSTHELIA_URL   Osthelia ID schema
 */
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { generateSecret } from "otplib";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { encrypt } from "@/lib/encryption";
import { symmetricDecrypt } from "better-auth/crypto";
import { ostheliaCipher } from "./cipher";
import { ExportBlockedError, buildExport, readSource, readTargetTaken } from "./export";
import { MissingSiteError, importExport } from "./import";
import { verifyImport } from "./verify";

const sourceUrl = process.env.OSTHELIA_MIGRATION_TEST_GC_STATS_URL;
const targetUrl = process.env.OSTHELIA_MIGRATION_TEST_OSTHELIA_URL;

// Osthelia ID's real 2FA encryption, with a test-only BETTER_AUTH_SECRET.
const ostheliaSecret = "test-only-osthelia-better-auth-secret-0123456789";
const testCipher = ostheliaCipher(ostheliaSecret);

const ids = { alice: crypto.randomUUID(), bob: crypto.randomUUID(), carol: crypto.randomUUID(), dave: crypto.randomUUID() };
const totpSecret = generateSecret();
const recoveryCodes = ["abcde-12345", "fghij-67890"];

describe.skipIf(!sourceUrl || !targetUrl)("GC-Stats to Osthelia ID migration", () => {
  let source: pg.Pool;
  let target: pg.Pool;
  let aliceHash: string;

  beforeAll(async () => {
    process.env.AUTH_SECRET ??= "test-only-gc-stats-auth-secret-0123456789";
    source = new pg.Pool({ connectionString: sourceUrl });
    target = new pg.Pool({ connectionString: targetUrl });
    await target.query(
      `INSERT INTO site (id, host, slug, name, home_url, email_from, default_locale) VALUES ($1, 'gc-stats.test', 'gc-stats', 'GC-Stats', 'https://gc-stats.test', 'no-reply@gc-stats.test', 'en')
       ON CONFLICT (slug) DO NOTHING`,
      [crypto.randomUUID()],
    );
    aliceHash = await bcrypt.hash("alice password", 4);
  });

  afterAll(async () => {
    await Promise.all([source?.end(), target?.end()]);
  });

  beforeEach(async () => {
    await source.query(`TRUNCATE users, organizations CASCADE`);
    await target.query(`TRUNCATE "user", organization CASCADE`);
    await target.query(`SELECT setval('organization_id_seq', 1, false)`);

    // Alice: password and confirmed 2FA, mixed-case email and username, socials, pronouns 0.
    await source.query(
      `INSERT INTO users (id, name, username, email, email_verified, image, password_hash, pronouns, bio, socials,
                          two_factor_secret, two_factor_recovery_codes, two_factor_confirmed_at, created_at, last_login_at)
       VALUES ($1, 'Alice', 'Alice_GC', 'Alice@Example.test', now(), 'https://cdn.discordapp.com/avatars/1/a.png', $2, 0, 'Bio',
               $3, $4, $5, now(), '2025-03-04T05:06:07.891Z', '2026-11-01T10:00:00.000Z')`,
      [
        ids.alice,
        aliceHash,
        { discord: "https://discord.gg/alice", twitter: "https://x.com/alice" },
        encrypt(totpSecret),
        encrypt(JSON.stringify(recoveryCodes)),
      ],
    );
    // Bob: Discord and Twitch only, pronouns not set, a passkey too.
    await source.query(`INSERT INTO users (id, name, username, email, pronouns) VALUES ($1, 'Bob', 'bob', 'bob@example.test', NULL)`, [ids.bob]);
    await source.query(
      `INSERT INTO accounts (user_id, type, provider, provider_account_id, provider_username, access_token)
       VALUES ($1, 'oauth', 'discord', '111', 'bobby', 'secret-token'), ($1, 'oauth', 'twitch', '222', NULL, NULL)`,
      [ids.bob],
    );
    // Carol: only a passkey, and no name: the username stands in for it.
    await source.query(`INSERT INTO users (id, name, username, email) VALUES ($1, NULL, 'carol', 'carol@example.test')`, [ids.carol]);
    await source.query(`INSERT INTO accounts (user_id, type, provider, provider_account_id) VALUES ($1, 'webauthn', 'webauthn', 'carol-key')`, [ids.carol]);
    for (const user of [ids.bob, ids.carol]) {
      await source.query(
        `INSERT INTO authenticators (credential_id, user_id, provider_account_id, credential_public_key, counter, credential_device_type, credential_backed_up)
         VALUES ($1, $2, 'key', 'cHVibGlj', 0, 'singleDevice', false)`,
        [crypto.randomUUID(), user],
      );
    }
    // Dave: an unfinished 2FA setup, which never gated sign-in.
    await source.query(
      `INSERT INTO users (id, name, username, email, password_hash, two_factor_secret) VALUES ($1, 'Dave', 'dave', 'dave@example.test', $2, $3)`,
      [ids.dave, aliceHash, encrypt(generateSecret())],
    );

    await source.query(
      `INSERT INTO organizations (id, name, slug, socials, country_code, bio) VALUES (42, 'Org', 'org', '{"website":"https://org.example","twitter":"https://x.com/org"}', 'FRA', 'About'),
                                                                               (7, 'Small', 'small', '{}', NULL, NULL)`,
    );
    await source.query(`INSERT INTO organization_access (user_id, organization_id, is_owner) VALUES ($1, 42, true), ($2, 42, false)`, [ids.alice, ids.bob]);
  });

  const exportNow = async (options: Parameters<typeof buildExport>[1] = {}) =>
    buildExport(await readSource(source), { cipher: testCipher, taken: await readTargetTaken(target), ...options });

  it("exports, imports and verifies every user and organization", async () => {
    const document = await exportNow();
    expect(document.report.blockers).toEqual([]);
    expect(document.report.counts).toMatchObject({
      users: 4,
      usersWithPassword: 2,
      usersWithTwoFactor: 1,
      linkedAccounts: { discord: 1, twitch: 1, twitter: 0 },
      organizations: 2,
      members: 2,
      owners: 1,
      passkeyUsers: 2,
      passkeyOnlyUsers: 1,
    });
    expect(document.report.warnings).toEqual(
      expect.arrayContaining([
        { code: "unconfirmed_two_factor_dropped", userId: ids.dave },
        { code: "name_from_username", userId: ids.carol },
      ]),
    );
    expect(document.report.warnings).toHaveLength(2);
    expect(document.passkeyUserIds.sort()).toEqual([ids.bob, ids.carol].sort());
    expect(JSON.stringify(document)).not.toContain(totpSecret);

    await importExport(target, document);
    const report = await verifyImport(source, target, { cipher: testCipher });
    expect(report.mismatches).toEqual([]);
    expect(report.unchecked).toEqual([]);
    expect(report.twoFactorChecked).toBe(1);
    expect(report.passed).toBe(true);

    const {
      rows: [alice],
    } = await target.query(`SELECT email, username, display_username, pronouns, email_ever_verified, two_factor_enabled FROM "user" WHERE id = $1`, [
      ids.alice,
    ]);
    expect(alice).toEqual({
      email: "alice@example.test",
      username: "alice_gc",
      display_username: "Alice_GC",
      pronouns: "She/her",
      email_ever_verified: true,
      two_factor_enabled: true,
    });
    const { rows: credential } = await target.query(`SELECT password FROM account WHERE user_id = $1 AND provider_id = 'credential'`, [ids.alice]);
    expect(await bcrypt.compare("alice password", credential[0].password)).toBe(true);
    const { rows: tokens } = await target.query(`SELECT count(*)::int AS count FROM account WHERE access_token IS NOT NULL OR refresh_token IS NOT NULL`);
    expect(tokens[0].count).toBe(0);
    const { rows: passkeys } = await target.query(`SELECT count(*)::int AS count FROM passkey`);
    expect(passkeys[0].count).toBe(0);
    const { rows: dave } = await target.query(`SELECT count(*)::int AS count FROM two_factor WHERE user_id = $1`, [ids.dave]);
    expect(dave[0].count).toBe(0);
    const { rows: organization } = await target.query(`SELECT socials, country_code FROM organization WHERE id = '42'`);
    expect(organization[0]).toEqual({
      socials: [
        { platform: "twitter", handle: "https://x.com/org" },
        { platform: "website", handle: "https://org.example" },
      ],
      country_code: "FRA",
    });
  });

  it("moves the organization sequence past the highest imported ID", async () => {
    await importExport(target, await exportNow());
    const { rows } = await target.query(`SELECT nextval('organization_id_seq')::text AS next`);
    expect(rows[0].next).toBe("43");
  });

  it("can run again and ends in the same state, following changes in GC-Stats", async () => {
    await importExport(target, await exportNow());
    await source.query(`UPDATE users SET name = 'Alice Renamed', socials = '{}' WHERE id = $1`, [ids.alice]);
    await source.query(`DELETE FROM organization_access WHERE user_id = $1`, [ids.bob]);
    await importExport(target, await exportNow());

    const report = await verifyImport(source, target, { cipher: testCipher });
    expect(report.mismatches).toEqual([]);
    expect(report.passed).toBe(true);
    const { rows } = await target.query(
      `SELECT (SELECT count(*) FROM "user")::int AS users, (SELECT count(*) FROM account)::int AS accounts, (SELECT count(*) FROM two_factor)::int AS two_factor,
              (SELECT count(*) FROM user_social)::int AS socials, (SELECT count(*) FROM member)::int AS members`,
    );
    expect(rows[0]).toEqual({ users: 4, accounts: 4, two_factor: 1, socials: 0, members: 1 });
  });

  it("finds a changed field", async () => {
    await importExport(target, await exportNow());
    await target.query(`UPDATE "user" SET name = 'Someone else' WHERE id = $1`, [ids.bob]);
    await target.query(`UPDATE two_factor SET secret = $1 WHERE user_id = $2`, [await testCipher.encrypt(`base32:${generateSecret()}`), ids.alice]);
    const report = await verifyImport(source, target, { cipher: testCipher });
    expect(report.passed).toBe(false);
    expect(report.mismatches).toEqual(
      expect.arrayContaining([
        { userId: ids.bob, field: "name" },
        { userId: ids.alice, field: "twoFactorCode" },
      ]),
    );
  });

  it("counts 2FA as unchecked without the cipher", async () => {
    await importExport(target, await exportNow());
    const report = await verifyImport(source, target);
    expect(report.unchecked).toEqual([{ userId: ids.alice, field: "twoFactor" }]);
    expect(report.passed).toBe(false);
  });

  it("refuses to export what can't move, and leaves it out only when asked", async () => {
    await source.query(`UPDATE users SET email = NULL WHERE id = $1`, [ids.carol]);
    await source.query(`INSERT INTO accounts (user_id, type, provider, provider_account_id) VALUES ($1, 'oauth', 'github', 'x')`, [ids.dave]);
    await target.query(`INSERT INTO "user" (id, name, email, username) VALUES ($1, 'Osthelia user', 'bob@example.test', 'someone')`, [crypto.randomUUID()]);
    await target.query(`INSERT INTO organization (id, name, slug, created_at) VALUES ('900', 'Other', 'small', now())`);

    const error = await exportNow().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ExportBlockedError);
    expect((error as ExportBlockedError).report.blockers).toEqual(
      expect.arrayContaining([
        { code: "missing_email", userId: ids.carol },
        { code: "unknown_login_provider", userId: ids.dave, detail: "github" },
        { code: "email_taken_in_osthelia", userId: ids.bob },
        { code: "slug_taken_in_osthelia", organizationId: "7" },
      ]),
    );

    const document = await exportNow({ skipBlocked: true });
    expect(document.users.map((user) => user.id)).toEqual([ids.alice]);
    expect(document.organizations.map((organization) => organization.id)).toEqual(["42"]);
    expect(document.organizations[0]!.members).toEqual([{ userId: ids.alice, role: "owner" }]);
    expect(document.report.skipped).toEqual({ users: expect.arrayContaining([ids.bob, ids.carol, ids.dave]), organizations: ["7"] });
  });

  it("stores 2FA the way Osthelia ID reads it with its secret", async () => {
    await importExport(target, await exportNow());
    const { rows } = await target.query(`SELECT secret, backup_codes FROM two_factor WHERE user_id = $1`, [ids.alice]);
    expect(await symmetricDecrypt({ key: ostheliaSecret, data: rows[0].secret })).toBe(`base32:${totpSecret}`);
    expect(JSON.parse(await symmetricDecrypt({ key: ostheliaSecret, data: rows[0].backup_codes }))).toEqual(recoveryCodes);
  });

  it("uses the username as the name when there is none", async () => {
    await importExport(target, await exportNow());
    const { rows } = await target.query(`SELECT name FROM "user" WHERE id = $1`, [ids.carol]);
    expect(rows[0].name).toBe("carol");
  });

  it("leaves Logto logins out with a warning", async () => {
    await source.query(`INSERT INTO accounts (user_id, type, provider, provider_account_id) VALUES ($1, 'oidc', 'logto', 'x')`, [ids.bob]);
    const document = await exportNow();
    expect(document.report.blockers).toEqual([]);
    expect(document.report.warnings).toContainEqual({ code: "login_provider_skipped", userId: ids.bob, detail: "logto" });
    await importExport(target, document);
    expect((await verifyImport(source, target, { cipher: testCipher })).passed).toBe(true);
    const { rows } = await target.query(`SELECT count(*)::int AS count FROM account WHERE provider_id = 'logto'`);
    expect(rows[0].count).toBe(0);
  });

  it("links every imported user to GC-Stats' site, keeping later visits on re-runs", async () => {
    await importExport(target, await exportNow());
    const site = `(SELECT id FROM site WHERE slug = 'gc-stats')`;
    const read = async () =>
      (
        await target.query(
          `SELECT user_id, to_char(first_seen_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS first, to_char(last_seen_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS last
           FROM user_site WHERE site_id = ${site} ORDER BY user_id`,
        )
      ).rows;
    const rows = await read();
    expect(rows).toHaveLength(4);
    expect(rows.find((row) => row.user_id === ids.alice)).toEqual({ user_id: ids.alice, first: "2025-03-04T05:06:07.891", last: "2026-11-01T10:00:00.000" });

    await target.query(`UPDATE user_site SET last_seen_at = '2030-01-01' WHERE user_id = $1`, [ids.bob]);
    await importExport(target, await exportNow());
    expect((await read()).find((row) => row.user_id === ids.bob)?.last).toBe("2030-01-01T00:00:00.000");
    expect((await verifyImport(source, target, { cipher: testCipher })).passed).toBe(true);

    await target.query(`DELETE FROM user_site WHERE user_id = $1`, [ids.carol]);
    const report = await verifyImport(source, target, { cipher: testCipher });
    expect(report.mismatches).toEqual([{ userId: ids.carol, field: "gcStatsSite" }]);
    expect(report.counts.gcStatsSiteLinks).toEqual({ gcStats: 4, osthelia: 3 });
  });

  it("refuses to import without GC-Stats' site row, and writes nothing", async () => {
    const document = await exportNow();
    const client = await target.connect();
    try {
      await client.query("BEGIN");
      await client.query(`UPDATE site SET slug = 'renamed-for-test' WHERE slug = 'gc-stats'`);
      await client.query("COMMIT");
      await expect(importExport(target, document)).rejects.toBeInstanceOf(MissingSiteError);
      const { rows } = await target.query(`SELECT count(*)::int AS count FROM "user"`);
      expect(rows[0].count).toBe(0);
    } finally {
      await client.query(`UPDATE site SET slug = 'gc-stats' WHERE slug = 'renamed-for-test'`);
      client.release();
    }
  });

  it("blocks 2FA users when there is no cipher", async () => {
    const document = await exportNow({ cipher: undefined, skipBlocked: true });
    expect(document.report.blockers).toEqual([{ code: "two_factor_cipher_missing", userId: ids.alice }]);
  });
});
