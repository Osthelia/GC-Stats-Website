/**
 * GC-Stats — content module
 *
 * News (authors, articles, messages, relations, images), forum
 * (threads, messages, moderation suspects, user reports), emotes and
 * reactions, sanctions, change requests (with items, messages, Discord
 * notices), and the Data Explorer API keys/usage/error log tables.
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
  varchar,
  jsonb,
  boolean,
  integer,
  timestamp,
  uuid,
  unique,
  check,
  type AnyPgColumn,
  date,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./auth";
import { organizationRoles, organizations } from "./people";

// Portage direct de la V1 (pas de rework de domaine) - voir DATABASES.MD Â§6.
// Les relations polymorphes Laravel restent en discriminant type+id sans FK
// rÃ©elle, par dÃ©faut pour ces domaines pÃ©riphÃ©riques.

export const newsAuthors = pgTable("news_authors", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: text("user_id").references(() => users.id),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  bio: text("bio"),
});

// --- Forum -----------------------------------------------------------------
export const forumThreads = pgTable(
  "forum_threads",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    category: text("category").notNull(), // 'tournament' | 'match' | 'news' | 'general'
    // Game of the thread. Null for the general threads posted before the forum was split per game (Valorant's).
    game: text("game"),
    subjectType: text("subject_type"),
    subjectId: bigint("subject_id", { mode: "number" }),
    title: text("title"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  },
  (t) => [
    // One thread per subject (mirrors V1 findOrCreateThreadFor's firstOrCreate)
    // — NULLs (general category, no subject) are never considered equal by
    // Postgres, so this never limits how many general threads can exist.
    unique("forum_threads_subject_unique").on(t.game, t.subjectType, t.subjectId),
  ],
);

export const forumMessages = pgTable("forum_messages", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  threadId: bigint("thread_id", { mode: "number" })
    .notNull()
    .references(() => forumThreads.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  parentId: bigint("parent_id", { mode: "number" }).references((): AnyPgColumn => forumMessages.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const moderationSuspects = pgTable("moderation_suspects", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  source: text("source"),
  subjectType: text("subject_type"),
  subjectId: bigint("subject_id", { mode: "number" }),
  threadId: bigint("thread_id", { mode: "number" }).references(() => forumThreads.id, { onDelete: "set null" }),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  matchedTerm: text("matched_term"),
  bodySnapshot: text("body_snapshot").notNull(),
  status: text("status").notNull().default("pending"), // 'pending' | 'dismissed' | 'actioned'
  reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
});

export const userReports = pgTable("user_reports", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  reporterId: text("reporter_id").references(() => users.id, { onDelete: "set null" }),
  reportedUserId: text("reported_user_id").references(() => users.id, { onDelete: "set null" }),
  reportedMessageId: bigint("reported_message_id", { mode: "number" }).references(() => forumMessages.id, { onDelete: "set null" }),
  reactableType: text("reactable_type"),
  reactableId: bigint("reactable_id", { mode: "number" }),
  emoteId: bigint("emote_id", { mode: "number" }),
  organizationId: bigint("organization_id", { mode: "number" }).references(() => organizations.id, { onDelete: "set null" }),
  category: text("category").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"),
  reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  resolutionNote: text("resolution_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emotes = pgTable("emotes", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  name: varchar("name", { length: 80 }).notNull().unique(),
  imagePath: text("image_path").notNull(),
  source: varchar("source", { length: 40 }).notNull().default("custom"),
  isActive: boolean("is_active").notNull().default(true),
});

export const reactions = pgTable(
  "reactions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    emoteId: bigint("emote_id", { mode: "number" })
      .notNull()
      .references(() => emotes.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reactableType: text("reactable_type").notNull(),
    reactableId: bigint("reactable_id", { mode: "number" }).notNull(),
  },
  (t) => [
    // One reaction per user/emote/content (mirrors V1) — toggled, never updated.
    unique("reactions_reactable_user_emote_unique").on(t.reactableType, t.reactableId, t.userId, t.emoteId),
  ],
);

// --- Sanctions / moderation identity ----------------------------------------
export const sanctions = pgTable(
  "sanctions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    teamId: bigint("team_id", { mode: "number" }),
    // The game of the team (team ids are counted per game); null for a sanction without a team.
    game: text("game"),
    issuedBy: text("issued_by").references(() => users.id, { onDelete: "set null" }),
    type: text("type").notNull(), // 'note' | 'warning' | 'mute' | 'suspension' | 'ban'
    reason: text("reason").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by").references(() => users.id, { onDelete: "set null" }),
    transferredFrom: bigint("transferred_from", { mode: "number" }),
  },
  (t) => [check("sanctions_team_game_check", sql`(${t.teamId} IS NULL) = (${t.game} IS NULL)`)],
);

export const sanctionIdentities = pgTable("sanction_identities", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  sanctionId: bigint("sanction_id", { mode: "number" })
    .notNull()
    .references(() => sanctions.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  value: text("value").notNull(),
});

// --- Data Explorer (AI/BI feature) ------------------------------------------
export const dataExplorerApiKeys = pgTable(
  "data_explorer_api_keys",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    // A key belongs to a user or to an organization, never both.
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    organizationId: bigint("organization_id", { mode: "number" }).references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    keyEncrypted: text("key_encrypted").notNull(),
    linkedAt: timestamp("linked_at", { withTimezone: true }).notNull().defaultNow(),
    lastValidatedAt: timestamp("last_validated_at", { withTimezone: true }),
    lastValidationStatus: text("last_validation_status"),
  },
  (t) => [
    unique("data_explorer_api_keys_user_provider_unique").on(t.userId, t.provider),
    unique("data_explorer_api_keys_org_provider_unique").on(t.organizationId, t.provider),
    check("data_explorer_api_keys_owner_check", sql`(${t.userId} IS NULL) <> (${t.organizationId} IS NULL)`),
  ],
);

// Who in an organization may spend its questions, and how much each of them.
// Owners always may, a row on their account only limits them. A row with neither
// account nor role is the default of every member, replaced by their role rows.
export const dataExplorerOrgGrants = pgTable(
  "data_explorer_org_grants",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    organizationId: bigint("organization_id", { mode: "number" })
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    roleId: bigint("role_id", { mode: "number" }).references(() => organizationRoles.id, { onDelete: "cascade" }),
    // ExplorerLimit[], see apps/web/src/lib/data-explorer/org-rules.ts. Empty means no limit of its own.
    limits: jsonb("limits").notNull().default([]),
  },
  (t) => [
    unique("data_explorer_org_grants_user_unique").on(t.organizationId, t.userId),
    unique("data_explorer_org_grants_role_unique").on(t.organizationId, t.roleId),
    uniqueIndex("data_explorer_org_grants_default_unique")
      .on(t.organizationId)
      .where(sql`${t.userId} IS NULL AND ${t.roleId} IS NULL`),
    check("data_explorer_org_grants_target_check", sql`${t.userId} IS NULL OR ${t.roleId} IS NULL`),
  ],
);

// Members who may not use one key of their organization, whatever their access rule.
export const dataExplorerOrgKeyBlocks = pgTable(
  "data_explorer_org_key_blocks",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    keyId: bigint("key_id", { mode: "number" })
      .notNull()
      .references(() => dataExplorerApiKeys.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [unique("data_explorer_org_key_blocks_unique").on(t.keyId, t.userId)],
);

// Questions paid by an organization, per member and UTC day.
export const dataExplorerOrgUsages = pgTable(
  "data_explorer_org_usages",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    organizationId: bigint("organization_id", { mode: "number" })
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    platformRequestsCount: integer("platform_requests_count").notNull().default(0),
    orgKeyRequestsCount: integer("org_key_requests_count").notNull().default(0),
  },
  (t) => [unique("data_explorer_org_usages_unique").on(t.organizationId, t.userId, t.day)],
);

export const dataExplorerUsages = pgTable("data_explorer_usages", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  platformRequestsCount: integer("platform_requests_count").notNull().default(0),
  personalRequestsCount: integer("personal_requests_count").notNull().default(0),
});

export const dataExplorerErrorLogs = pgTable("data_explorer_error_logs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  requestId: uuid("request_id").notNull().unique(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  source: text("source").notNull(),
  requestPayload: jsonb("request_payload"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  httpStatus: integer("http_status"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
