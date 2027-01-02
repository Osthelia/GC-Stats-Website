/**
 * GC-Stats - admin-players
 *
 * Admin server actions for player profiles: create/edit profile fields,
 * roster history, and linking/unlinking a player to a site user account.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, asc, eq, ne, sql } from "drizzle-orm";
import { updateTag } from "next/cache";
import { adminDb as db } from "@gc-stats/db/client";
import { sharedPeople, PERMISSIONS, gameTables, lolPeople, lolPersonAccounts } from "@gc-stats/db";
import { requireActorAccess, requireActorPermission } from "@/lib/rbac";
import { MATCH_STATS_TAG } from "@/lib/cache-tags";
import { birthDateError } from "@/lib/birthday";
import { isValidCountryCode } from "@/lib/countries";
import { isRangeOrderInvalid, openRangeFrom } from "@/lib/daterange";
import { closeOpenMemberships } from "@/lib/roster-close";
import { normalizeRosterSource, validateRosterSource } from "@/lib/roster-source";
import { isRosterRoleOf, rosterLanesError } from "@/lib/roster-roles";
import { formatRiotId, isRiotCluster, parseRiotId } from "@gc-stats/lol-stats-engine";
import { accountHolder, insertAccount, isAccountTaken } from "@/lib/lol-accounts";
import { changeEsportsAccounts, findEsportsAccountHeldByOther, listEsportsPuuids } from "@/lib/val-esports-accounts";
import { getLolAccountByRiotId, relayProblem } from "@/lib/lol-relay-client";
import type { RiotErrorKind } from "@/lib/riot-errors";
import { replaceEntryLanes } from "@/lib/roster-lanes";
import { searchPeopleQuery, type PersonPickerResult } from "@/lib/person-search";
import { searchUsersQuery, type UserPickerResult } from "@/lib/user-search";
import { searchTeamsQuery } from "@/lib/team-search";
import { linkUserToPersonEntry, unlinkUserFromPersonEntry, type LinkUserResult } from "@/lib/person-link-service";
import { PERSON_SOCIAL_KEYS, normalizeDiscordValue, personSocialError } from "@/lib/person-social-keys";
import { logActivity, diffChanges } from "@/lib/activity-log";
import { logRosterChange } from "@/lib/roster-activity-log";
import { createPerson, updatePersonIdentity, updatePersonProfile, removePersonFromGame } from "@/lib/person-service";
import { gameHasVlr, isGameSlug, type GameSlug } from "@gc-stats/db/game";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Re-checked here, not just relied on from the /admin layout guard — server
// actions are reachable directly (as their own POST endpoint) regardless of
// which page rendered the form that calls them.
async function requireAdminActorId(game: GameSlug, permission: string): Promise<string> {
  const access = await requireActorPermission(permission, game);
  return access.userId;
}

const SOCIAL_KEYS = PERSON_SOCIAL_KEYS;
const PRONOUN_OPTIONS = [0, 1, 2, 3, 4] as const;

export type PlayerProfileInput = {
  handle: string;
  aliases: string[];
  firstName: string;
  lastName: string;
  countryCode: string;
  secondaryCountryCode: string;
  pronouns: string; // "0" | "1" | "2" | "3" | "4" | ""
  birthDate: string; // "YYYY-MM-DD" | ""
  bio: string;
  vlrId: string;
  valId: string;
  esportsPuuids: string[];
  /** The accounts the form was opened with, so one added meanwhile by a map fetch is not removed. */
  loadedEsportsPuuids: string[];
  liquipediaLink: string;
  isActive: boolean;
  socials: Partial<Record<(typeof SOCIAL_KEYS)[number], string>>;
};

export type PlayerProfileField =
  "handle" | "countryCode" | "secondaryCountryCode" | "pronouns" | "birthDate" | "vlrId" | "valId" | "esportsPuuids" | "liquipediaLink" | "bio";
