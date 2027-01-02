/**
 * GC-Stats - admin-teams
 *
 * Admin server actions for team profiles: profile fields, socials, tags,
 * roster history and name history.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { summarizeNames } from "@/lib/summarize-names";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { organizations, teamPrivateContacts, PERMISSIONS, gameTables } from "@gc-stats/db";
import { requireActorAccess, requireActorPermission } from "@/lib/rbac";
import { isValidCountryCode } from "@/lib/countries";
import { isEmail } from "@/lib/team-requests/contact";
import { normalizeDiscordValue } from "@/lib/person-social-keys";
import { isRangeOrderInvalid, openRangeFrom, rangeLower, rangeUpper } from "@/lib/daterange";
import { isRosterRoleOf, rosterLanesError } from "@/lib/roster-roles";
import { replaceEntryLanes } from "@/lib/roster-lanes";
import { logActivity, diffChanges } from "@/lib/activity-log";
import { logRosterChange } from "@/lib/roster-activity-log";
import { ensureGameProfile, personExists } from "@/lib/person-service";
import { gameHasVlr, type GameSlug } from "@gc-stats/db/game";
import { closeOpenMemberships } from "@/lib/roster-close";
import { normalizeRosterSource, validateRosterSource } from "@/lib/roster-source";

// Re-checked here, not just relied on from the /admin layout guard — server
// actions are reachable directly (as their own POST endpoint) regardless of
// which page rendered the form that calls them.
async function requireAdminActorId(game: GameSlug, permission: string = PERMISSIONS.teamsEdit): Promise<string> {
  const access = await requireActorPermission(permission, game);
  return access.userId;
}

const SOCIAL_KEYS = ["twitter", "twitch", "instagram", "youtube", "tiktok", "discord", "website"] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type TeamProfileInput = {
  name: string;
  shortName: string;
  countryCode: string;
  secondaryCountryCode: string;
  bio: string;
  vlrId: string;
  liquipediaLink: string;
  organizationId: number | null;
  isActive: boolean;
  socials: Partial<Record<(typeof SOCIAL_KEYS)[number], string>>;
  tags: string[];
  /** Private contact email, empty to remove it. */
  contactEmail: string;
};

export type TeamProfileField =
  "name" | "shortName" | "countryCode" | "secondaryCountryCode" | "vlrId" | "liquipediaLink" | "organizationId" | "bio" | "discord" | "contactEmail";
