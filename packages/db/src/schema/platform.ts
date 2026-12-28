/**
 * GC-Stats — platform module
 *
 * Finance entries, the About page tables (sections, projects, team
 * categories/settings), activity log, external API sessions, page view tracking,
 * site wide configuration and the OpenData portal monitoring.
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import {
  pgTable,
  bigserial,
  bigint,
  text,
  char,
  boolean,
  integer,
  smallint,
  numeric,
  date,
  timestamp,
  jsonb,
  primaryKey,
  index,
  real,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const financeEntries = pgTable("finance_entries", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  entryDate: date("entry_date").notNull(),
  type: text("type").notNull(), // 'income' | 'expense'
  category: text("category").notNull(),
  label: text("label").notNull(),
  description: text("description"),
  amountUsd: numeric("amount_usd", { precision: 10, scale: 2 }).notNull(),
  amountEur: numeric("amount_eur", { precision: 10, scale: 2 }).notNull(),
  sourceUrl: text("source_url"),
});

export const aboutProjects = pgTable("about_projects", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  description: jsonb("description").notNull(),
  url: text("url"),
  logoUrl: text("logo_url"),
  order: integer("order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
});

export const aboutTeamCategories = pgTable("about_team_categories", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  key: text("key").notNull().unique(),
  label: jsonb("label").notNull(), // i18n {"fr": "...", "en": "..."}
  order: integer("order").notNull().default(0),
});

// Overrides the automatic /about team population (every user holding a
// global role, cf. getAboutTeam()) without duplicating user data — a row
// only exists once an admin has customized visibility/role/category for
// that user, absence of a row means "visible, uncategorized, default role".
export const aboutTeamMemberSettings = pgTable("about_team_member_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  categoryId: bigint("category_id", { mode: "number" }).references(() => aboutTeamCategories.id, { onDelete: "set null" }),
  displayRole: jsonb("display_role"), // i18n {"fr": "...", "en": "..."} override; null = fall back to actual RBAC role names
  isVisible: boolean("is_visible").notNull().default(true),
  order: integer("order").notNull().default(0),
});

export const activityLog = pgTable("activity_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  logName: text("log_name"),
  description: text("description").notNull(),
  subjectType: text("subject_type"),
  subjectId: text("subject_id"), // text, not bigint — some subjects are UUID-keyed
  event: text("event"),
  causerType: text("causer_type"),
  causerId: bigint("causer_id", { mode: "number" }),
  attributeChanges: jsonb("attribute_changes"),
  properties: jsonb("properties"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Login state for an external API (Leaguepedia bot). A Worker keeps nothing between requests, so the
// session cookie lives here, encrypted with apps/web/src/lib/encryption.ts.
export const externalApiSessions = pgTable("external_api_sessions", {
  service: text("service").primaryKey(), // e.g. "leaguepedia"
  cookieEncrypted: text("cookie_encrypted").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Unused, kept so the table survives a rolling deployment. To be dropped in a later release.
export const pageViews = pgTable(
  "page_views",
  {
    uri: text("uri").notNull(),
    viewedAt: date("viewed_at").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.uri, t.viewedAt] }), index("page_views_viewed_at_idx").on(t.viewedAt)],
);

// One row per visitor and day, only kept until the day is counted (see lib/visit-count.ts).
export const visitHashes = pgTable(
  "visit_hashes",
  {
    day: date("day").notNull(),
    // Keyed hash of the day, address and browser, neither can be read back.
    hash: text("hash").notNull(),
    bot: boolean("bot").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.hash] })],
);

// Site wide settings edited from /admin/settings, one JSON document per key.
export const siteConfig = pgTable("site_config", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
});

// One row per OpenData API call, written in batches (see lib/opendata/metrics.ts).
export const opendataRequestLog = pgTable(
  "opendata_request_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    dataset: text("dataset").notNull(),
    kind: text("kind").notNull(), // 'browse' | 'export'
    outcome: text("outcome").notNull(), // 'ok' | 'rate_limited' | 'shed' | 'auth_required' | 'disabled' | 'bad_request' | 'error'
    statusCode: smallint("status_code").notNull(),
    durationMs: integer("duration_ms").notNull(),
    queueMs: integer("queue_ms").notNull().default(0),
    cacheHit: boolean("cache_hit").notNull().default(false),
    rowCount: integer("row_count").notNull().default(0),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    // Keyed hash of the client IP, never the address itself.
    clientHash: char("client_hash", { length: 16 }).notNull(),
    pressure: text("pressure").notNull(), // 'normal' | 'elevated' | 'critical'
  },
  (t) => [index("opendata_request_log_created_at_idx").on(t.createdAt)],
);

// Load snapshot taken every minute by each replica: site health next to the OpenData activity.
export const opendataPressureSamples = pgTable(
  "opendata_pressure_samples",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    sampledAt: timestamp("sampled_at", { withTimezone: true }).notNull().defaultNow(),
    instance: text("instance").notNull(),
    pressure: text("pressure").notNull(),
    eventLoopLagMs: integer("event_loop_lag_ms").notNull(),
    dbPoolTotal: smallint("db_pool_total").notNull(),
    dbPoolWaiting: smallint("db_pool_waiting").notNull(),
    inFlight: smallint("in_flight").notNull(),
    queued: smallint("queued").notNull(),
    // Share of the minute under load, and the part of it during which low priority queries were running.
    raisedShare: real("raised_share").notNull().default(0),
    activeShare: real("active_share").notNull().default(0),
  },
  (t) => [index("opendata_pressure_samples_sampled_at_idx").on(t.sampledAt)],
);

// One row per Data Explorer query or question (see lib/data-explorer/guard.ts).
export const dataExplorerRequestLog = pgTable(
  "data_explorer_request_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    kind: text("kind").notNull(), // 'builder' | 'question' | 'api'
    outcome: text("outcome").notNull(), // 'ok' | 'rate_limited' | 'duration_limited' | 'concurrent' | 'shed' | 'rejected' | 'error'
    tier: text("tier").notNull(), // 'anonymous' | 'user' | 'api' | 'staff'
    durationMs: integer("duration_ms").notNull(),
    // Time spent on the database query alone, what the duration limit counts.
    queryMs: integer("query_ms").notNull().default(0),
    queueMs: integer("queue_ms").notNull().default(0),
    rowCount: integer("row_count").notNull().default(0),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    // Keyed hash of the client IP, never the address itself.
    clientHash: char("client_hash", { length: 16 }).notNull(),
    pressure: text("pressure").notNull(), // 'normal' | 'elevated' | 'critical'
  },
  (t) => [index("data_explorer_request_log_created_at_idx").on(t.createdAt)],
);