export type PlayerProfileFieldErrors = Partial<Record<PlayerProfileField, string>> & {
  socials?: Partial<Record<(typeof SOCIAL_KEYS)[number], string>>;
};
export type PlayerProfileResult =
  { ok: true } | { ok: false; fieldErrors: PlayerProfileFieldErrors; /** Values named by an error text. */ errorValues?: { puuid: string; handle?: string } };

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function updatePlayerProfile(game: GameSlug, playerId: number, input: PlayerProfileInput): Promise<PlayerProfileResult> {
  const { people } = gameTables(game);
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.playersEdit);

  const fieldErrors: PlayerProfileFieldErrors = {};

  const handle = input.handle.trim();
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const countryCode = input.countryCode.trim();
  const secondaryCountryCode = input.secondaryCountryCode.trim();
  const bio = input.bio.trim();
  const vlrId = gameHasVlr(game) ? input.vlrId.trim() : "";
  const liquipediaLink = input.liquipediaLink.trim();

  if (!handle) fieldErrors.handle = "required";
  else if (handle.length > 255) fieldErrors.handle = "tooLong";

  if (countryCode && !isValidCountryCode(countryCode)) fieldErrors.countryCode = "invalid";
  if (secondaryCountryCode && !isValidCountryCode(secondaryCountryCode)) fieldErrors.secondaryCountryCode = "invalid";

  let pronounsValue: number | null = null;
  if (input.pronouns) {
    const n = Number(input.pronouns);
    if (!(PRONOUN_OPTIONS as readonly number[]).includes(n)) fieldErrors.pronouns = "invalid";
    else pronounsValue = n;
  }

  const birthDate = input.birthDate.trim();
  const birthDateIssue = birthDate ? birthDateError(birthDate) : null;
  if (birthDateIssue) fieldErrors.birthDate = birthDateIssue;

  if (bio.length > 2000) fieldErrors.bio = "tooLong";

  let vlrIdValue: number | null = null;
  if (vlrId) {
    if (!/^\d+$/.test(vlrId) || Number(vlrId) > 99_999_999) fieldErrors.vlrId = "invalid";
    else vlrIdValue = Number(vlrId);
  }

  if (liquipediaLink && !isValidUrl(liquipediaLink)) fieldErrors.liquipediaLink = "invalid";

  const valId = input.valId.trim();
  const esportsPuuids = [...new Set(input.esportsPuuids.map((puuid) => puuid.trim()).filter(Boolean))];
  let errorValues: { puuid: string; handle?: string } | undefined;

  const hasRiotIds = game === "valorant";
  if (hasRiotIds && valId.length > 255) fieldErrors.valId = "tooLong";

  const [existing] = await db.select().from(people).where(eq(people.id, playerId)).limit(1);
  if (!existing) return { ok: false, fieldErrors: { handle: "notFound" } };

  // Uniqueness checks only run once the field is otherwise well-formed, and
  // only hit the DB when the value actually changed — Riot IDs are unique
  // per person and normally set by the ingestion pipeline, not typed by hand.
  if (hasRiotIds && !fieldErrors.valId && valId) {
    const [taken] = await db
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.valId, valId), ne(people.id, playerId)))
      .limit(1);
    if (taken) fieldErrors.valId = "taken";
  }
  const currentPuuids = hasRiotIds ? await listEsportsPuuids(playerId) : [];
  const addedPuuids = hasRiotIds ? esportsPuuids.filter((puuid) => !currentPuuids.includes(puuid)) : [];
  const removedPuuids = hasRiotIds ? currentPuuids.filter((puuid) => input.loadedEsportsPuuids.includes(puuid) && !esportsPuuids.includes(puuid)) : [];
  const invalidPuuid = addedPuuids.find((puuid) => puuid.length > 255 || /\s/.test(puuid));
  if (invalidPuuid !== undefined) {
    fieldErrors.esportsPuuids = "puuidInvalid";
    errorValues = { puuid: invalidPuuid };
  } else {
    const held = await findEsportsAccountHeldByOther(addedPuuids, playerId);
    if (held) {
      fieldErrors.esportsPuuids = "puuidTaken";
      errorValues = held;
    }
  }

  const socials: Record<string, string> = {};
  const socialErrors: Partial<Record<(typeof SOCIAL_KEYS)[number], string>> = {};
  for (const key of SOCIAL_KEYS) {
    const value = input.socials[key]?.trim();
    if (!value) continue;
    const error = personSocialError(key, value);
    if (error) socialErrors[key] = error;
    else socials[key] = key === "discord" ? (normalizeDiscordValue(value) ?? value) : value;
  }
  if (Object.keys(socialErrors).length > 0) fieldErrors.socials = socialErrors;

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors, errorValues };

  const aliases = [...new Set(input.aliases.map((a) => a.trim()).filter(Boolean))];

  const identityValues = {
    handle,
    aliases,
    firstName: firstName || null,
    lastName: lastName || null,
    countryCode: countryCode || null,
    secondaryCountryCode: secondaryCountryCode || null,
    pronouns: pronounsValue,
    birthDate: birthDate || null,
    bio: bio || null,
    socials,
  };
  const profileValues = {
    liquipediaLink: liquipediaLink || null,
    isActive: input.isActive,
    ...(hasRiotIds ? { vlrId: vlrIdValue, valId: valId || null } : {}),
  };
  class PuuidTakenError extends Error {
    constructor(readonly puuid: string) {
      super("PUUID claimed by another person");
    }
  }
  try {
    await db.transaction(async (tx) => {
      await updatePersonIdentity(tx, playerId, identityValues);
      await updatePersonProfile(tx, game, playerId, profileValues);
      const [claimedPuuid] = await changeEsportsAccounts(tx, playerId, addedPuuids, removedPuuids);
      // Another person took the PUUID since the check above, nothing is saved
      if (claimedPuuid !== undefined) throw new PuuidTakenError(claimedPuuid);
      const nextPuuids = [...currentPuuids.filter((puuid) => !removedPuuids.includes(puuid)), ...addedPuuids];
      const changes = diffChanges(
        { ...existing, esportsPuuids: currentPuuids },
        { ...identityValues, ...profileValues, ...(hasRiotIds ? { esportsPuuids: nextPuuids } : {}) },
      );
      if (Object.keys(changes).length > 0) {
        await logActivity(
          { game, subject: "player", subjectId: playerId, event: "updated", description: `Updated player #${playerId} (${handle})`, actorUserId, changes },
          tx,
        );
      }
    });
  } catch (error) {
    if (error instanceof PuuidTakenError) return { ok: false, fieldErrors: { esportsPuuids: "puuidTaken" }, errorValues: { puuid: error.puuid } };
    throw error;
  }
  // Match scoreboards show the current handle.
  updateTag(MATCH_STATS_TAG);

  return { ok: true };
}