export type TeamProfileFieldErrors = Partial<Record<TeamProfileField, string>>;
export type TeamProfileResult = { ok: true } | { ok: false; fieldErrors: TeamProfileFieldErrors };

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function updateTeamProfile(game: GameSlug, teamId: number, input: TeamProfileInput): Promise<TeamProfileResult> {
  const { teams } = gameTables(game);
  const actorUserId = await requireAdminActorId(game);

  const fieldErrors: TeamProfileFieldErrors = {};

  const name = input.name.trim();
  const shortName = input.shortName.trim();
  const countryCode = input.countryCode.trim();
  const secondaryCountryCode = input.secondaryCountryCode.trim();
  const bio = input.bio.trim();
  const vlrId = gameHasVlr(game) ? input.vlrId.trim() : "";
  const liquipediaLink = input.liquipediaLink.trim();
  const contactEmail = input.contactEmail.trim();

  if (!name) fieldErrors.name = "required";
  else if (name.length > 255) fieldErrors.name = "tooLong";

  if (shortName.length > 10) fieldErrors.shortName = "tooLong";

  if (countryCode && !isValidCountryCode(countryCode)) fieldErrors.countryCode = "invalid";
  if (secondaryCountryCode && !isValidCountryCode(secondaryCountryCode)) fieldErrors.secondaryCountryCode = "invalid";

  if (bio.length > 2000) fieldErrors.bio = "tooLong";

  let vlrIdValue: number | null = null;
  if (vlrId) {
    if (!/^\d+$/.test(vlrId) || Number(vlrId) > 99_999_999) fieldErrors.vlrId = "invalid";
    else vlrIdValue = Number(vlrId);
  }

  if (liquipediaLink && !isValidUrl(liquipediaLink)) fieldErrors.liquipediaLink = "invalid";

  if (contactEmail.length > 254) fieldErrors.contactEmail = "tooLong";
  else if (contactEmail && !isEmail(contactEmail)) fieldErrors.contactEmail = "invalidEmail";

  if (input.organizationId !== null) {
    if (!Number.isSafeInteger(input.organizationId) || input.organizationId <= 0) fieldErrors.organizationId = "invalid";
    else {
      const [org] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, input.organizationId)).limit(1);
      if (!org) fieldErrors.organizationId = "notFound";
    }
  }

  const [existing] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!existing) return { ok: false, fieldErrors: { name: "notFound" } };

  // An unchanged legacy value stays accepted so unrelated edits are not blocked.
  const discordInput = input.socials.discord?.trim() ?? "";
  const discordValue = discordInput ? normalizeDiscordValue(discordInput) : null;
  if (discordInput && !discordValue && discordInput !== (existing.socials as Record<string, string>).discord) fieldErrors.discord = "invalidDiscordId";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const socials: Record<string, string> = {};
  for (const key of SOCIAL_KEYS) {
    const value = input.socials[key]?.trim();
    if (!value) continue;
    socials[key] = key === "discord" ? (discordValue ?? value) : value;
  }

  const tags = [...new Set(input.tags.map((t) => t.trim()).filter(Boolean))];

  const values = {
    name,
    shortName: shortName || null,
    countryCode: countryCode || null,
    secondaryCountryCode: secondaryCountryCode || null,
    bio: bio || null,
    vlrId: vlrIdValue,
    liquipediaLink: liquipediaLink || null,
    organizationId: input.organizationId,
    isActive: input.isActive,
    socials,
    tags,
  };

  await db.transaction(async (tx) => {
    await tx.update(teams).set(values).where(eq(teams.id, teamId));

    const changes = diffChanges(existing, values);
    // The private contact points at val_teams, so only Valorant teams carry one.
    if (game === "valorant") {
      const [currentContact] = await tx
        .select({ email: teamPrivateContacts.email })
        .from(teamPrivateContacts)
        .where(eq(teamPrivateContacts.teamId, teamId))
        .limit(1);
      const contactChanged = (currentContact?.email ?? "") !== contactEmail;
      if (contactChanged) {
        if (contactEmail) {
          await tx
            .insert(teamPrivateContacts)
            .values({ teamId, email: contactEmail })
            .onConflictDoUpdate({ target: teamPrivateContacts.teamId, set: { email: contactEmail, updatedAt: new Date() } });
        } else {
          await tx.delete(teamPrivateContacts).where(eq(teamPrivateContacts.teamId, teamId));
        }
        // The address itself never goes in the activity log, only whether it was set, changed or removed.
        changes.privateContact = { old: currentContact ? "set" : null, new: contactEmail ? "set" : null };
      }
    }
    if (Object.keys(changes).length > 0) {
      await logActivity(
        { game, subject: "team", subjectId: teamId, event: "updated", description: `Updated team #${teamId} (${name})`, actorUserId, changes },
        tx,
      );
    }
  });

  return { ok: true };
}

export type NameHistoryFieldErrors = Partial<Record<"name" | "from" | "until", string>>;
/** The recorded name that already covers part of the submitted period. */
export type NameHistoryConflict = { name: string; since: string | null; until: string | null };
export type NameHistoryResult = { ok: true } | { ok: false; fieldErrors: NameHistoryFieldErrors; conflict?: NameHistoryConflict };

