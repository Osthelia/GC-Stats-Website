/**
 * GC-Stats - open-coverage module
 *
 * GC Stats as an Open Coverage platform: the tournament sites it follows, the
 * links to their tournaments with the last state read from them, and how their
 * ids map to GC Stats rows. Nothing here is public, an admin applies the data.
 * Open Coverage 1 covers Valorant only, so local ids are `val_*` or `people` ids.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { pgTable, bigserial, bigint, text, boolean, jsonb, timestamp, index, uniqueIndex, primaryKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { valorantTables } from "./game-tables";

export const openCoverageSites = pgTable(
  "open_coverage_sites",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    origin: text("origin").notNull(),
    name: text("name").notNull(),
    dataLicenseName: text("data_license_name").notNull(),
    dataLicenseUrl: text("data_license_url").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("open_coverage_sites_origin_unique").on(t.origin)],
);

export const openCoverageLinks = pgTable(
  "open_coverage_links",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    siteId: bigint("site_id", { mode: "number" })
      .notNull()
      .references(() => openCoverageSites.id, { onDelete: "cascade" }),
    // Ids of the site, opaque strings
    externalLinkId: text("external_link_id").notNull(),
    externalTournamentId: text("external_tournament_id").notNull(),
    tournamentUrl: text("tournament_url").notNull(),
    name: text("name").notNull(),
    status: text("status").$type<"active" | "revoked">().notNull().default("active"),
    // Last snapshot read from the site, and its hash without the generation time
    snapshot: jsonb("snapshot"),
    snapshotHash: text("snapshot_hash"),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    // Set when the site told something changed: the snapshot is to be read again from this time
    staleAt: timestamp("stale_at", { withTimezone: true }),
    lastError: text("last_error"),
    // Hash of the snapshot the admin applied last
    appliedHash: text("applied_hash"),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    tournamentId: bigint("tournament_id", { mode: "number" }).references(() => valorantTables.tournaments.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("open_coverage_links_tournament_unique").on(t.siteId, t.externalTournamentId),
    index("open_coverage_links_stale_idx")
      .on(t.staleAt)
      .where(sql`${t.staleAt} is not null`),
  ],
);

// What an id of a site stands for here. Teams and players are kept per site, so they are only matched once.
export const openCoverageMappings = pgTable(
  "open_coverage_mappings",
  {
    siteId: bigint("site_id", { mode: "number" })
      .notNull()
      .references(() => openCoverageSites.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"team" | "player" | "entrant" | "stage" | "group" | "match">().notNull(),
    externalId: text("external_id").notNull(),
    // No foreign key, a row deleted here is detected when read
    localId: bigint("local_id", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.siteId, t.kind, t.externalId] })],
);
