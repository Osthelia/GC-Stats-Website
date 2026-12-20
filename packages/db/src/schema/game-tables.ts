/**
 * GC-Stats — game tables module
 *
 * Tables that exist once per game (`val_*` and `lol_*`), built by one
 * factory so both games share the exact same columns. Valorant also owns
 * the maps/stats and veto tables, LoL owns its series games and what was
 * played in them (`lol_games`, players, teams, draft).
 *
 * @copyright Copyright (c) 2026 Osthelia — GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { sql, eq } from "drizzle-orm";
import {
  pgTable,
  pgView,
  serial,
  bigserial,
  bigint,
  integer,
  smallint,
  text,
  varchar,
  jsonb,
  boolean,
  date,
  timestamp,
  numeric,
  char,
  real,
  uuid,
  primaryKey,
  unique,
  uniqueIndex,
  index,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { daterange, jsonbValue } from "./custom-types";
import { users } from "./auth";
import { organizations, sharedPeople } from "./people";
import { newsAuthors, newsLanguages } from "./content";
import { containerTypeEnum, matchStatusEnum, slotEnum, matchResultEnum, seedSourceEnum, entryStatusEnum, stageStatusEnum } from "./bracket";
import { pickemScoringModeEnum, pickemRewardKindEnum, pickemGroupPickModeEnum } from "./pickem";
import { type GameSlug } from "../game";

type GamePrefix = "val" | "lol";

/** Machine translations of the English source, per locale. */
export type ResourceTranslations = Record<string, { title?: string; description?: string }>;

// Riot (Valorant) and VLR ids, only the Valorant profile has them.
function valPersonColumns() {
  return {
    valId: text("val_id").unique(), // Riot puuid, null for people who never played competitively
    // No longer used, the esports accounts are rows of `val_person_esports_accounts`. To drop in a later release.
    esportsValId: text("esports_val_id").unique(),
    vlrId: integer("vlr_id"),
  };
}