function validateNameHistoryInput(name: string, from: string, until: string): NameHistoryFieldErrors {
  const fieldErrors: NameHistoryFieldErrors = {};

  if (!name) fieldErrors.name = "required";
  else if (name.length > 255) fieldErrors.name = "tooLong";

  if (!DATE_RE.test(from)) fieldErrors.from = "invalid";
  if (until && !DATE_RE.test(until)) fieldErrors.until = "invalid";
  if (!fieldErrors.from && !fieldErrors.until && isRangeOrderInvalid(from, until)) fieldErrors.until = "beforeStart";

  return fieldErrors;
}

/** A team can only have one name at a time, the database refuses overlapping periods. */
async function findNameHistoryConflict(game: GameSlug, teamId: number, period: string, excludeEntryId?: number): Promise<NameHistoryConflict | null> {
  const { teamNameHistory } = gameTables(game);
  const [row] = await db
    .select({ name: teamNameHistory.name, period: teamNameHistory.period })
    .from(teamNameHistory)
    .where(
      and(
        eq(teamNameHistory.teamId, teamId),
        excludeEntryId ? ne(teamNameHistory.id, excludeEntryId) : undefined,
        sql`${teamNameHistory.period} && ${period}::daterange`,
      ),
    )
    .limit(1);
  return row ? { name: row.name, since: rangeLower(row.period), until: rangeUpper(row.period) } : null;
}

export async function addTeamNameHistoryEntry(game: GameSlug, teamId: number, name: string, from: string, until: string): Promise<NameHistoryResult> {
  const { teams, teamNameHistory } = gameTables(game);
  const actorUserId = await requireAdminActorId(game);

  const trimmedName = name.trim();
  const fieldErrors = validateNameHistoryInput(trimmedName, from, until);

  const [team] = await db.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team) return { ok: false, fieldErrors: { name: "notFound" } };

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const period = until ? `[${from},${until})` : openRangeFrom(from);
  const conflict = await findNameHistoryConflict(game, teamId, period);
  if (conflict) return { ok: false, fieldErrors: { from: "overlap" }, conflict };

  await db.transaction(async (tx) => {
    await tx.insert(teamNameHistory).values({
      teamId,
      name: trimmedName,
      period,
      isVisible: true,
    });
    await logActivity(
      {
        game,
        subject: "team",
        subjectId: teamId,
        event: "updated",
        description: `Added name "${trimmedName}" to the history of team #${teamId}`,
        actorUserId,
        properties: { section: "nameHistory", name: trimmedName, from, until: until || null },
      },
      tx,
    );
  });

  return { ok: true };
}

export async function updateTeamNameHistoryEntry(game: GameSlug, entryId: number, name: string, from: string, until: string): Promise<NameHistoryResult> {
  const { teamNameHistory } = gameTables(game);
  const actorUserId = await requireAdminActorId(game);

  const trimmedName = name.trim();
  const fieldErrors = validateNameHistoryInput(trimmedName, from, until);

  const [entry] = await db.select().from(teamNameHistory).where(eq(teamNameHistory.id, entryId)).limit(1);
  if (!entry) return { ok: false, fieldErrors: { name: "notFound" } };

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const values = { name: trimmedName, period: until ? `[${from},${until})` : openRangeFrom(from) };
  const conflict = await findNameHistoryConflict(game, entry.teamId, values.period, entryId);
  if (conflict) return { ok: false, fieldErrors: { from: "overlap" }, conflict };

  await db.transaction(async (tx) => {
    await tx.update(teamNameHistory).set(values).where(eq(teamNameHistory.id, entryId));
    const changes = diffChanges(entry, values);
    if (Object.keys(changes).length > 0) {
      await logActivity(
        {
          game,
          subject: "team",
          subjectId: entry.teamId,
          event: "updated",
          description: `Updated name "${trimmedName}" in the history of team #${entry.teamId}`,
          actorUserId,
          changes,
          properties: { section: "nameHistory", name: trimmedName },
        },
        tx,
      );
    }
  });

  return { ok: true };
}