export type { LinkUserResult } from "@/lib/person-link-service";

export async function linkUserToPlayer(game: GameSlug, playerId: number, userId: string): Promise<LinkUserResult> {
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.playersEdit);
  return linkUserToPersonEntry(game, playerId, userId, actorUserId);
}

export async function unlinkUserFromPlayer(game: GameSlug, playerId: number): Promise<LinkUserResult> {
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.playersEdit);
  return unlinkUserFromPersonEntry(game, playerId, actorUserId);
}

export type { UserPickerResult } from "@/lib/user-search";

/** Typo-tolerant user search backing UserPicker — for the player "linked account" flow. */
export async function searchUsersForLink(query: string): Promise<UserPickerResult[]> {
  await requireActorAccess();
  return searchUsersQuery(query);
}

export type { PersonPickerResult } from "@/lib/person-search";

/**
 * Typo-tolerant people search backing PersonPicker (the roster "add
 * member" dropdown). Read-only, but still gated behind admin access since
 * it's reachable as its own server-action endpoint.
 */
export async function searchPeople(game: GameSlug, query: string): Promise<PersonPickerResult[]> {
  await requireActorAccess(game);
  return searchPeopleQuery(game, query, undefined, undefined, "exclude", "all");
}

/** People who already have this handle in any game (same comparison as the duplicates page), for the warning before one more is created. */
export async function findPeopleWithHandle(game: GameSlug, handle: string): Promise<{ id: number; handle: string }[]> {
  await requireAdminActorId(game, PERMISSIONS.playersCreate);
  const value = handle.trim();
  if (!value) return [];
  return db
    .select({ id: sharedPeople.id, handle: sharedPeople.handle })
    .from(sharedPeople)
    .where(sql`lower(${sharedPeople.handle}) = lower(${value})`)
    .orderBy(asc(sharedPeople.id))
    .limit(10);
}

export type CreatePlayerInput = { handle: string; countryCode: string; vlrId: string; teamId: string };
export type CreatePlayerField = "handle" | "countryCode" | "vlrId" | "teamId";
export type CreatePlayerFieldErrors = Partial<Record<CreatePlayerField, string>>;
export type CreatePlayerResult = { ok: true; id: number } | { ok: false; fieldErrors: CreatePlayerFieldErrors };