// `mapIdRef` is only given for Valorant, the only game with a maps table.
export function defineGameTables<const P extends GamePrefix>(p: P, mapIdRef?: () => AnyPgColumn) {
  const teams = pgTable(
    `${p}_teams` as `${P}_teams`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      name: text("name").notNull(),
      shortName: varchar("short_name", { length: 10 }),
      countryCode: char("country_code", { length: 3 }),
      // Second nationality — dual citizenship, same alpha-3/"INT" vocabulary as
      // countryCode. Display fuses both flags diagonally (CountryFlag), never a
      // second independent identifier.
      secondaryCountryCode: char("secondary_country_code", { length: 3 }),
      socials: jsonb("socials").notNull().default({}),
      bio: text("bio"),
      vlrId: integer("vlr_id"),
      isActive: boolean("is_active").notNull().default(true),
      // Out-of-coverage opponent (mix tournament): shown on its matches only.
      isGhost: boolean("is_ghost").notNull().default(false),
      maxPermissions: jsonb("max_permissions"),
      tags: jsonb("tags"),
      liquipediaLink: text("liquipedia_link"),
      // Set when data was imported from Liquipedia: shows the attribution footer on the public page.
      liquipediaSourced: boolean("liquipedia_sourced").notNull().default(false),
      // Organization running this team: the org then has no public page of its own
      // (its members show as the team's staff) and gets an automatic /dashboard
      // access scoped to the streams of this team's matches. One org can own several teams.
      organizationId: bigint("organization_id", { mode: "number" }).references((): AnyPgColumn => organizations.id, { onDelete: "set null" }),
    },
    (t) => [index(`${p}_teams_organization_id_idx`).on(t.organizationId)],
  );

  // Liquipedia page name <-> GC Stats team, strictly one to one: used to write
  // {{TeamOpponent|...}} in generated wikicode and to recognise teams on import.
  const liquipediaTeamNames = pgTable(
    `${p}_liquipedia_team_names` as `${P}_liquipedia_team_names`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      teamId: bigint("team_id", { mode: "number" })
        .notNull()
        .unique()
        .references(() => teams.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [uniqueIndex(`${p}_liquipedia_team_names_name_lower_unique`).on(sql`lower(${t.name})`)],
  );

  const teamNameHistory = pgTable(
    `${p}_team_name_history` as `${P}_team_name_history`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      teamId: bigint("team_id", { mode: "number" })
        .notNull()
        .references(() => teams.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      period: daterange("period").notNull(),
      isVisible: boolean("is_visible").notNull().default(true),
    },
    (t) => [index(`${p}_team_name_history_team_id_idx`).on(t.teamId)],
  );

  // The identity is shared by every game (`people`), this is the part that only concerns this
  // game. A row means the person exists in this game: public pages and searches of the game
  // only list people who have one. Valorant alone has Riot and VLR ids. A League person's Riot
  // accounts are rows of `lol_person_accounts`.
  const personProfiles = pgTable(`${p}_person_profiles` as `${P}_person_profiles`, {
    personId: bigint("person_id", { mode: "number" })
      .primaryKey()
      .references(() => sharedPeople.id, { onDelete: "cascade" }),
    isActive: boolean("is_active").notNull().default(true),
    // Out-of-coverage player (mix tournament): shown on its matches only.
    isGhost: boolean("is_ghost").notNull().default(false),
    liquipediaLink: text("liquipedia_link"),
    // Set when data was imported from Liquipedia: shows the attribution footer on the public page.
    liquipediaSourced: boolean("liquipedia_sourced").notNull().default(false),
    ...(p === "val" ? valPersonColumns() : ({} as ReturnType<typeof valPersonColumns>)),
  });

  // Read model of a person in this game (identity + profile), same columns the old per-game
  // people table had. Read only: writes go to `sharedPeople` and `personProfiles`.
  const people = pgView(`${p}_people` as `${P}_people`).as((qb) =>
    qb
      .select({
        id: sharedPeople.id,
        handle: sharedPeople.handle,
        aliases: sharedPeople.aliases,
        firstName: sharedPeople.firstName,
        lastName: sharedPeople.lastName,
        countryCode: sharedPeople.countryCode,
        secondaryCountryCode: sharedPeople.secondaryCountryCode,
        pronouns: sharedPeople.pronouns,
        birthDate: sharedPeople.birthDate,
        bio: sharedPeople.bio,
        socials: sharedPeople.socials,
        userId: sharedPeople.userId,
        isActive: personProfiles.isActive,
        isGhost: personProfiles.isGhost,
        liquipediaLink: personProfiles.liquipediaLink,
        liquipediaSourced: personProfiles.liquipediaSourced,
        valId: p === "val" ? personProfiles.valId : (sql<string | null>`NULL::text`.as("val_id") as unknown as typeof personProfiles.valId),
        esportsValId:
          p === "val" ? personProfiles.esportsValId : (sql<string | null>`NULL::text`.as("esports_val_id") as unknown as typeof personProfiles.esportsValId),
        vlrId: p === "val" ? personProfiles.vlrId : (sql<number | null>`NULL::integer`.as("vlr_id") as unknown as typeof personProfiles.vlrId),
      })
      .from(sharedPeople)
      .innerJoin(personProfiles, eq(personProfiles.personId, sharedPeople.id)),
  );

  // Name used for a person in generated Liquipedia wikicode, one to one. A person can
  // be exported without owning a Liquipedia page, so this is not tied to `liquipedia_link`.
  const liquipediaPersonNames = pgTable(
    `${p}_liquipedia_person_names` as `${P}_liquipedia_person_names`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      personId: bigint("person_id", { mode: "number" })
        .notNull()
        .unique()
        .references(() => sharedPeople.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [uniqueIndex(`${p}_liquipedia_person_names_name_lower_unique`).on(sql`lower(${t.name})`)],
  );

  // A team's real, continuous roster over time (players, but also
  // coach/manager/analyst - just a different `role` value, see DATABASES.MD
  // Â§3.2). NOT what determines who played a given tournament - see
  // entrant_members in bracket.ts for that.
  const rosterMemberships = pgTable(`${p}_roster_memberships` as `${P}_roster_memberships`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    personId: bigint("person_id", { mode: "number" })
      .notNull()
      .references(() => sharedPeople.id, { onDelete: "cascade" }),
    teamId: bigint("team_id", { mode: "number" })
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("player"), // 'player' | 'player-igl' | 'sub' | 'coach' | 'assistant coach' | 'performance coach' | 'analyst' | 'manager'
    period: daterange("period").notNull(),
    // True once the person left the team. An open period with has_left = true means the end date is unknown.
    hasLeft: boolean("has_left").notNull().default(false),
    // Nullable: still on the roster (period stays open) but currently inactive
    // (injury, break, ...) as of this date. Replaces V1's role-suffix
    // convention ('player-inactive' as a distinct role value + stint-merging
    // logic to display it) with a plain column — same information, no
    // parallel role vocabulary to keep in sync.
    inactiveSince: date("inactive_since"),
    // Where the arrival / departure was announced: a link, or a plain text option (see lib/roster-source.ts). Converted to a Liquipedia reference in transfers.
    joinSource: text("join_source"),
    leftSource: text("left_source"),
    // EXCLUDE USING gist (person_id, team_id, role, period) added in drizzle/0000_squashed_baseline.sql
    // - same person can hold two DIFFERENT roles concurrently, not the same role twice overlapping.
    // Entries left with an unknown end date (open period + has_left) are excluded from it, see 0042.
  });

  // Purely a public "who's part of this org" credit roster (people, not
  // accounts) — mirrors a team roster, editable only from /admin. Carries NO
  // access/permission meaning: a person listed here (even role='owner') may
  // have no user account at all, or a user account with zero /dashboard
  // access. /dashboard access is a completely separate concept, see
  // organization_access below — deliberate split requested explicitly
  // (2026-09-13): "les membres... sont un visuel (comme player)".
  const organizationMemberships = pgTable(`${p}_organization_memberships` as `${P}_organization_memberships`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    personId: bigint("person_id", { mode: "number" })
      .notNull()
      .references(() => sharedPeople.id, { onDelete: "cascade" }),
    organizationId: bigint("organization_id", { mode: "number" })
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // 'admin' | 'caster' | 'observer' | 'producer' | 'editor' | ...
    period: daterange("period").notNull(),
    // EXCLUDE USING gist (person_id, organization_id, role, period) added in 0000_squashed_baseline.sql
  });

  // Replaces staff_assignments (Laravel morph, no FK integrity). Scope
  // discriminant is exactly-one-of the nullable FKs below, enforced by a
  // CHECK (num_nonnulls(...) = 1) added in drizzle/0000_squashed_baseline.sql -
  // same pattern as entrants.kind / stage_qualifications.
  const productionCredits = pgTable(
    `${p}_production_credits` as `${P}_production_credits`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      personId: bigint("person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id, { onDelete: "cascade" }),
      organizationId: bigint("organization_id", { mode: "number" }).references(() => organizations.id, { onDelete: "set null" }),
      role: text("role").notNull(), // 'caster' | 'analyst' | 'host' | 'observer' | 'organizer' | 'producer' | 'editor' | 'photographer' | 'translator' | 'referee' | ...
      titleOverride: text("title_override"),
      tournamentId: bigint("tournament_id", { mode: "number" }), // FK added once tournaments exists (bracket.ts) - see 0000_squashed_baseline.sql
      stageId: bigint("stage_id", { mode: "number" }),
      containerId: bigint("container_id", { mode: "number" }),
      matchId: bigint("match_id", { mode: "number" }),
      mapId: bigint("map_id", { mode: "number" }),
    },
    (t) => [index(`${p}_production_credits_tournament_id_idx`).on(t.tournamentId), index(`${p}_production_credits_match_id_idx`).on(t.matchId)],
  );

  const pointTypes = pgTable(`${p}_point_types` as `${P}_point_types`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    name: text("name").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
  });

  const tournaments = pgTable(
    `${p}_tournaments` as `${P}_tournaments`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      name: text("name").notNull(),
      region: text("region"),
      category: text("category"),
      prizePool: text("prize_pool"),
      location: text("location"),
      // Both null = date unknown. Only an end date alone is not allowed; a start date alone shows its month.
      startDate: date("start_date"),
      endDate: date("end_date"),
      status: text("status").notNull().default("upcoming"), // 'upcoming' | 'live' | 'finished'
      description: text("description"),
      // Extra search terms (abbreviations, former names) matched by the searches.
      keywords: text("keywords").array().notNull().default([]),
      active: boolean("active").notNull().default(false),
      // Uncovered tournament (mix) holding a GC team's match: only the match is
      // public, the tournament has no page and stays out of every listing.
      isGhost: boolean("is_ghost").notNull().default(false),
      // Official circuit or community event, used by the webhook filters.
      isOfficial: boolean("is_official").notNull().default(true),
      liquipediaLink: text("liquipedia_link"),
      socials: jsonb("socials").notNull().default({}),
      playerPovPhrase: text("player_pov_phrase"),
      pointTypeId: bigint("point_type_id", { mode: "number" }).references(() => pointTypes.id, { onDelete: "set null" }),
      // Organization shown as the tournament's organizer.
      organizerOrganizationId: bigint("organizer_organization_id", { mode: "number" }).references(() => organizations.id, { onDelete: "set null" }),
      // Enabled by a site admin, then managed by the organizer from the dashboard.
      vetoEnabled: boolean("veto_enabled").notNull().default(false),
      createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
      index(`${p}_tournaments_active_start_date_idx`).on(t.active, t.startDate),
      index(`${p}_tournaments_organizer_organization_id_idx`).on(t.organizerOrganizationId),
    ],
  );

  // Mirrors component-registry selections (veto system, standings calculator,
  // auth provider, ...) — absence of a row for a `kind` is a valid state.
  const tournamentComponents = pgTable(`${p}_tournament_components` as `${P}_tournament_components`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tournamentId: bigint("tournament_id", { mode: "number" })
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 64 }).notNull(),
    componentId: varchar("component_id", { length: 64 }).notNull(),
    enabled: boolean("enabled").notNull().default(true),
    config: jsonb("config"),
  });

  const stages = pgTable(
    `${p}_stages` as `${P}_stages`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      tournamentId: bigint("tournament_id", { mode: "number" })
        .notNull()
        .references(() => tournaments.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      sequenceOrder: integer("sequence_order").notNull(),
      status: stageStatusEnum("status").notNull().default("pending"),
      startDate: date("start_date"),
      endDate: date("end_date"),
      // Public-visibility toggle, mirrors tournaments.active — unlike that
      // column this defaults to true (not false): existing stages must stay
      // visible after this column is added, only an explicit deactivation
      // should hide one going forward. Purely a display switch, never gates
      // admin editing.
      active: boolean("active").notNull().default(true),
      liquipediaLink: text("liquipedia_link"),
      // Points the tournament's point type awards a team for each match it wins in this stage (0 = none).
      matchWinPoints: integer("match_win_points").notNull().default(0),
    },
    (t) => [index(`${p}_stages_tournament_id_idx`).on(t.tournamentId)],
  );

  const stageContainers = pgTable(
    `${p}_stage_containers` as `${P}_stage_containers`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      stageId: bigint("stage_id", { mode: "number" })
        .notNull()
        .references(() => stages.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      containerType: containerTypeEnum("container_type").notNull(),
      // Set (container_type 'set') holding this container, null for a container at the root of its stage.
      parentId: bigint("parent_id", { mode: "number" }).references((): AnyPgColumn => stageContainers.id, { onDelete: "cascade" }),
      config: jsonb("config").notNull().default({}),
      status: stageStatusEnum("status").notNull().default("pending"),
      // Position within its stage, set by the admin (ties broken by id).
      displayOrder: integer("display_order").notNull().default(0),
      // Liquipedia bracket template (`Bracket/8U4L2DSL1D`) this container is drawn with.
      liquipediaBracketTemplate: text("liquipedia_bracket_template"),
      // Sets only: which Riot client serves their games, empty until the first one is imported.
      riotClient: text("riot_client").$type<"esports" | "region">(),
    },
    (t) => [
      check(`${p}_stage_containers_riot_client_check`, sql`${t.riotClient} IS NULL OR ${t.riotClient} IN ('esports', 'region')`),
      index(`${p}_stage_containers_stage_id_idx`).on(t.stageId),
      index(`${p}_stage_containers_parent_id_idx`).on(t.parentId),
    ],
  );

  // --- Entrants -------------------------------------------------------------
  // GC-Stats never uses kind='player' — a Valorant tournament always registers
  // by team. Kept in the shared type only for BRACKT's future solo-game use.
  // See DATABASES.MD §2.3. CHECK (exactly one of team_id/player_id per kind)
  // added in drizzle/0000_squashed_baseline.sql.
  const entrants = pgTable(
    `${p}_entrants` as `${P}_entrants`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      tournamentId: bigint("tournament_id", { mode: "number" })
        .notNull()
        .references(() => tournaments.id, { onDelete: "cascade" }),
      kind: text("kind").notNull(), // 'team' | 'player' | 'placeholder' — GC-Stats only ever writes 'team'/'placeholder'
      teamId: bigint("team_id", { mode: "number" }).references(() => teams.id),
      playerId: bigint("player_id", { mode: "number" }).references(() => sharedPeople.id),
      displayName: text("display_name").notNull(), // snapshot at registration time, survives a later team rename
      seed: integer("seed"),
      // When false, the source is derived from the qualification rules at read time
      // and the two columns below are ignored; when true they are the admin's choice.
      qualificationSourceManual: boolean("qualification_source_manual").notNull().default(false),
      qualificationSourceType: text("qualification_source_type"), // 'tournament' | 'invite' | 'points'
      qualificationSourceTournamentId: bigint("qualification_source_tournament_id", { mode: "number" }).references(() => tournaments.id, {
        onDelete: "set null",
      }),
      qualificationSourcePointTypeId: bigint("qualification_source_point_type_id", { mode: "number" }).references(() => pointTypes.id, {
        onDelete: "set null",
      }),
      // Secret of the team's public veto link, valid for the whole tournament.
      vetoToken: text("veto_token").unique(),
      // Disqualified from the whole tournament: hidden from its tables, team lists and pick'em, never counted as an
      // opponent in a Buchholz. Its matches stay, and a win against it still counts as a win.
      disqualified: boolean("disqualified").notNull().default(false),
      createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index(`${p}_entrants_tournament_id_idx`).on(t.tournamentId), index(`${p}_entrants_team_id_idx`).on(t.teamId)],
  );

  // The roster locked in for THIS tournament — distinct from the team's
  // ongoing roster (rosterMemberships). See DATABASES.MD §2.3bis.
  const entrantMembers = pgTable(
    `${p}_entrant_members` as `${P}_entrant_members`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id, { onDelete: "cascade" }),
      personId: bigint("person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id, { onDelete: "cascade" }),
      role: text("role").notNull().default("player"), // 'player' | 'stand_in' | 'coach' | 'manager' | 'analyst' | ...
      isStarter: boolean("is_starter").notNull().default(true),
    },
    (t) => [unique(`${p}_entrant_members_entrant_person_role_unique`).on(t.entrantId, t.personId, t.role)],
  );

  const groupEntries = pgTable(
    `${p}_group_entries` as `${P}_group_entries`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      containerId: bigint("container_id", { mode: "number" })
        .notNull()
        .references(() => stageContainers.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id, { onDelete: "cascade" }),
      seed: integer("seed"),
      wins: integer("wins").notNull().default(0),
      losses: integer("losses").notNull().default(0),
      buchholz: integer("buchholz").notNull().default(0), // hundredths, no float
      roundDiff: integer("round_diff").notNull().default(0),
      hadBye: boolean("had_bye").notNull().default(false),
      status: entryStatusEnum("status").notNull().default("active"),
    },
    (t) => [index(`${p}_group_entries_container_id_idx`).on(t.containerId)],
  );

  const containerStandingsRules = pgTable(`${p}_container_standings_rules` as `${P}_container_standings_rules`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    containerId: bigint("container_id", { mode: "number" })
      .notNull()
      .references(() => stageContainers.id, { onDelete: "cascade" }),
    criteria: jsonb("criteria").notNull(), // ordered, e.g. ["buchholz", "round_diff", "seed"]
  });

  const matches = pgTable(
    `${p}_matches` as `${P}_matches`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      containerId: bigint("container_id", { mode: "number" })
        .notNull()
        .references(() => stageContainers.id, { onDelete: "cascade" }),
      round: integer("round").notNull(),
      // Row position within its (container, round) column on the admin bracket
      // editor canvas — purely a manual layout hint (null = auto-placed in the
      // next free row), never read by the bracket engine or the public/pickem/
      // admin-viewer canvases (those derive their own row from the graph shape,
      // cf. lib/bracket-layout.ts).
      displayOrder: integer("display_order"),
      label: text("label"),
      bestOf: integer("best_of").notNull().default(1),
      status: matchStatusEnum("status").notNull().default("pending"),
      entrantAId: bigint("entrant_a_id", { mode: "number" }).references(() => entrants.id),
      entrantBId: bigint("entrant_b_id", { mode: "number" }).references(() => entrants.id),
      scoreA: integer("score_a"),
      scoreB: integer("score_b"),
      winnerId: bigint("winner_id", { mode: "number" }).references(() => entrants.id),
      scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
      patch: text("patch"),
      // Drives the optional "forfeit win" point value in a group container's
      // points-based tiebreaker (apps/web/src/lib/bracket/points.ts) — a
      // forfeited match still has a winnerId, this just flags that the win
      // didn't come from actually playing it out.
      isForfeit: boolean("is_forfeit").notNull().default(false),
    },
    (t) => [
      index(`${p}_matches_container_id_idx`).on(t.containerId),
      index(`${p}_matches_entrant_a_id_idx`).on(t.entrantAId),
      index(`${p}_matches_entrant_b_id_idx`).on(t.entrantBId),
    ],
  );

  const matchSeeds = pgTable(
    `${p}_match_seeds` as `${P}_match_seeds`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      matchId: bigint("match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      slot: slotEnum("slot").notNull(),
      sourceType: seedSourceEnum("source_type").notNull(),
      sourceRef: jsonb("source_ref").notNull(), // {seed:3} | {containerId,rank} | {} (bye) | {qualificationId}
    },
    (t) => [index(`${p}_match_seeds_match_id_idx`).on(t.matchId)],
  );

  const bracketEdges = pgTable(
    `${p}_bracket_edges` as `${P}_bracket_edges`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      fromMatchId: bigint("from_match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      fromResult: matchResultEnum("from_result").notNull(),
      toMatchId: bigint("to_match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      toSlot: slotEnum("to_slot").notNull(),
    },
    (t) => [index(`${p}_bracket_edges_from_match_id_idx`).on(t.fromMatchId), index(`${p}_bracket_edges_to_match_id_idx`).on(t.toMatchId)],
  );

  // Stage-level qualification/advancement rules — ported from V1
  // phase_qualifications (see DATABASES.MD §2.6). CHECK (exactly one of
  // source_container_id/source_match_id) added in 0000_squashed_baseline.sql.
  const stageQualifications = pgTable(
    `${p}_stage_qualifications` as `${P}_stage_qualifications`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      sourceContainerId: bigint("source_container_id", { mode: "number" }).references(() => stageContainers.id, { onDelete: "cascade" }),
      rankFrom: integer("rank_from"),
      rankTo: integer("rank_to"),
      sourceMatchId: bigint("source_match_id", { mode: "number" }).references(() => matches.id, { onDelete: "cascade" }),
      outcome: matchResultEnum("outcome"),
      destinationType: text("destination_type").notNull(), // 'container' | 'placement'
      // Tournament a 'container' rule advances into. Always set for such a rule, even without a destination container (the
      // phase is not decided yet); then it is the only link to the tournament.
      destinationTournamentId: bigint("destination_tournament_id", { mode: "number" }).references(() => tournaments.id, { onDelete: "cascade" }),
      destinationContainerId: bigint("destination_container_id", { mode: "number" }).references(() => stageContainers.id, { onDelete: "cascade" }), // may be in ANOTHER tournament
      placement: integer("placement"),
      placementLabel: text("placement_label"),
      points: integer("points"),
      cashPrizeAmount: numeric("cash_prize_amount", { precision: 12, scale: 2 }),
      cashPrizeCurrency: varchar("cash_prize_currency", { length: 8 }), // symbol (€, $, £, ...), not an ISO code
    },
    (t) => [index(`${p}_stage_qualifications_source_container_id_idx`).on(t.sourceContainerId)],
  );

  const qualificationResults = pgTable(
    `${p}_qualification_results` as `${P}_qualification_results`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      qualificationId: bigint("qualification_id", { mode: "number" })
        .notNull()
        .references(() => stageQualifications.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id, { onDelete: "cascade" }),
      rank: integer("rank"),
    },
    (t) => [
      index(`${p}_qualification_results_entrant_id_idx`).on(t.entrantId),
      unique(`${p}_qualification_results_qualification_entrant_unique`).on(t.qualificationId, t.entrantId),
    ],
  );

  const pointEntries = pgTable(`${p}_point_entries` as `${P}_point_entries`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    teamId: bigint("team_id", { mode: "number" })
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    pointTypeId: bigint("point_type_id", { mode: "number" })
      .notNull()
      .references(() => pointTypes.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(), // signed ledger entry, SUM not counter
    qualificationResultId: bigint("qualification_result_id", { mode: "number" }).references(() => qualificationResults.id, { onDelete: "cascade" }),
    // Manual adjustment: the reason is shown publicly, the category (free text) names the ranking column it lands in.
    reason: text("reason"),
    category: text("category").notNull().default(""),
    awardedAt: date("awarded_at").notNull().defaultNow(),
  });

  const news = pgTable(
    `${p}_news` as `${P}_news`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      authorId: bigint("author_id", { mode: "number" }).references(() => newsAuthors.id),
      // Organizations replace V1's news_publishers (same real ids already) — an
      // org with the 'media'/'production' tag doubles as an outlet, no separate
      // publisher entity needed.
      organizationId: bigint("organization_id", { mode: "number" }).references(() => organizations.id, { onDelete: "set null" }),
      lang: varchar("lang", { length: 10 })
        .notNull()
        .default("en")
        .references(() => newsLanguages.code),
      title: text("title").notNull(),
      slug: text("slug").notNull().unique(),
      excerpt: text("excerpt"),
      content: text("content").notNull(),
      imageCover: text("image_cover"),
      // 'draft' | 'in_review' | 'changes_requested' | 'approved' | 'published' | 'archived'.
      // The review states only ever apply to an organization-scoped article
      // (organization.news.edit submits, organization.news.review approves or
      // requests changes, organization.news.publish puts an approved article
      // live) — an individual /dashboard/author article has a single trusted
      // actor and always goes straight draft -> published, see resolveScope in
      // actions/dashboard-news.ts.
      status: text("status").notNull().default("draft"),
      isFeatured: boolean("is_featured").notNull().default(false),
      showOnHome: boolean("show_on_home").notNull().default(true),
      // A future publishedAt is how "schedule this for later" is represented —
      // status flips to 'published' immediately once approved, but every public
      // read site also requires publishedAt <= now() (see news-page-data.ts and
      // friends), so a future timestamp keeps it invisible until due without
      // needing any background job to flip a status flag.
      publishedAt: timestamp("published_at", { withTimezone: true }),
      submittedBy: text("submitted_by").references(() => users.id, { onDelete: "set null" }),
      submittedAt: timestamp("submitted_at", { withTimezone: true }),
      reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
      reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
      createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index(`${p}_news_home_idx`).on(t.showOnHome, t.status, t.publishedAt)],
  );

  // Private conversation attached to one article — visible only to whoever can
  // reach its /dashboard editor (never public). Doubles as the audit trail for
  // the approval workflow: a status transition (submit/approve/request
  // changes/publish) posts a system row here alongside free-text comments,
  // distinguished by `type`, mirroring change_request_messages' own
  // comment/system split above.
  const newsMessages = pgTable(`${p}_news_messages` as `${P}_news_messages`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    newsId: bigint("news_id", { mode: "number" })
      .notNull()
      .references(() => news.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    type: text("type").notNull().default("comment"), // 'comment' | 'submitted' | 'approved' | 'changes_requested' | 'published' | 'scheduled' | 'unpublished'
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  });

  const newsRelations = pgTable(
    `${p}_news_relations` as `${P}_news_relations`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      newsId: bigint("news_id", { mode: "number" })
        .notNull()
        .references(() => news.id, { onDelete: "cascade" }),
      relatableType: text("relatable_type").notNull(), // 'team' | 'person' | 'tournament'
      relatableId: bigint("relatable_id", { mode: "number" }).notNull(),
    },
    (t) => [index(`${p}_news_relations_relatable_idx`).on(t.relatableType, t.relatableId)],
  );

  const newsImages = pgTable(`${p}_news_images` as `${P}_news_images`, {
    id: uuid("id").primaryKey().defaultRandom(),
    newsId: bigint("news_id", { mode: "number" }).references(() => news.id, { onDelete: "set null" }),
    authorId: bigint("author_id", { mode: "number" }).references(() => newsAuthors.id, { onDelete: "set null" }),
  });

  // --- Change requests (crowdsourced edits) -----------------------------------
  const changeRequests = pgTable(`${p}_change_requests` as `${P}_change_requests`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    subjectType: text("subject_type").notNull(),
    subjectId: bigint("subject_id", { mode: "number" }).notNull(),
    requestedBy: text("requested_by").references(() => users.id, { onDelete: "set null" }),
    reason: text("reason"),
    status: text("status").notNull().default("pending"),
    closedBy: text("closed_by").references(() => users.id, { onDelete: "set null" }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    sanctionedAt: timestamp("sanctioned_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  });

  const changeRequestItems = pgTable(`${p}_change_request_items` as `${P}_change_request_items`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    changeRequestId: bigint("change_request_id", { mode: "number" })
      .notNull()
      .references(() => changeRequests.id, { onDelete: "cascade" }),
    field: text("field").notNull(),
    oldValue: jsonbValue("old_value"),
    newValue: jsonbValue("new_value"),
    status: text("status").notNull().default("pending"),
    resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolutionNote: text("resolution_note"),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    applyError: text("apply_error"),
  });

  const changeRequestMessages = pgTable(`${p}_change_request_messages` as `${P}_change_request_messages`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    changeRequestId: bigint("change_request_id", { mode: "number" })
      .notNull()
      .references(() => changeRequests.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    type: text("type").notNull().default("comment"),
    body: text("body").notNull(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
  });

  // One row per change request awaiting its Discord decision notice. Every
  // item resolution that closes the request upserts this (pushing scheduledAt
  // forward), so several items resolved close together coalesce into a single
  // Discord message instead of one per item — see lib/notify.ts and
  // scheduled-jobs/jobs/flush-change-request-discord-notices.ts.
  const changeRequestDiscordNotices = pgTable(`${p}_change_request_discord_notices` as `${P}_change_request_discord_notices`, {
    changeRequestId: bigint("change_request_id", { mode: "number" })
      .primaryKey()
      .references(() => changeRequests.id, { onDelete: "cascade" }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  });

  const streamChannels = pgTable(`${p}_stream_channels` as `${P}_stream_channels`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    organizationId: bigint("organization_id", { mode: "number" }).references(() => organizations.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    platform: text("platform").notNull(), // 'youtube' | 'twitch' | 'tiktok' | 'kick'
    type: text("type").notNull().default("official"), // 'official' | 'watchparty'
    url: text("url").notNull(),
    languageCode: char("language_code", { length: 5 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
  });

  const matchStreams = pgTable(
    `${p}_match_streams` as `${P}_match_streams`,
    {
      matchId: bigint("match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      streamChannelId: bigint("stream_channel_id", { mode: "number" })
        .notNull()
        .references(() => streamChannels.id, { onDelete: "cascade" }),
    },
    (t) => [primaryKey({ columns: [t.matchId, t.streamChannelId] })],
  );

  const vods = pgTable(
    `${p}_vods` as `${P}_vods`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      matchId: bigint("match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      mapId: mapIdRef ? bigint("map_id", { mode: "number" }).references(mapIdRef, { onDelete: "set null" }) : bigint("map_id", { mode: "number" }), // null = whole-match VOD
      organizationId: bigint("organization_id", { mode: "number" }).references(() => organizations.id, { onDelete: "set null" }),
      url: text("url").notNull(),
      languageCode: char("language_code", { length: 5 }).notNull(),
    },
    (t) => [index(`${p}_vods_match_id_idx`).on(t.matchId)],
  );

  const matchPlayerPovs = pgTable(
    `${p}_match_player_povs` as `${P}_match_player_povs`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      matchId: bigint("match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" }).notNull(),
      personId: bigint("person_id", { mode: "number" }).references(() => sharedPeople.id, { onDelete: "cascade" }), // null = the team's own channel
      twitchLogin: text("twitch_login").notNull(),
      title: text("title"),
      url: text("url").notNull(),
      lastSeenLiveAt: timestamp("last_seen_live_at", { withTimezone: true }),
    },
    (t) => [unique(`${p}_match_player_povs_match_login_unique`).on(t.matchId, t.twitchLogin)],
  );

  // Per-stage (phase) pick'em configuration, admin only. Predictions open at
  // `opensAt`; they close at the stage's own earliest match `scheduledAt`
  // (computed at read time from `matches`, never stored — a match can be
  // rescheduled after this row is created). In "matches" group mode, each
  // group match locks on its own and only bracket picks keep a stage deadline.
  const pickemStageSettings = pgTable(
    `${p}_pickem_stage_settings` as `${P}_pickem_stage_settings`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      stageId: bigint("stage_id", { mode: "number" })
        .notNull()
        .references(() => stages.id, { onDelete: "cascade" }),
      enabled: boolean("enabled").notNull().default(false),
      opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
      groupPickMode: pickemGroupPickModeEnum("group_pick_mode").notNull().default("standings"),
      // Scoring rules the stage is scored with, so a rules change never rewrites past leaderboards (1: legacy, 2: current).
      scoringVersion: integer("scoring_version").notNull().default(2),
    },
    (t) => [unique(`${p}_pickem_stage_settings_stage_unique`).on(t.stageId)],
  );

  // A group is scoped to one tournament — its leaderboard spans every
  // pick'em-enabled stage of that tournament only.
  const pickemGroups = pgTable(
    `${p}_pickem_groups` as `${P}_pickem_groups`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      tournamentId: bigint("tournament_id", { mode: "number" })
        .notNull()
        .references(() => tournaments.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      ownerUserId: text("owner_user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      scoringMode: pickemScoringModeEnum("scoring_mode").notNull().default("default"),
      joinCode: varchar("join_code", { length: 12 }).notNull(),
      createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [unique(`${p}_pickem_groups_join_code_unique`).on(t.joinCode)],
  );

  const pickemGroupMembers = pgTable(
    `${p}_pickem_group_members` as `${P}_pickem_group_members`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      groupId: bigint("group_id", { mode: "number" })
        .notNull()
        .references(() => pickemGroups.id, { onDelete: "cascade" }),
      userId: text("user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [unique(`${p}_pickem_group_members_group_user_unique`).on(t.groupId, t.userId)],
  );

  // Custom points for one phase of a group — a row only exists when the group
  // opted into scoringMode='custom' for that stage. Missing row (default mode,
  // or custom mode without an explicit override yet) falls back to
  // lib/pickem/scoring.ts::DEFAULT_PICKEM_SCORING.
  const pickemGroupPhasePoints = pgTable(
    `${p}_pickem_group_phase_points` as `${P}_pickem_group_phase_points`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      groupId: bigint("group_id", { mode: "number" })
        .notNull()
        .references(() => pickemGroups.id, { onDelete: "cascade" }),
      stageId: bigint("stage_id", { mode: "number" })
        .notNull()
        .references(() => stages.id, { onDelete: "cascade" }),
      teamCorrectPoints: integer("team_correct_points").notNull(),
      outcomeCorrectPoints: integer("outcome_correct_points").notNull(),
      advancementPerRoundPoints: integer("advancement_per_round_points").notNull(),
      standingRankPoints: integer("standing_rank_points").notNull(),
      groupMatchPoints: integer("group_match_points").notNull().default(3),
    },
    (t) => [unique(`${p}_pickem_group_phase_points_group_stage_unique`).on(t.groupId, t.stageId)],
  );

  // One predicted winner per bracket-container match, or per group-container
  // match in "matches" group mode. Locked once the stage's pick'em window
  // closes, or when the group match itself starts — enforced in
  // lib/pickem/pickem-data.ts, not by a DB constraint (the lock deadline
  // moves with matches.scheduledAt).
  const pickemMatchPicks = pgTable(
    `${p}_pickem_match_picks` as `${P}_pickem_match_picks`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      userId: text("user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      stageId: bigint("stage_id", { mode: "number" })
        .notNull()
        .references(() => stages.id, { onDelete: "cascade" }),
      matchId: bigint("match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      predictedWinnerEntrantId: bigint("predicted_winner_entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id, { onDelete: "cascade" }),
      updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [unique(`${p}_pickem_match_picks_user_match_unique`).on(t.userId, t.matchId)],
  );

  // One predicted final rank per entrant of a group/Swiss/round-robin
  // container — "1er/2e/3e/etc", not a match by match prediction.
  const pickemStandingPicks = pgTable(
    `${p}_pickem_standing_picks` as `${P}_pickem_standing_picks`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      userId: text("user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      stageId: bigint("stage_id", { mode: "number" })
        .notNull()
        .references(() => stages.id, { onDelete: "cascade" }),
      containerId: bigint("container_id", { mode: "number" })
        .notNull()
        .references(() => stageContainers.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id, { onDelete: "cascade" }),
      predictedRank: integer("predicted_rank").notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
      unique(`${p}_pickem_standing_picks_user_container_entrant_unique`).on(t.userId, t.containerId, t.entrantId),
      unique(`${p}_pickem_standing_picks_user_container_rank_unique`).on(t.userId, t.containerId, t.predictedRank),
    ],
  );

  // Awarded once against the PUBLIC default-scoring leaderboard only (never a
  // custom group's) — kept simple and comparable across
  // every participant of a stage. Computed lazily (lib/pickem/rewards.ts) the
  // first time the stage's pick'em results are viewed after it completes.
  const pickemRewards = pgTable(
    `${p}_pickem_rewards` as `${P}_pickem_rewards`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      userId: text("user_id")
        .notNull()
        .references(() => users.id, { onDelete: "cascade" }),
      stageId: bigint("stage_id", { mode: "number" })
        .notNull()
        .references(() => stages.id, { onDelete: "cascade" }),
      kind: pickemRewardKindEnum("kind").notNull(),
      awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [unique(`${p}_pickem_rewards_user_stage_kind_unique`).on(t.userId, t.stageId, t.kind)],
  );

  // Public /{game}/resources page: links grouped by category.
  const resourceCategories = pgTable(`${p}_resource_categories` as `${P}_resource_categories`, {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    titleEn: text("title_en").notNull(),
    translations: jsonb("translations").$type<ResourceTranslations>().notNull().default({}),
    order: integer("order").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  });

  const resourceLinks = pgTable(
    `${p}_resource_links` as `${P}_resource_links`,
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      categoryId: bigint("category_id", { mode: "number" })
        .notNull()
        .references(() => resourceCategories.id, { onDelete: "cascade" }),
      titleEn: text("title_en").notNull(),
      descriptionEn: text("description_en"),
      translations: jsonb("translations").$type<ResourceTranslations>().notNull().default({}),
      url: text("url").notNull(),
      imageUrl: text("image_url"),
      // Predefined icon key, used when there is no image.
      icon: text("icon"),
      order: integer("order").notNull().default(0),
      updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index(`${p}_resource_links_category_id_idx`).on(t.categoryId)],
  );

  return {
    resourceCategories,
    resourceLinks,
    teams,
    liquipediaTeamNames,
    teamNameHistory,
    personProfiles,
    people,
    liquipediaPersonNames,
    rosterMemberships,
    organizationMemberships,
    productionCredits,
    pointTypes,
    tournaments,
    tournamentComponents,
    stages,
    stageContainers,
    entrants,
    entrantMembers,
    groupEntries,
    containerStandingsRules,
    matches,
    matchSeeds,
    bracketEdges,
    stageQualifications,
    qualificationResults,
    pointEntries,
    news,
    newsMessages,
    newsRelations,
    newsImages,
    changeRequests,
    changeRequestItems,
    changeRequestMessages,
    changeRequestDiscordNotices,
    streamChannels,
    matchStreams,
    vods,
    matchPlayerPovs,
    pickemStageSettings,
    pickemGroups,
    pickemGroupMembers,
    pickemGroupPhasePoints,
    pickemMatchPicks,
    pickemStandingPicks,
    pickemRewards,
  };
}

export type GameTables<P extends GamePrefix = "val"> = ReturnType<typeof defineGameTables<P>>;

// GCS rating model (Valorant only, not per game): one row per recompute, the active one rates newly ingested maps.
export const ratingModels = pgTable(
  "rating_models",
  {
    id: serial("id").primaryKey(),
    formulaVersion: integer("formula_version").notNull(),
    model: jsonb("model").notNull(), // win probability counts, baselines, calibration
    report: jsonb("report").notNull().default({}), // validation figures of the recompute
    sampleMaps: integer("sample_maps").notNull().default(0),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rating_models_is_active_idx").on(t.isActive)],
);

// Valorant only: maps, raw/aggregated stats from the Riot relay, and the veto system.
export function defineValorantTables(g: GameTables) {
  const { matches, entrants, tournaments } = g;

  // --- Maps (one per bracket-engine match, best-of-N) -----------------------
  const maps = pgTable(
    "val_maps",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      matchId: bigint("match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      apiMatchId: text("api_match_id").unique(), // Riot match id, or RiotRelay's synthetic "GCS-..." merged id
      mapName: text("map_name"), // display name, e.g. "Ascent" — see reference tables note above
      gameMode: text("game_mode"), // matchInfo.gameMode from Riot payload — stored even though only Bomb is used today
      teamAScore: integer("team_a_score"),
      teamBScore: integer("team_b_score"),
      order: integer("order").notNull(),
      isCompleted: boolean("is_completed").notNull().default(false),
      startedAt: timestamp("started_at", { withTimezone: true }),
      note: text("note"),
      // A forfeited map has no real rounds, the group standings and points skip its score.
      isForfeit: boolean("is_forfeit").notNull().default(false),
    },
    (t) => [index("val_maps_match_id_idx").on(t.matchId)],
  );

  const mapRoundsRaw = pgTable(
    "val_map_rounds_raw",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      mapId: bigint("map_id", { mode: "number" })
        .notNull()
        .references(() => maps.id, { onDelete: "cascade" }),
      roundNumber: integer("round_number").notNull(),
      winningEntrantId: bigint("winning_entrant_id", { mode: "number" }).references(() => entrants.id),
      winType: text("win_type"), // elimination | defuse | detonate | time
      atkEntrantId: bigint("atk_entrant_id", { mode: "number" }).references(() => entrants.id),
      defEntrantId: bigint("def_entrant_id", { mode: "number" }).references(() => entrants.id),
      plantSite: text("plant_site"),
      plantX: integer("plant_x"),
      plantY: integer("plant_y"),
      plantTimeMs: integer("plant_time_ms"),
    },
    (t) => [
      index("val_map_rounds_raw_map_id_idx").on(t.mapId),
      index("val_map_rounds_raw_atk_entrant_id_idx").on(t.atkEntrantId),
      index("val_map_rounds_raw_def_entrant_id_idx").on(t.defEntrantId),
    ],
  );

  const mapRoundKillsRaw = pgTable(
    "val_map_round_kills_raw",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      mapRoundId: bigint("map_round_id", { mode: "number" })
        .notNull()
        .references(() => mapRoundsRaw.id, { onDelete: "cascade" }),
      killerPersonId: bigint("killer_person_id", { mode: "number" }).references(() => sharedPeople.id),
      victimPersonId: bigint("victim_person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id),
      timeMs: integer("time_ms").notNull(),
      weapon: text("weapon"), // display name, e.g. "Vandal" — see reference tables note above
      damageType: text("damage_type"), // Weapon | Ability | Bomb | Melee | Fall
      isSecondaryFire: boolean("is_secondary_fire"),
      assistantPersonIds: bigint("assistant_person_ids", { mode: "number" }).array(),
    },
    (t) => [index("val_map_round_kills_raw_map_round_id_time_ms_idx").on(t.mapRoundId, t.timeMs)],
  );

  const mapRoundDamagesRaw = pgTable(
    "val_map_round_damages_raw",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      mapRoundId: bigint("map_round_id", { mode: "number" })
        .notNull()
        .references(() => mapRoundsRaw.id, { onDelete: "cascade" }),
      attackerPersonId: bigint("attacker_person_id", { mode: "number" }).references(() => sharedPeople.id),
      receiverPersonId: bigint("receiver_person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id),
      damage: integer("damage").notNull(),
      headshots: integer("headshots").notNull().default(0),
      bodyshots: integer("bodyshots").notNull().default(0),
      legshots: integer("legshots").notNull().default(0),
    },
    (t) => [index("val_map_round_damages_raw_map_round_id_attacker_idx").on(t.mapRoundId, t.attackerPersonId)],
  );

  const mapRoundAliveStatesRaw = pgTable(
    "val_map_round_alive_states_raw",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      mapRoundId: bigint("map_round_id", { mode: "number" })
        .notNull()
        .references(() => mapRoundsRaw.id, { onDelete: "cascade" }),
      sequence: smallint("sequence").notNull(),
      timeMs: integer("time_ms").notNull(),
      atkAlive: smallint("atk_alive").notNull(),
      defAlive: smallint("def_alive").notNull(),
      winnerSide: text("winner_side"), // 'atk' | 'def'
    },
    (t) => [index("val_map_round_alive_states_raw_map_round_id_idx").on(t.mapRoundId)],
  );

  // The heatmap exception — full granularity kept indefinitely, never archived
  // (see DATABASES.MD §4.1). `playerLocations` on a real Riot kill event
  // includes every alive player, not just killer/victim — hence `role`
  // covering 'bystander' too (see DATABASES.MD §4.4).
  const mapRoundPlayerPositionsRaw = pgTable(
    "val_map_round_player_positions_raw",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      mapRoundId: bigint("map_round_id", { mode: "number" })
        .notNull()
        .references(() => mapRoundsRaw.id, { onDelete: "cascade" }),
      mapId: bigint("map_id", { mode: "number" })
        .notNull()
        .references(() => maps.id, { onDelete: "cascade" }), // denormalized for indexed heatmap filtering
      eventType: text("event_type").notNull(), // 'kill' | 'plant' | 'defuse'
      mapRoundKillId: bigint("map_round_kill_id", { mode: "number" }).references(() => mapRoundKillsRaw.id, { onDelete: "set null" }),
      personId: bigint("person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id),
      role: text("role"), // 'killer' | 'victim' | 'bystander' | 'planter' | 'defuser'
      x: integer("x").notNull(),
      y: integer("y").notNull(),
      viewRadians: real("view_radians"),
      timeMs: integer("time_ms"),
    },
    (t) => [
      index("val_map_round_player_positions_raw_map_round_id_idx").on(t.mapRoundId),
      index("val_map_round_player_positions_raw_map_round_kill_id_idx").on(t.mapRoundKillId),
    ],
  );

  const mapRoundPlayerLoadoutsRaw = pgTable(
    "val_map_round_player_loadouts_raw",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      mapRoundId: bigint("map_round_id", { mode: "number" })
        .notNull()
        .references(() => mapRoundsRaw.id, { onDelete: "cascade" }),
      personId: bigint("person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" }).references(() => entrants.id),
      kills: integer("kills").notNull().default(0),
      assists: integer("assists").notNull().default(0),
      score: integer("score").notNull().default(0),
      loadoutValue: integer("loadout_value"),
      economySpent: integer("economy_spent"),
      economyRemaining: integer("economy_remaining"),
      weapon: text("weapon"), // display name — see reference tables note above
      armor: text("armor"),
    },
    (t) => [
      index("val_map_round_player_loadouts_raw_map_round_id_idx").on(t.mapRoundId),
      index("val_map_round_player_loadouts_raw_person_id_idx").on(t.personId),
      index("val_map_round_player_loadouts_raw_entrant_id_idx").on(t.entrantId),
    ],
  );

  const mapPlayerStats = pgTable(
    "val_map_player_stats",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      mapId: bigint("map_id", { mode: "number" })
        .notNull()
        .references(() => maps.id, { onDelete: "cascade" }),
      personId: bigint("person_id", { mode: "number" }).references(() => sharedPeople.id),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id),
      agentName: text("agent_name"), // display name, e.g. "Jett" — see reference tables note above
      valName: text("val_name"),
      kills: integer("kills").notNull().default(0),
      deaths: integer("deaths").notNull().default(0),
      assists: integer("assists").notNull().default(0),
      acs: integer("acs").notNull().default(0),
      adr: integer("adr").notNull().default(0),
      kastPercentage: numeric("kast_percentage", { precision: 5, scale: 2 }).notNull().default("0"),
      firstKills: integer("first_kills").notNull().default(0),
      firstDeaths: integer("first_deaths").notNull().default(0),
      headshotPercentage: numeric("headshot_percentage", { precision: 5, scale: 2 }).notNull().default("0"),
      clutches: jsonb("clutches").notNull().default({}), // {"1v1": {won, total}, ...}
      multikills: jsonb("multikills").notNull().default({}), // {"2k": n, "3k": n, ...}
      tradeKills: integer("trade_kills").notNull().default(0),
      tradedDeaths: integer("traded_deaths").notNull().default(0),
      roundTypeSplits: jsonb("round_type_splits").notNull().default({}), // {"pistol": {won, played}, "atk": {rounds, roundsWon, kills, kast}, ...}
      abilityKills: jsonb("ability_kills").notNull().default({}), // {"ability1": n, "ability2": n, "grenade": n, "ultimate": n}
      fallDeaths: integer("fall_deaths").notNull().default(0),
      weaponKills: jsonb("weapon_kills").notNull().default({}), // {"<weapon name>": n, ...}
      // GCS rating, null when the map has no RAW data or no model exists yet.
      rating: real("rating"),
      ratingRounds: integer("rating_rounds"),
      ratingComponents: jsonb("rating_components"), // {"imp": {value, z}, ..., "clutch": {won, bonus}}
      ratingModelId: integer("rating_model_id").references(() => ratingModels.id, { onDelete: "set null" }),
    },
    (t) => [
      index("val_map_player_stats_map_id_idx").on(t.mapId),
      index("val_map_player_stats_entrant_id_idx").on(t.entrantId),
      index("val_map_player_stats_person_id_idx").on(t.personId),
    ],
  );

  const mapTeamRoundSummary = pgTable(
    "val_map_team_round_summary",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      mapId: bigint("map_id", { mode: "number" })
        .notNull()
        .references(() => maps.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id),
      side: text("side").notNull(), // 'atk' | 'def'
      roundsPlayed: integer("rounds_played").notNull().default(0),
      roundsWon: integer("rounds_won").notNull().default(0),
    },
    (t) => [index("val_map_team_round_summary_map_id_idx").on(t.mapId), index("val_map_team_round_summary_entrant_id_idx").on(t.entrantId)],
  );

  // --- Match vetos (GC-Stats-specific, not shared with BRACKT) -------------
  const matchVetos = pgTable(
    "val_match_vetos",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      matchId: bigint("match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id),
      mapName: text("map_name").notNull(),
      type: text("type").notNull(), // 'pick' | 'ban' | 'decider'
      order: integer("order").notNull(),
      side: char("side", { length: 3 }), // 'atk' | 'def'
      sidePickedByEntrantId: bigint("side_picked_by_entrant_id", { mode: "number" }).references(() => entrants.id),
    },
    (t) => [index("val_match_vetos_match_id_idx").on(t.matchId)],
  );

  // Who vetoes first: 'coin_toss' (the toss picks the team), 'coin_toss_winner' (the
  // toss winner picks the team), 'advantage' (the advantaged entrant picks), 'predefined' (slot a or b).
  const tournamentVetoSettings = pgTable("val_tournament_veto_settings", {
    tournamentId: bigint("tournament_id", { mode: "number" })
      .primaryKey()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    firstMoverMode: text("first_mover_mode").notNull().default("coin_toss"),
    advantageEntrantId: bigint("advantage_entrant_id", { mode: "number" }).references(() => entrants.id, { onDelete: "set null" }),
    predefinedSlot: char("predefined_slot", { length: 1 }).notNull().default("a"), // 'a' | 'b'
    actionTimeoutSeconds: integer("action_timeout_seconds").notNull().default(60),
    // Default pool of every match: explicit maps, or the maps played on `mapPoolPatch` when the list is empty.
    mapPool: text("map_pool").array().notNull().default([]),
    mapPoolPatch: text("map_pool_patch"),
  });

  // Live state of one match's veto. The decisions themselves land in match_vetos as they are taken.
  const matchVetoSessions = pgTable("val_match_veto_sessions", {
    matchId: bigint("match_id", { mode: "number" })
      .primaryKey()
      .references(() => matches.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("waiting"), // 'waiting' | 'running' | 'done'
    readyA: boolean("ready_a").notNull().default(false),
    readyB: boolean("ready_b").notNull().default(false),
    coinTossWinnerId: bigint("coin_toss_winner_id", { mode: "number" }).references(() => entrants.id),
    firstEntrantId: bigint("first_entrant_id", { mode: "number" }).references(() => entrants.id),
    // Override of the tournament pool for this match, empty = tournament pool.
    mapPool: text("map_pool").array().notNull().default([]),
    stepStartedAt: timestamp("step_started_at", { withTimezone: true }),
    staffNotifiedAt: timestamp("staff_notified_at", { withTimezone: true }),
    // Bumped on every change, the clients poll on it.
    version: integer("version").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  });

  // Accounts of the esports Riot client. A player has several, their PUUID can change over time.
  const personEsportsAccounts = pgTable(
    "val_person_esports_accounts",
    {
      puuid: text("puuid").primaryKey(),
      personId: bigint("person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id, { onDelete: "cascade" }),
      gameName: text("game_name"), // last known, null until the account is seen in a game
      createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
      lastSeenAt: timestamp("last_seen_at", { withTimezone: true }), // start of the latest game played with the account
      checkedAt: timestamp("checked_at", { withTimezone: true }), // last lookup of the game name on the account API
    },
    (t) => [index("val_person_esports_accounts_person_id_idx").on(t.personId)],
  );

  // Custom games seen in the matchlist of an account. Riot only returns the latest games, this keeps the older ones findable.
  const riotMatchlistEntries = pgTable(
    "val_riot_matchlist_entries",
    {
      region: text("region").notNull(), // relay region the list was read on
      puuid: text("puuid").notNull(),
      apiMatchId: text("api_match_id").notNull(),
      startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    },
    (t) => [primaryKey({ columns: [t.region, t.puuid, t.apiMatchId] })],
  );

  // Games the auto fetch found for a map without being able to import them on its own.
  const mapFetchCandidates = pgTable(
    "val_map_fetch_candidates",
    {
      mapId: bigint("map_id", { mode: "number" })
        .notNull()
        .references(() => maps.id, { onDelete: "cascade" }),
      apiMatchId: text("api_match_id").notNull(),
      status: text("status").$type<"review" | "ignored" | "dismissed">().notNull(),
      checks: jsonb("checks").notNull().default([]), // [{id, passed, ...}], see lib/auto-fetch/checks.ts
      updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
      primaryKey({ columns: [t.mapId, t.apiMatchId] }),
      check("val_map_fetch_candidates_status_check", sql`${t.status} IN ('review', 'ignored', 'dismissed')`),
    ],
  );

  return {
    mapFetchCandidates,
    maps,
    mapRoundsRaw,
    mapRoundKillsRaw,
    mapRoundDamagesRaw,
    mapRoundAliveStatesRaw,
    mapRoundPlayerPositionsRaw,
    mapRoundPlayerLoadoutsRaw,
    mapPlayerStats,
    mapTeamRoundSummary,
    matchVetos,
    tournamentVetoSettings,
    matchVetoSessions,
    personEsportsAccounts,
    riotMatchlistEntries,
  };
}

export type ValorantOnlyTables = ReturnType<typeof defineValorantTables>;

// League of Legends only: one row per game of a series, and what happened in it. Match-V5
// (Riot) fills them on import; games entered by hand only get the `lol_games` row.
export function defineLeagueTables(g: GameTables<"lol">) {
  const { matches, entrants, tournaments, teams, rosterMemberships } = g;

  // --- Games (one per game of a best-of-N series, the LoL counterpart of val_maps) -------
  const games = pgTable(
    "lol_games",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      matchId: bigint("match_id", { mode: "number" })
        .notNull()
        .references(() => matches.id, { onDelete: "cascade" }),
      order: integer("order").notNull(),
      apiMatchId: text("api_match_id").unique(), // Riot match id, null for games entered by hand
      platformId: text("platform_id"), // Riot platform, e.g. "EUW1" — decides the API routing cluster
      startedAt: timestamp("started_at", { withTimezone: true }),
      durationSeconds: integer("duration_seconds"),
      winnerEntrantId: bigint("winner_entrant_id", { mode: "number" }).references(() => entrants.id),
      isCompleted: boolean("is_completed").notNull().default(false),
      isForfeit: boolean("is_forfeit").notNull().default(false),
      note: text("note"),
      source: text("source"), // 'leaguepedia' | 'riot', null for games entered by hand
      // The admin's role per puuid, where it differs from the inferred one. Kept so a re-import keeps it.
      roleOverrides: jsonb("role_overrides").$type<Record<string, string | null>>().notNull().default({}),
      draftEditedAt: timestamp("draft_edited_at", { withTimezone: true }),
      // Set by a re-import when the imported draft names other champions than the saved one.
      draftImportDiffers: boolean("draft_import_differs").notNull().default(false),
      draftFirstPick: text("draft_first_pick"),
      draftBlueEntrantId: bigint("draft_blue_entrant_id", { mode: "number" }).references(() => entrants.id, { onDelete: "set null" }),
    },
    (t) => [
      unique("lol_games_match_id_order_unique").on(t.matchId, t.order),
      check("lol_games_draft_first_pick_check", sql`${t.draftFirstPick} IN ('blue', 'red')`),
    ],
  );

  const gamePlayerStats = pgTable(
    "lol_game_player_stats",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      gameId: bigint("game_id", { mode: "number" })
        .notNull()
        .references(() => games.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id),
      personId: bigint("person_id", { mode: "number" }).references(() => sharedPeople.id),
      championName: text("champion_name"), // display name, e.g. "Ahri"; null in a manual lineup of a game whose champion is not known
      role: text("role"), // Riot teamPosition: TOP | JUNGLE | MIDDLE | BOTTOM | UTILITY, null if unknown
      kills: integer("kills").notNull().default(0),
      deaths: integer("deaths").notNull().default(0),
      assists: integer("assists").notNull().default(0),
      cs: integer("cs").notNull().default(0), // minions + jungle monsters killed
      // Null in a manual scoreboard that doesn't know the number: only the games that have it count for its averages.
      gold: integer("gold").default(0),
      damage: integer("damage").default(0), // damage dealt to champions
      vision: integer("vision").default(0), // Riot visionScore
      // Item ids in slot order, the trinket last. An import leaves out the empty slots; a manual build keeps all seven
      // slots, with 0 for an empty one, so its trinket stays the trinket.
      items: jsonb("items").notNull().default([]),
      roleBoundItem: integer("role_bound_item"), // the role quest item (Riot roleBoundItem), null when the player has none
      runes: jsonb("runes").notNull().default({}), // the whole rune page: primary and secondary trees with their runes, and the stat shards
      summoners: jsonb("summoners").notNull().default([]), // the two summoner spell ids (4 Flash, 14 Ignite...)
      // Lane diffs at 10 and 15 minutes, player minus lane opponent. Null without an opponent or a frame.
      goldDiff10: integer("gold_diff_10"),
      goldDiff15: integer("gold_diff_15"),
      xpDiff10: integer("xp_diff_10"),
      xpDiff15: integer("xp_diff_15"),
      csDiff10: integer("cs_diff_10"),
      csDiff15: integer("cs_diff_15"),
      // for manual inputs that only input champions for players without stats
      hasStats: boolean("has_stats").notNull().default(true),
    },
    (t) => [
      index("lol_game_player_stats_entrant_id_idx").on(t.entrantId),
      index("lol_game_player_stats_person_id_idx").on(t.personId),
      // Also serves the lookups and deletes by game. Players without a person (null) can repeat.
      unique("lol_game_player_stats_game_person_unique").on(t.gameId, t.personId),
    ],
  );

  const gameTeamStats = pgTable(
    "lol_game_team_stats",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      gameId: bigint("game_id", { mode: "number" })
        .notNull()
        .references(() => games.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id),
      side: text("side").notNull(), // 'blue' | 'red'
      kills: integer("kills").notNull().default(0),
      towers: integer("towers").notNull().default(0),
      inhibitors: integer("inhibitors").notNull().default(0),
      dragons: integer("dragons").notNull().default(0),
      barons: integer("barons").notNull().default(0),
      heralds: integer("heralds").notNull().default(0),
      grubs: integer("grubs").notNull().default(0), // void grubs (Riot "horde")
      gold: integer("gold").notNull().default(0),
      objectives: jsonb("objectives").notNull().default({}), // { [riot objective name]: { kills, first } }
      firstBlood: boolean("first_blood").notNull().default(false),
      firstTower: boolean("first_tower").notNull().default(false),
      objectiveTimings: jsonb("objective_timings").notNull().default({}), // { [objective kind]: first time in ms }
      dragonTypes: text("dragon_types").array(), // dragon types the team took, in the order they were taken; null for games entered by hand
    },
    (t) => [unique("lol_game_team_stats_game_side_unique").on(t.gameId, t.side), index("lol_game_team_stats_entrant_id_idx").on(t.entrantId)],
  );

  const gameDraft = pgTable(
    "lol_game_draft",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      gameId: bigint("game_id", { mode: "number" })
        .notNull()
        .references(() => games.id, { onDelete: "cascade" }),
      entrantId: bigint("entrant_id", { mode: "number" })
        .notNull()
        .references(() => entrants.id),
      championName: text("champion_name").notNull(),
      type: text("type").notNull(), // 'pick' | 'ban'
      order: integer("order"),
    },
    (t) => [
      // A champion can be picked or banned only once per game.
      unique("lol_game_draft_game_champion_unique").on(t.gameId, t.championName),
      // A ban or a placed pick is one of the 20 draft steps. Null: a pick not placed yet.
      check("lol_game_draft_order_check", sql`${t.order} IS NULL OR ${t.order} BETWEEN 1 AND 20`),
    ],
  );

  const gameFramesRaw = pgTable(
    "lol_game_frames_raw",
    {
      gameId: bigint("game_id", { mode: "number" })
        .notNull()
        .references(() => games.id, { onDelete: "cascade" }),
      personId: bigint("person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id),
      frame: smallint("frame").notNull(), // one per frameInterval, so about one per minute
      timeMs: integer("time_ms").notNull(),
      totalGold: integer("total_gold").notNull(),
      currentGold: integer("current_gold").notNull(),
      xp: integer("xp").notNull(),
      level: smallint("level").notNull(),
      cs: integer("cs").notNull(),
      jungleCs: integer("jungle_cs").notNull(),
      x: integer("x").notNull(),
      y: integer("y").notNull(),
      damageToChampions: integer("damage_to_champions").notNull(),
      damageTaken: integer("damage_taken").notNull(),
    },
    (t) => [primaryKey({ columns: [t.gameId, t.personId, t.frame] })],
  );

  // The event types worth querying, in one table (the list is in timeline-rows.ts). Columns that
  // only some types use are nullable, `data` keeps the rest of each payload.
  const gameEventsRaw = pgTable(
    "lol_game_events_raw",
    {
      gameId: bigint("game_id", { mode: "number" })
        .notNull()
        .references(() => games.id, { onDelete: "cascade" }),
      seq: smallint("seq").notNull(), // Riot's order of events within the game
      timeMs: integer("time_ms").notNull(),
      type: text("type").notNull(), // CHAMPION_KILL, WARD_PLACED, ... new Riot types need no migration
      personId: bigint("person_id", { mode: "number" }).references(() => sharedPeople.id), // actor (killerId / participantId / creatorId), null for minions, towers and monsters
      targetPersonId: bigint("target_person_id", { mode: "number" }).references(() => sharedPeople.id), // victimId
      assistantPersonIds: bigint("assistant_person_ids", { mode: "number" }).array(),
      side: text("side"), // 'blue' | 'red', from teamId / killerTeamId (100 / 200)
      x: integer("x"), // null when the event has no position
      y: integer("y"),
      subtype: text("subtype"), // monster, building, tower, ward, kill, transform or soul type, depending on the event
      lane: text("lane"),
      itemId: integer("item_id"),
      skillSlot: smallint("skill_slot"),
      bounty: integer("bounty"),
      data: jsonb("data").notNull().default({}), // the rest of the payload, e.g. kill damage arrays, feats, undo before/after
    },
    (t) => [
      primaryKey({ columns: [t.gameId, t.seq] }),
      check("lol_game_events_raw_kill_target_check", sql`${t.type} <> 'CHAMPION_KILL' OR ${t.targetPersonId} IS NOT NULL`),
    ],
  );

  // --- Leaguepedia (imports from the wiki) ---------------------------------------------
  // The tournament's base page on Leaguepedia, e.g. "LoL Game Changers/2025 Season". Sub-pages are included.
  const leaguepediaTournaments = pgTable("lol_leaguepedia_tournaments", {
    tournamentId: bigint("tournament_id", { mode: "number" })
      .primaryKey()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    overviewPage: text("overview_page").notNull(),
    gamesFetchedAt: timestamp("games_fetched_at", { withTimezone: true }), // when the game list was last read from Leaguepedia
  });

  // The game list of a linked tournament, replaced as a whole on each refresh.
  const leaguepediaGames = pgTable(
    "lol_leaguepedia_games",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      tournamentId: bigint("tournament_id", { mode: "number" })
        .notNull()
        .references(() => tournaments.id, { onDelete: "cascade" }),
      leaguepediaGameId: text("leaguepedia_game_id").notNull().unique(), // MSG.GameId
      leaguepediaMatchId: text("leaguepedia_match_id").notNull(),
      overviewPage: text("overview_page").notNull(),
      gameInMatch: integer("game_in_match").notNull(),
      team1: text("team1"), // the series' teams, as Leaguepedia names them
      team2: text("team2"),
      blue: text("blue"),
      red: text("red"),
      winner: smallint("winner"), // 1 | 2, null before the game is played
      playedAt: timestamp("played_at", { withTimezone: true }),
      riotMatchId: text("riot_match_id"), // null when Leaguepedia has no JSON for the game
      riotVersion: text("riot_version"),
      hasData: boolean("has_data").notNull().default(false),
      isRemake: boolean("is_remake").notNull().default(false),
      isChronobreak: boolean("is_chronobreak").notNull().default(false),
    },
    (t) => [index("lol_leaguepedia_games_tournament_id_idx").on(t.tournamentId), check("lol_leaguepedia_games_winner_check", sql`${t.winner} IN (1, 2)`)],
  );

  const leaguepediaTeamNames = pgTable(
    "lol_leaguepedia_team_names",
    {
      id: bigserial("id", { mode: "number" }).primaryKey(),
      teamId: bigint("team_id", { mode: "number" })
        .notNull()
        .unique()
        .references(() => teams.id, { onDelete: "cascade" }),
      name: text("name").notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [uniqueIndex("lol_leaguepedia_team_names_name_lower_unique").on(sql`lower(${t.name})`)],
  );

  // --- Data Dragon catalog (champion and item names per version) ---------------------------
  // A Data Dragon version never changes once published, so a stored row is never fetched again. Imports read
  // the names from here, so they do not depend on Data Dragon being reachable at import time.
  const dataDragonCatalogs = pgTable("lol_data_dragon_catalogs", {
    version: text("version").primaryKey(), // e.g. "15.18.1"
    // By numeric champion id. `key` is Data Dragon's internal id ("MonkeyKing"), the one its image URLs use.
    champions: jsonb("champions").$type<Record<string, { name: string; key: string }>>().notNull(),
    items: jsonb("items").$type<Record<string, string>>().notNull(), // by numeric item id
    // Rune and rune tree names by id, so pages never ask Data Dragon. Null for versions stored before the column;
    // the icon sync fills it in.
    runes: jsonb("runes").$type<Record<string, string>>(),
    // Summoner spell names by numeric id ("4" Flash). Null for versions stored before the column; the icon sync fills it in.
    summoners: jsonb("summoners").$type<Record<string, string>>(),
    // Set only once every icon of the version is in the bucket. While null, the next request for the patch tries again.
    iconsSyncedAt: timestamp("icons_synced_at", { withTimezone: true }),
    // The lock of the icon sync: one sync per version at a time. A crashed sync frees it after ten minutes.
    iconsSyncStartedAt: timestamp("icons_sync_started_at", { withTimezone: true }),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  });

  // One row per icon that is in the bucket, inserted after its upload succeeded. Icon files carry no patch, so
  // this is the record of what the bucket holds and the bucket itself is never asked.
  const dataDragonIcons = pgTable(
    "lol_data_dragon_icons",
    {
      kind: text("kind").$type<"champions" | "items" | "spells" | "runes">().notNull(),
      iconId: text("icon_id").notNull(), // champions by Data Dragon key ("MonkeyKing"), the rest by numeric id
      storedAt: timestamp("stored_at", { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [primaryKey({ columns: [t.kind, t.iconId] })],
  );

  // --- Lanes of a roster entry (flex players and subs hold several) ------------------------
  // A side table so `val_roster_memberships` does not get a column it never uses. The five lanes
  // are shown Top to Support, so there is no order column.
  const rosterMembershipLanes = pgTable(
    "lol_roster_membership_lanes",
    {
      rosterMembershipId: bigint("roster_membership_id", { mode: "number" })
        .notNull()
        .references(() => rosterMemberships.id, { onDelete: "cascade" }),
      lane: text("lane").notNull(),
    },
    (t) => [
      primaryKey({ columns: [t.rosterMembershipId, t.lane] }),
      check("lol_roster_membership_lanes_lane_check", sql`${t.lane} IN ('TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY')`),
    ],
  );

  // --- Riot accounts of a person (a player can have several: alts, new accounts, the tournament realm) ---
  const personAccounts = pgTable(
    "lol_person_accounts",
    {
      puuid: text("puuid").primaryKey(),
      personId: bigint("person_id", { mode: "number" })
        .notNull()
        .references(() => sharedPeople.id, { onDelete: "cascade" }),
      // Null until the account was seen in a game. E.g. "EUW1", or "LOLTMNT01" from a tournament-realm match id.
      platform: text("platform"),
      // "americas" | "europe" | "asia" | "sea". From the platform, or before any game from the region the account was
      // looked up in. Null for tournament-realm accounts.
      cluster: text("cluster"),
      riotId: text("riot_id"), // last known "name#tag"
      source: text("source").notNull(), // 'leaguepedia' | 'riot' | 'admin'
      createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
      lastSeenAt: timestamp("last_seen_at", { withTimezone: true }), // start of the latest game played with the account
    },
    (t) => [
      index("lol_person_accounts_person_id_idx").on(t.personId),
      check("lol_person_accounts_cluster_check", sql`${t.cluster} IS NULL OR ${t.cluster} IN ('americas', 'europe', 'asia', 'sea')`),
      check("lol_person_accounts_source_check", sql`${t.source} IN ('leaguepedia', 'riot', 'admin')`),
    ],
  );

  return {
    games,
    gamePlayerStats,
    gameTeamStats,
    gameDraft,
    gameFramesRaw,
    gameEventsRaw,
    rosterMembershipLanes,
    personAccounts,
    leaguepediaTournaments,
    leaguepediaGames,
    leaguepediaTeamNames,
    dataDragonCatalogs,
    dataDragonIcons,
  };
}

export type LeagueOnlyTables = ReturnType<typeof defineLeagueTables>;

const val = defineGameTables("val", (): AnyPgColumn => valorantOnly.maps.id);
const lol = defineGameTables("lol", (): AnyPgColumn => leagueOnly.games.id);
const valorantOnly = defineValorantTables(val);
const leagueOnly = defineLeagueTables(lol);

// drizzle-kit only discovers tables exported at module level.
export const valTeams = val.teams;
export const valLiquipediaTeamNames = val.liquipediaTeamNames;
export const valTeamNameHistory = val.teamNameHistory;
export const valPersonProfiles = val.personProfiles;
export const valPeople = val.people;
export const valLiquipediaPersonNames = val.liquipediaPersonNames;
export const valRosterMemberships = val.rosterMemberships;
export const valOrganizationMemberships = val.organizationMemberships;
export const valProductionCredits = val.productionCredits;
export const valPointTypes = val.pointTypes;
export const valResourceCategories = val.resourceCategories;
export const valResourceLinks = val.resourceLinks;
export const valTournaments = val.tournaments;
export const valTournamentComponents = val.tournamentComponents;
export const valStages = val.stages;
export const valStageContainers = val.stageContainers;
export const valEntrants = val.entrants;
export const valEntrantMembers = val.entrantMembers;
export const valGroupEntries = val.groupEntries;
export const valContainerStandingsRules = val.containerStandingsRules;
export const valMatches = val.matches;
export const valMatchSeeds = val.matchSeeds;
export const valBracketEdges = val.bracketEdges;
export const valStageQualifications = val.stageQualifications;
export const valQualificationResults = val.qualificationResults;
export const valPointEntries = val.pointEntries;
export const valNews = val.news;
export const valNewsMessages = val.newsMessages;
export const valNewsRelations = val.newsRelations;
export const valNewsImages = val.newsImages;
export const valChangeRequests = val.changeRequests;
export const valChangeRequestItems = val.changeRequestItems;
export const valChangeRequestMessages = val.changeRequestMessages;
export const valChangeRequestDiscordNotices = val.changeRequestDiscordNotices;
export const valStreamChannels = val.streamChannels;
export const valMatchStreams = val.matchStreams;
export const valVods = val.vods;
export const valMatchPlayerPovs = val.matchPlayerPovs;
export const valPickemStageSettings = val.pickemStageSettings;
export const valPickemGroups = val.pickemGroups;
export const valPickemGroupMembers = val.pickemGroupMembers;
export const valPickemGroupPhasePoints = val.pickemGroupPhasePoints;
export const valPickemMatchPicks = val.pickemMatchPicks;
export const valPickemStandingPicks = val.pickemStandingPicks;
export const valPickemRewards = val.pickemRewards;
export const valMaps = valorantOnly.maps;
export const valMapRoundsRaw = valorantOnly.mapRoundsRaw;
export const valMapRoundKillsRaw = valorantOnly.mapRoundKillsRaw;
export const valMapRoundDamagesRaw = valorantOnly.mapRoundDamagesRaw;
export const valMapRoundAliveStatesRaw = valorantOnly.mapRoundAliveStatesRaw;
export const valMapRoundPlayerPositionsRaw = valorantOnly.mapRoundPlayerPositionsRaw;
export const valMapRoundPlayerLoadoutsRaw = valorantOnly.mapRoundPlayerLoadoutsRaw;
export const valMapPlayerStats = valorantOnly.mapPlayerStats;
export const valMapTeamRoundSummary = valorantOnly.mapTeamRoundSummary;
export const valMatchVetos = valorantOnly.matchVetos;
export const valTournamentVetoSettings = valorantOnly.tournamentVetoSettings;
export const valMatchVetoSessions = valorantOnly.matchVetoSessions;
export const valPersonEsportsAccounts = valorantOnly.personEsportsAccounts;
export const valMapFetchCandidates = valorantOnly.mapFetchCandidates;
export const valRiotMatchlistEntries = valorantOnly.riotMatchlistEntries;
export const lolTeams = lol.teams;
export const lolLiquipediaTeamNames = lol.liquipediaTeamNames;
export const lolTeamNameHistory = lol.teamNameHistory;
export const lolPersonProfiles = lol.personProfiles;
export const lolPeople = lol.people;
export const lolLiquipediaPersonNames = lol.liquipediaPersonNames;
export const lolRosterMemberships = lol.rosterMemberships;
export const lolOrganizationMemberships = lol.organizationMemberships;
export const lolProductionCredits = lol.productionCredits;
export const lolPointTypes = lol.pointTypes;
export const lolResourceCategories = lol.resourceCategories;
export const lolResourceLinks = lol.resourceLinks;
export const lolTournaments = lol.tournaments;
export const lolTournamentComponents = lol.tournamentComponents;
export const lolStages = lol.stages;
export const lolStageContainers = lol.stageContainers;
export const lolEntrants = lol.entrants;
export const lolEntrantMembers = lol.entrantMembers;
export const lolGroupEntries = lol.groupEntries;
export const lolContainerStandingsRules = lol.containerStandingsRules;
export const lolMatches = lol.matches;
export const lolMatchSeeds = lol.matchSeeds;
export const lolBracketEdges = lol.bracketEdges;
export const lolStageQualifications = lol.stageQualifications;
export const lolQualificationResults = lol.qualificationResults;
export const lolPointEntries = lol.pointEntries;
export const lolNews = lol.news;
export const lolNewsMessages = lol.newsMessages;
export const lolNewsRelations = lol.newsRelations;
export const lolNewsImages = lol.newsImages;
export const lolChangeRequests = lol.changeRequests;
export const lolChangeRequestItems = lol.changeRequestItems;
export const lolChangeRequestMessages = lol.changeRequestMessages;
export const lolChangeRequestDiscordNotices = lol.changeRequestDiscordNotices;
export const lolStreamChannels = lol.streamChannels;
export const lolMatchStreams = lol.matchStreams;
export const lolVods = lol.vods;
export const lolMatchPlayerPovs = lol.matchPlayerPovs;
export const lolPickemStageSettings = lol.pickemStageSettings;
export const lolPickemGroups = lol.pickemGroups;
export const lolPickemGroupMembers = lol.pickemGroupMembers;
export const lolPickemGroupPhasePoints = lol.pickemGroupPhasePoints;
export const lolPickemMatchPicks = lol.pickemMatchPicks;
export const lolPickemStandingPicks = lol.pickemStandingPicks;
export const lolPickemRewards = lol.pickemRewards;
export const lolGames = leagueOnly.games;
export const lolGamePlayerStats = leagueOnly.gamePlayerStats;
export const lolGameTeamStats = leagueOnly.gameTeamStats;
export const lolGameFramesRaw = leagueOnly.gameFramesRaw;
export const lolGameEventsRaw = leagueOnly.gameEventsRaw;
export const lolGameDraft = leagueOnly.gameDraft;
export const lolRosterMembershipLanes = leagueOnly.rosterMembershipLanes;
export const lolPersonAccounts = leagueOnly.personAccounts;
export const lolLeaguepediaTournaments = leagueOnly.leaguepediaTournaments;
export const lolLeaguepediaGames = leagueOnly.leaguepediaGames;
export const lolLeaguepediaTeamNames = leagueOnly.leaguepediaTeamNames;
export const lolDataDragonCatalogs = leagueOnly.dataDragonCatalogs;
export const lolDataDragonIcons = leagueOnly.dataDragonIcons;

export const valorantTables: GameTables & ValorantOnlyTables = { ...val, ...valorantOnly };
export const leagueTables: GameTables<"lol"> & LeagueOnlyTables = { ...lol, ...leagueOnly };

/** Thrown when a feature only some games have (Valorant maps and veto, LoL series games) is used for a game without it. */
export class GameFeatureUnavailableError extends Error {
  constructor(game: GameSlug) {
    super(`This feature has no data for ${game}`);
  }
}

/**
 * Valorant only tables (maps, stats, veto). For another game the tables can be destructured but
 * any use of one (a column, a query) throws, so code that skips its maps part for those games
 * keeps working and code that forgets to never reads Valorant rows by mistake.
 */
export function valorantTablesOf(game: GameSlug): typeof valorantTables {
  if (game === "valorant") return valorantTables;
  const unavailableTable = new Proxy(
    {},
    {
      get: () => {
        throw new GameFeatureUnavailableError(game);
      },
    },
  );
  return new Proxy(valorantTables, { get: (_target, name) => (typeof name === "string" ? unavailableTable : undefined) });
}

/**
 * League of Legends only tables (series games and what was played in them). Same rules as
 * valorantTablesOf: for another game they can be destructured, but any use of one throws.
 */
export function leagueTablesOf(game: GameSlug): typeof leagueTables {
  if (game === "lol") return leagueTables;
  const unavailableTable = new Proxy(
    {},
    {
      get: () => {
        throw new GameFeatureUnavailableError(game);
      },
    },
  );
  return new Proxy(leagueTables, { get: (_target, name) => (typeof name === "string" ? unavailableTable : undefined) });
}

export function gameTables(game: GameSlug): GameTables<"val"> | GameTables<"lol"> {
  return game === "lol" ? leagueTables : valorantTables;
}

/** The table a map reference points at: `val_maps` for Valorant, `lol_games` for LoL. Both have `id` and `match_id`. */
export function seriesMapTableOf(game: GameSlug) {
  return game === "valorant" ? valorantTables.maps : leagueTables.games;
}