export async function deleteTeamNameHistoryEntry(game: GameSlug, entryId: number): Promise<RosterActionResult> {
  const { teamNameHistory } = gameTables(game);
  const actorUserId = await requireAdminActorId(game);

  const [entry] = await db
    .select({ id: teamNameHistory.id, teamId: teamNameHistory.teamId, name: teamNameHistory.name })
    .from(teamNameHistory)
    .where(eq(teamNameHistory.id, entryId))
    .limit(1);
  if (!entry) return { ok: false, error: "notFound" };

  await db.transaction(async (tx) => {
    await tx.delete(teamNameHistory).where(eq(teamNameHistory.id, entryId));
    await logActivity(
      {
        game,
        subject: "team",
        subjectId: entry.teamId,
        event: "updated",
        description: `Removed name "${entry.name}" from the history of team #${entry.teamId}`,
        actorUserId,
        properties: { section: "nameHistory", name: entry.name },
      },
      tx,
    );
  });
  return { ok: true };
}

export async function toggleTeamNameHistoryVisibility(game: GameSlug, entryId: number, isVisible: boolean): Promise<RosterActionResult> {
  const { teamNameHistory } = gameTables(game);
  const actorUserId = await requireAdminActorId(game);

  const [entry] = await db
    .select({ id: teamNameHistory.id, teamId: teamNameHistory.teamId, name: teamNameHistory.name, isVisible: teamNameHistory.isVisible })
    .from(teamNameHistory)
    .where(eq(teamNameHistory.id, entryId))
    .limit(1);
  if (!entry) return { ok: false, error: "notFound" };

  await db.transaction(async (tx) => {
    await tx.update(teamNameHistory).set({ isVisible }).where(eq(teamNameHistory.id, entryId));
    await logActivity(
      {
        game,
        subject: "team",
        subjectId: entry.teamId,
        event: "updated",
        description: `${isVisible ? "Showed" : "Hid"} name "${entry.name}" in the history of team #${entry.teamId}`,
        actorUserId,
        changes: { isVisible: { old: entry.isVisible, new: isVisible } },
        properties: { section: "nameHistory", name: entry.name },
      },
      tx,
    );
  });
  return { ok: true };
}

export type RosterActionResult = { ok: true } | { ok: false; error: string };

/** Hard delete (not "close the period") — for a mistaken entry, not for someone actually leaving the team (use updateRosterMemberEntry's `until` for that). Shared by both the team roster panel and the player-side team-history panel (same rosterMemberships row). */
export async function deleteRosterMembership(game: GameSlug, membershipId: number): Promise<RosterActionResult> {
  const { rosterMemberships } = gameTables(game);
  const actorUserId = await requireAdminActorId(game);

  const [membership] = await db
    .select({ teamId: rosterMemberships.teamId, personId: rosterMemberships.personId, role: rosterMemberships.role })
    .from(rosterMemberships)
    .where(eq(rosterMemberships.id, membershipId))
    .limit(1);
  if (!membership) return { ok: false, error: "notFound" };

  await db.transaction(async (tx) => {
    await tx.delete(rosterMemberships).where(eq(rosterMemberships.id, membershipId));
    await logRosterChange(tx, { game, ...membership, actorUserId, action: "Removed" });
  });
  return { ok: true };
}

export type RosterConflict = { membershipId: number; teamId: number; teamName: string; role: string };

/** Current (not left) memberships of a person on other teams than `teamId`. */
async function findOpenMembershipsElsewhere(game: GameSlug, personId: number, teamId: number, excludeMembershipId?: number): Promise<RosterConflict[]> {
  const { teams, rosterMemberships } = gameTables(game);
  const conditions = [eq(rosterMemberships.personId, personId), ne(rosterMemberships.teamId, teamId), eq(rosterMemberships.hasLeft, false)];
  if (excludeMembershipId) conditions.push(ne(rosterMemberships.id, excludeMembershipId));
  return db
    .select({ membershipId: rosterMemberships.id, teamId: rosterMemberships.teamId, teamName: teams.name, role: rosterMemberships.role })
    .from(rosterMemberships)
    .innerJoin(teams, eq(teams.id, rosterMemberships.teamId))
    .where(and(...conditions));
}