/**
 * Quick-create from the admin players list — mirrors V1
 * PlayerController::store (handle required, everything else optional).
 * When a team is picked the new player joins its current roster as
 * 'player' starting today, same as V1's RosterService::addMember call.
 */
export async function createPlayer(game: GameSlug, input: CreatePlayerInput): Promise<CreatePlayerResult> {
  const { teams, rosterMemberships } = gameTables(game);
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.playersCreate);

  const fieldErrors: CreatePlayerFieldErrors = {};

  const handle = input.handle.trim();
  const countryCode = input.countryCode.trim();
  const vlrId = gameHasVlr(game) ? input.vlrId.trim() : "";
  const teamId = input.teamId.trim();

  if (!handle) fieldErrors.handle = "required";
  else if (handle.length > 255) fieldErrors.handle = "tooLong";

  if (countryCode && !isValidCountryCode(countryCode)) fieldErrors.countryCode = "invalid";

  let vlrIdValue: number | null = null;
  if (vlrId) {
    if (!/^\d+$/.test(vlrId) || Number(vlrId) > 99_999_999) fieldErrors.vlrId = "invalid";
    else vlrIdValue = Number(vlrId);
  }

  let teamIdValue: number | null = null;
  if (teamId) {
    if (!/^\d+$/.test(teamId)) fieldErrors.teamId = "invalid";
    else {
      const [team] = await db
        .select({ id: teams.id })
        .from(teams)
        .where(eq(teams.id, Number(teamId)))
        .limit(1);
      if (!team) fieldErrors.teamId = "invalid";
      else teamIdValue = team.id;
    }
  }

  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const player = await db.transaction(async (tx) => {
    const created = { id: await createPerson(tx, game, { handle, countryCode: countryCode || null }, { vlrId: vlrIdValue, isActive: true }) };

    if (teamIdValue !== null) {
      await tx
        .insert(rosterMemberships)
        .values({ personId: created.id, teamId: teamIdValue, role: "player", period: openRangeFrom(new Date().toISOString().slice(0, 10)) });
      await logRosterChange(tx, { game, teamId: teamIdValue, personId: created.id, role: "player", actorUserId, action: "Added" });
    }
    await logActivity(
      { game, subject: "player", subjectId: created.id, event: "created", description: `Created player #${created.id} (${handle})`, actorUserId },
      tx,
    );

    return created;
  });

  return { ok: true, id: player.id };
}

/** Typo-tolerant team search backing TeamPicker — mirrors searchPeople above, for the player-side "add team history" picker. Ghost teams are included by default, admins can still place them. */
export async function searchTeams(game: GameSlug, query: string, ghosts: "include" | "exclude" = "include") {
  await requireActorAccess(game);
  return searchTeamsQuery(game, query, undefined, ghosts, true);
}

export type AddTeamHistoryField = "team" | "role" | "lanes" | "from" | "until" | "inactiveSince" | "joinSource" | "leftSource";
export type AddTeamHistoryFieldErrors = Partial<Record<AddTeamHistoryField, string>>;
export type AddTeamHistoryResult = { ok: true } | { ok: false; fieldErrors: AddTeamHistoryFieldErrors };

/** Player-side mirror of admin-teams.ts::addTeamRosterMember — same anti-overlap rule, just keyed the other way (fixed person, picked team). */
export async function addPlayerTeamHistoryEntry(
  game: GameSlug,
  personId: number,
  teamId: number | null,
  role: string,
  from: string,
  until: string,
  hasLeft: boolean,
  inactiveSince: string | null,
  joinSource: string,
  leftSource: string,
  closeMembershipIds: number[] = [],
  lanes: string[] = [],
): Promise<AddTeamHistoryResult> {
  const { people, teams, rosterMemberships } = gameTables(game);
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.playersEdit);

  const fieldErrors: AddTeamHistoryFieldErrors = {};

  if (!teamId) fieldErrors.team = "required";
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

  const [person] = await db.select({ id: people.id }).from(people).where(eq(people.id, personId)).limit(1);
  if (!person) return { ok: false, fieldErrors: { team: "personNotFound" } };

  const [team] = await db
    .select({ id: teams.id })
    .from(teams)
    .where(eq(teams.id, teamId as number))
    .limit(1);
  if (!team) return { ok: false, fieldErrors: { team: "teamNotFound" } };

  const period = until ? `[${from},${until})` : openRangeFrom(from);
  const isOngoing = !hasLeft;

  await db.transaction(async (tx) => {
    if (isOngoing) await closeOpenMemberships(game, tx, closeMembershipIds, personId, teamId as number, from);

    const [created] = await tx
      .insert(rosterMemberships)
      .values({
        personId,
        teamId: teamId as number,
        role,
        period,
        hasLeft,
        inactiveSince: inactiveSince || null,
        joinSource: normalizeRosterSource(joinSource),
        leftSource: normalizeRosterSource(leftSource),
      })
      .returning({ id: rosterMemberships.id });
    await replaceEntryLanes(game, tx, created!.id, role, lanes);
    await logRosterChange(tx, { game, teamId: teamId as number, personId, role, actorUserId, action: "Added" });
  });

  return { ok: true };
}