/** Called before saving a roster entry without end date, to ask whether the person's other current teams must be closed. */
export async function getRosterConflicts(game: GameSlug, personId: number, teamId: number, excludeMembershipId?: number): Promise<RosterConflict[]> {
  await requireAdminActorId(game);
  return findOpenMembershipsElsewhere(game, personId, teamId, excludeMembershipId);
}

export type AddRosterMemberField = "person" | "role" | "lanes" | "from" | "until" | "joinSource" | "leftSource";
export type AddRosterMemberFieldErrors = Partial<Record<AddRosterMemberField, string>>;
export type AddRosterMemberResult = { ok: true } | { ok: false; fieldErrors: AddRosterMemberFieldErrors };

export async function addTeamRosterMember(
  game: GameSlug,
  teamId: number,
  personId: number | null,
  role: string,
  from: string,
  until: string,
  hasLeft: boolean,
  inactiveSince: string | null,
  joinSource: string,
  leftSource: string,
  closeMembershipIds: number[] = [],
  lanes: string[] = [],
): Promise<AddRosterMemberResult> {
  const { teams, rosterMemberships } = gameTables(game);
  const actorUserId = await requireAdminActorId(game);

  const fieldErrors: AddRosterMemberFieldErrors = {};

  if (!personId) fieldErrors.person = "required";
  if (!isRosterRoleOf(game, role)) fieldErrors.role = "invalidRole";
  const lanesError = rosterLanesError(role, lanes);
  if (lanesError) fieldErrors.lanes = lanesError;
  if (!DATE_RE.test(from)) fieldErrors.from = "invalidDate";
  if (until && !DATE_RE.test(until)) fieldErrors.until = "invalidDate";
  if (!fieldErrors.from && !fieldErrors.until && isRangeOrderInvalid(from, until)) fieldErrors.until = "beforeStart";
  if (until && !hasLeft) fieldErrors.until = "requiresLeft";
  if (inactiveSince && !DATE_RE.test(inactiveSince)) fieldErrors.from = fieldErrors.from ?? "invalidDate";
  const joinSourceError = validateRosterSource(joinSource, "join", { allowSelfDeclared: true });
  if (joinSourceError) fieldErrors.joinSource = joinSourceError;
  const leftSourceError = validateRosterSource(leftSource, "left", { allowSelfDeclared: true });
  if (leftSourceError) fieldErrors.leftSource = leftSourceError;
  else if (leftSource.trim() && !hasLeft) fieldErrors.leftSource = "requiresLeft";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  if (!(await personExists(db, personId as number))) return { ok: false, fieldErrors: { person: "personNotFound" } };

  const [team] = await db.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team) return { ok: false, fieldErrors: { person: "teamNotFound" } };

  const period = until ? `[${from},${until})` : openRangeFrom(from);
  const isOngoing = !hasLeft;

  await db.transaction(async (tx) => {
    await ensureGameProfile(tx, game, personId as number);
    if (isOngoing) await closeOpenMemberships(game, tx, closeMembershipIds, personId as number, teamId, from);

    const [created] = await tx
      .insert(rosterMemberships)
      .values({
        personId: personId as number,
        teamId,
        role,
        period,
        hasLeft,
        inactiveSince: inactiveSince || null,
        joinSource: normalizeRosterSource(joinSource),
        leftSource: normalizeRosterSource(leftSource),
      })
      .returning({ id: rosterMemberships.id });
    await replaceEntryLanes(game, tx, created!.id, role, lanes);
    await logRosterChange(tx, { game, teamId, personId: personId as number, role, actorUserId, action: "Added" });
  });

  return { ok: true };
}

export type RosterEntryField = "role" | "lanes" | "from" | "until" | "inactiveSince" | "joinSource" | "leftSource";
export type RosterEntryFieldErrors = Partial<Record<RosterEntryField, string>>;
export type RosterEntryResult = { ok: true } | { ok: false; fieldErrors: RosterEntryFieldErrors };

/**
 * Full inline edit for an *existing* roster row (role, join date, left
 * date, inactive-since) — mirrors V1's roster-entry-card, where every card
 * (current and history alike) carries editable role/joined_at/left_at
 * inputs directly, not just newly-added ones.
 */
export async function updateRosterMemberEntry(
  game: GameSlug,
  membershipId: number,
  role: string,
  from: string,
  until: string,
  hasLeft: boolean,
  inactiveSince: string,
  joinSource: string,
  leftSource: string,
  closeMembershipIds: number[] = [],
  lanes: string[] = [],
): Promise<RosterEntryResult> {
  const { rosterMemberships } = gameTables(game);
  const actorUserId = await requireAdminActorId(game);

  const fieldErrors: RosterEntryFieldErrors = {};

  if (!isRosterRoleOf(game, role)) fieldErrors.role = "invalidRole";
  const lanesError = rosterLanesError(role, lanes);
  if (lanesError) fieldErrors.lanes = lanesError;
  if (!DATE_RE.test(from)) fieldErrors.from = "invalidDate";
  if (until && !DATE_RE.test(until)) fieldErrors.until = "invalidDate";
  if (!fieldErrors.from && !fieldErrors.until && isRangeOrderInvalid(from, until)) fieldErrors.until = "beforeStart";
  if (until && !hasLeft) fieldErrors.until = "requiresLeft";
  if (inactiveSince && !DATE_RE.test(inactiveSince)) fieldErrors.inactiveSince = "invalidDate";
  const joinSourceError = validateRosterSource(joinSource, "join", { allowSelfDeclared: true });
  if (joinSourceError) fieldErrors.joinSource = joinSourceError;
  const leftSourceError = validateRosterSource(leftSource, "left", { allowSelfDeclared: true });
  if (leftSourceError) fieldErrors.leftSource = leftSourceError;
  else if (leftSource.trim() && !hasLeft) fieldErrors.leftSource = "requiresLeft";

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const [membership] = await db.select().from(rosterMemberships).where(eq(rosterMemberships.id, membershipId)).limit(1);
  if (!membership) return { ok: false, fieldErrors: { role: "notFound" } };

  const period = until ? `[${from},${until})` : openRangeFrom(from);
  const isOngoing = !hasLeft;

  await db.transaction(async (tx) => {
    if (isOngoing) await closeOpenMemberships(game, tx, closeMembershipIds, membership.personId, membership.teamId, from);

    const values = {
      role,
      period,
      hasLeft,
      inactiveSince: inactiveSince || null,
      joinSource: normalizeRosterSource(joinSource),
      leftSource: normalizeRosterSource(leftSource),
    };
    await tx.update(rosterMemberships).set(values).where(eq(rosterMemberships.id, membershipId));
    const laneChanges = await replaceEntryLanes(game, tx, membershipId, role, lanes);
    await logRosterChange(tx, {
      game,
      teamId: membership.teamId,
      personId: membership.personId,
      role,
      actorUserId,
      action: "Updated",
      changes: { ...diffChanges(membership, values), ...laneChanges },
    });
  });

  return { ok: true };
}

/** Teams of the game that already use this short name, for the warning before it is saved on another one. */
export async function findTeamsWithShortName(game: GameSlug, shortName: string, excludeTeamId?: number): Promise<{ id: number; name: string }[]> {
  const { teams } = gameTables(game);
  await requireActorAccess(game);
  const value = shortName.trim();
  if (!value) return [];
  return db
    .select({ id: teams.id, name: teams.name })
    .from(teams)
    .where(and(sql`lower(${teams.shortName}) = lower(${value})`, excludeTeamId !== undefined ? ne(teams.id, excludeTeamId) : undefined))
    .orderBy(asc(teams.name))
    .limit(10);
}