export type TeamHistoryEntryField = "role" | "lanes" | "from" | "until" | "inactiveSince" | "joinSource" | "leftSource";
export type TeamHistoryEntryFieldErrors = Partial<Record<TeamHistoryEntryField, string>>;
export type TeamHistoryEntryResult = { ok: true } | { ok: false; fieldErrors: TeamHistoryEntryFieldErrors };

/** Player-side mirror of admin-teams.ts::updateRosterMemberEntry — inline edit for an existing team-history card (role/join/left/inactive, not reassigning the team itself). */
export async function updatePlayerTeamHistoryEntry(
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
): Promise<TeamHistoryEntryResult> {
  const { rosterMemberships } = gameTables(game);
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.playersEdit);

  const fieldErrors: TeamHistoryEntryFieldErrors = {};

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

export type DeletePlayerResult = { ok: true } | { ok: false; error: "notFound" | "inUse" };

/**
 * Removes a player from this game (its identity too when no other game has it). A player who
 * has played in a tournament of this game, or has match stats, is refused as "inUse".
 */
export async function deletePlayer(game: GameSlug, playerId: number): Promise<DeletePlayerResult> {
  const { people } = gameTables(game);
  const actorUserId = await requireAdminActorId(game, PERMISSIONS.playersDelete);

  const [existing] = await db.select({ id: people.id, handle: people.handle }).from(people).where(eq(people.id, playerId)).limit(1);
  if (!existing) return { ok: false, error: "notFound" };

  try {
    const outcome = await db.transaction(async (tx) => {
      const removed = await removePersonFromGame(tx, game, playerId);
      if (removed === "inUse") return removed;
      await logActivity(
        { game, subject: "player", subjectId: playerId, event: "deleted", description: `Deleted player #${playerId} (${existing.handle})`, actorUserId },
        tx,
      );
      return removed;
    });
    if (outcome === "inUse") return { ok: false, error: "inUse" };
  } catch (err) {
    // A reference added meanwhile, or from another game, fails its foreign key.
    if ((err as { cause?: { code?: string } }).cause?.code === "23503") return { ok: false, error: "inUse" };
    throw err;
  }

  return { ok: true };
}

export type AddPlayerToGameResult = { ok: true } | { ok: false; error: "invalidGame" | "notFound" | "alreadyThere" };

/** Gives an existing person a profile in another game, its identity is reused as is. */
export async function addPlayerToGame(targetGame: string, personId: number): Promise<AddPlayerToGameResult> {
  if (!isGameSlug(targetGame)) return { ok: false, error: "invalidGame" };
  const actorUserId = await requireActorPermission(PERMISSIONS.playersCreate, targetGame).then((access) => access.userId);

  const [person] = await db.select({ id: sharedPeople.id, handle: sharedPeople.handle }).from(sharedPeople).where(eq(sharedPeople.id, personId)).limit(1);
  if (!person) return { ok: false, error: "notFound" };

  const { personProfiles } = gameTables(targetGame);
  const created = await db.insert(personProfiles).values({ personId }).onConflictDoNothing().returning({ id: personProfiles.personId });
  if (created.length === 0) return { ok: false, error: "alreadyThere" };

  await logActivity({
    game: targetGame,
    subject: "player",
    subjectId: personId,
    event: "updated",
    description: `Added the ${targetGame} profile of player #${personId} (${person.handle})`,
    actorUserId,
  });
  return { ok: true };
}