export type CreateTeamInput = { name: string; shortName: string; countryCode: string; vlrId: string };
export type CreateTeamField = "name" | "shortName" | "countryCode" | "vlrId";
export type CreateTeamFieldErrors = Partial<Record<CreateTeamField, string>>;
export type CreateTeamResult = { ok: true; id: number } | { ok: false; fieldErrors: CreateTeamFieldErrors };

/** Quick-create from the admin teams list — mirrors createPlayer's shape (name required, everything else optional, full profile editable afterwards). */
export async function createTeam(game: GameSlug, input: CreateTeamInput): Promise<CreateTeamResult> {
  const { teams } = gameTables(game);
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.teamsCreate);

  const fieldErrors: CreateTeamFieldErrors = {};

  const name = input.name.trim();
  const shortName = input.shortName.trim();
  const countryCode = input.countryCode.trim();
  const vlrId = gameHasVlr(game) ? input.vlrId.trim() : "";

  if (!name) fieldErrors.name = "required";
  else if (name.length > 255) fieldErrors.name = "tooLong";

  if (shortName.length > 10) fieldErrors.shortName = "tooLong";

  if (countryCode && !isValidCountryCode(countryCode)) fieldErrors.countryCode = "invalid";

  let vlrIdValue: number | null = null;
  if (vlrId) {
    if (!/^\d+$/.test(vlrId) || Number(vlrId) > 99_999_999) fieldErrors.vlrId = "invalid";
    else vlrIdValue = Number(vlrId);
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(teams)
      .values({ name, shortName: shortName || null, countryCode: countryCode || null, vlrId: vlrIdValue, isActive: true, socials: {}, tags: [] })
      .returning({ id: teams.id });
    if (!row) throw new Error("Insert returned no row");
    await logActivity({ game, subject: "team", subjectId: row.id, event: "created", description: `Created team #${row.id} (${name})`, actorUserId }, tx);
    return row;
  });

  return { ok: true, id: created.id };
}

export type DeleteTeamResult = { ok: true } | { ok: false; error: "notFound" | "inUse" } | { ok: false; error: "inTournaments"; tournaments: string };

/**
 * Hard-deletes a team. Roster memberships/name history cascade (onDelete:
 * "cascade" in schema), but entrants/stats FKs don't — a team that has
 * actually played in a tournament is caught by the FK violation (Postgres
 * 23503) below and reported as "inUse" rather than a generic 500, since
 * that's a real, expected outcome (not a bug) once real tournament data
 * exists.
 */
export async function deleteTeam(game: GameSlug, teamId: number): Promise<DeleteTeamResult> {
  const { teams } = gameTables(game);
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.teamsDelete);

  const [existing] = await db.select({ id: teams.id, name: teams.name }).from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  const { entrants, tournaments } = gameTables(game);
  const registered = await db
    .selectDistinct({ name: tournaments.name })
    .from(entrants)
    .innerJoin(tournaments, eq(tournaments.id, entrants.tournamentId))
    .where(eq(entrants.teamId, teamId))
    .orderBy(tournaments.name);
  if (registered.length > 0) return { ok: false, error: "inTournaments", tournaments: summarizeNames(registered.map((r) => r.name)) };

  try {
    await db.transaction(async (tx) => {
      await tx.delete(teams).where(eq(teams.id, teamId));
      await logActivity(
        { game, subject: "team", subjectId: teamId, event: "deleted", description: `Deleted team #${teamId} (${existing.name})`, actorUserId },
        tx,
      );
    });
  } catch (error) {
    if (isForeignKeyViolation(error)) return { ok: false, error: "inUse" };
    throw error;
  }

  return { ok: true };
}

function isForeignKeyViolation(error: unknown): boolean {
  const code = (error as { code?: string; cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code;
  return code === "23503";
}