export type RiotAccountError = "notLeague" | "playerNotFound" | "clusterInvalid" | "heldByOther" | "alreadyOnPlayer" | RiotErrorKind;
export type AddRiotAccountResult =
  | { ok: true }
  | {
      ok: false;
      error: RiotAccountError;
      /** The typed Riot ID, for riotIdInvalid and riotIdNotFound. */ riotId?: string;
      /** The person who holds the account, for heldByOther. */ holder?: string;
      /** Seconds Riot asked to wait, for rateLimited. */ retryAfterSeconds?: number;
    };

/**
 * Adds a Riot account to a League player by Riot ID and region. The relay resolves it to a PUUID (so a typo is
 * refused at once), it is stored with source "admin". An account another person holds is never moved.
 */
export async function addPlayerRiotAccount(game: GameSlug, playerId: number, riotIdText: string, cluster: string): Promise<AddRiotAccountResult> {
  if (game !== "lol") return { ok: false, error: "notLeague" };
  const actorUserId = await requireActorPermission(PERMISSIONS.playersEdit, game).then((access) => access.userId);

  const parsed = parseRiotId(riotIdText);
  if (!parsed) return { ok: false, error: "riotIdInvalid", riotId: riotIdText.trim() };
  if (!isRiotCluster(cluster)) return { ok: false, error: "clusterInvalid" };
  const [player] = await db.select({ id: lolPeople.id, handle: lolPeople.handle }).from(lolPeople).where(eq(lolPeople.id, playerId)).limit(1);
  if (!player) return { ok: false, error: "playerNotFound" };

  const account = await getLolAccountByRiotId(cluster, parsed.gameName, parsed.tagLine);
  if (!account.ok) {
    if (account.error.kind === "notFound") return { ok: false, error: "riotIdNotFound", riotId: riotIdText.trim() };
    const { kind, retryAfterSeconds } = relayProblem(account.error);
    return { ok: false, error: kind, retryAfterSeconds };
  }

  const holder = await accountHolder(account.data.puuid);
  if (holder) return holder.personId === playerId ? { ok: false, error: "alreadyOnPlayer" } : { ok: false, error: "heldByOther", holder: holder.handle };

  const riotId = formatRiotId(account.data);
  try {
    await db.transaction(async (tx) => {
      await insertAccount(tx, { puuid: account.data.puuid, personId: playerId, cluster, riotId, source: "admin" });
      await logActivity(
        {
          game,
          subject: "player",
          subjectId: playerId,
          event: "updated",
          description: `Added the Riot account ${riotId ?? account.data.puuid} to player #${playerId} (${player.handle})`,
          actorUserId,
          properties: { riotAccount: "added", riotId, puuid: account.data.puuid, cluster },
        },
        tx,
      );
    });
  } catch (err) {
    if (!isAccountTaken(err)) throw err;
    // Someone linked this account between the check and the insert.
    const winner = await accountHolder(account.data.puuid);
    if (winner?.personId === playerId) return { ok: false, error: "alreadyOnPlayer" };
    return { ok: false, error: "heldByOther", holder: winner?.handle };
  }
  return { ok: true };
}

/** Removes a Riot account from a League player. The player's imported stats stay, they are stored per person. */
export async function removePlayerRiotAccount(
  game: GameSlug,
  playerId: number,
  puuid: string,
): Promise<{ ok: true } | { ok: false; error: "notLeague" | "notFound" }> {
  if (game !== "lol") return { ok: false, error: "notLeague" };
  const actorUserId = await requireActorPermission(PERMISSIONS.playersEdit, game).then((access) => access.userId);

  const removed = await db.transaction(async (tx) => {
    const [row] = await tx
      .delete(lolPersonAccounts)
      .where(and(eq(lolPersonAccounts.puuid, puuid), eq(lolPersonAccounts.personId, playerId)))
      .returning({ riotId: lolPersonAccounts.riotId });
    if (!row) return false;
    const [player] = await tx.select({ handle: sharedPeople.handle }).from(sharedPeople).where(eq(sharedPeople.id, playerId)).limit(1);
    await logActivity(
      {
        game,
        subject: "player",
        subjectId: playerId,
        event: "updated",
        description: `Removed the Riot account ${row.riotId ?? puuid} from player #${playerId} (${player?.handle ?? ""})`,
        actorUserId,
        properties: { riotAccount: "removed", riotId: row.riotId, puuid },
      },
      tx,
    );
    return true;
  });
  return removed ? { ok: true } : { ok: false, error: "notFound" };
}
