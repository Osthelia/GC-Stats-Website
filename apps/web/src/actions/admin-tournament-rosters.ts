/**
 * GC-Stats - admin-tournament-rosters
 *
 * Admin server actions of the tournament rosters: read a pasted text, then save the reviewed rosters. Saving
 * registers the teams that are not entrants yet and creates the people who don't exist, after checking every value.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { and, eq, inArray } from "drizzle-orm";
import { adminDb as db } from "@gc-stats/db/client";
import { PERMISSIONS, gameTables, sharedPeople, valPersonEsportsAccounts } from "@gc-stats/db";
import type { GameSlug } from "@gc-stats/db/game";
import { parseRiotId } from "@gc-stats/lol-stats-engine";
import { hasAccess, requireActorPermission } from "@/lib/rbac";
import { logActivity } from "@/lib/activity-log";
import { createPerson, ensureGameProfiles } from "@/lib/person-service";
import { accountHolder, insertAccount } from "@/lib/lol-accounts";
import { X_HANDLE_RE } from "@/lib/roster-watch/constants";
import { entrantRolesFor, isStarterRole } from "@/lib/roster-roles";
import { parseRosterText, ROSTER_TEXT_MODES, type RosterTextMode } from "@/lib/tournament-roster/parse";
import { resolveRoster, type RelayWarning } from "@/lib/tournament-roster/resolve";
import { teamHandleKey, teamNameKey } from "@/lib/tournament-roster/keys";
import {
  MAX_ROSTER_MEMBERS,
  MAX_ROSTER_TEAMS,
  MAX_ROSTER_TEXT_LENGTH,
  type AnalysedTeam,
  type RosterBlockInput,
  type RosterMemberInput,
} from "@/lib/tournament-roster/types";

const PUUID_RE = /^[A-Za-z0-9_-]{20,100}$/;

/** A value usable as a database id (positive 32 bit integer). */
function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

async function findTournament(game: GameSlug, tournamentId: number): Promise<boolean> {
  const { tournaments } = gameTables(game);
  if (!isId(tournamentId)) return false;
  const [row] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  return Boolean(row);
}

export type AnalyseResult =
  | { ok: true; teams: AnalysedTeam[]; ignored: string[]; warning: RelayWarning | null }
  | { ok: false; error: "tournamentNotFound" | "entrantNotFound" | "textRequired" | "textTooLong" | "modeInvalid" | "nothingFound" | "tooMany" };

export async function analyseRosterText(
  game: GameSlug,
  tournamentId: number,
  input: { text: string; mode: RosterTextMode; entrantId: number | null },
): Promise<AnalyseResult> {
  await requireActorPermission(PERMISSIONS.tournamentsManage, game);
  const { entrants, teams } = gameTables(game);

  if (!(await findTournament(game, tournamentId))) return { ok: false, error: "tournamentNotFound" };
  if (!ROSTER_TEXT_MODES.includes(input?.mode)) return { ok: false, error: "modeInvalid" };
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (!text) return { ok: false, error: "textRequired" };
  if (text.length > MAX_ROSTER_TEXT_LENGTH) return { ok: false, error: "textTooLong" };

  let knownTeam: { id: number; name: string } | null = null;
  if (input.entrantId !== null) {
    if (!isId(input.entrantId)) return { ok: false, error: "entrantNotFound" };
    const [entrant] = await db
      .select({ teamId: entrants.teamId, teamName: teams.name })
      .from(entrants)
      .leftJoin(teams, eq(teams.id, entrants.teamId))
      .where(and(eq(entrants.id, input.entrantId), eq(entrants.tournamentId, tournamentId)))
      .limit(1);
    if (!entrant) return { ok: false, error: "entrantNotFound" };
    if (entrant.teamId !== null && entrant.teamName !== null) knownTeam = { id: entrant.teamId, name: entrant.teamName };
  }

  const parsed = parseRosterText(text, input.entrantId !== null ? "single" : input.mode);
  if (parsed.teams.length === 0) return { ok: false, error: "nothingFound" };
  if (parsed.teams.length > MAX_ROSTER_TEAMS || parsed.teams.some((team) => team.members.length > MAX_ROSTER_MEMBERS)) {
    return { ok: false, error: "tooMany" };
  }

  const resolved = await resolveRoster(game, parsed.teams, knownTeam);
  return { ok: true, teams: resolved.teams, ignored: parsed.ignored, warning: resolved.warning };
}

export type RosterError =
  | "required"
  | "invalid"
  | "tooLong"
  | "tooMany"
  | "notFound"
  | "duplicate"
  | "duplicateTeam"
  | "teamExists"
  | "tournamentNotFound"
  | "createForbidden"
  | "createTeamForbidden"
  | "accountHeld";

/** Errors are keyed `block.{i}`, `block.{i}.team` or `block.{i}.member.{j}.{role|person|handle|twitter}`. */
export type SaveRostersResult = { ok: true; teams: number; players: number } | { ok: false; errors: Record<string, RosterError> };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isNullableString = (value: unknown) => value === null || typeof value === "string";
const isNullableId = (value: unknown) => value === null || isId(value);

/** The payload comes from the client, its shape is checked before any value is used. */
function validateShape(blocks: unknown[]): Record<string, RosterError> {
  const errors: Record<string, RosterError> = {};
  for (const [i, block] of blocks.entries()) {
    if (
      !isObject(block) ||
      !isNullableId(block.entrantId) ||
      !isNullableId(block.teamId) ||
      typeof block.newTeamName !== "string" ||
      !isNullableString(block.sourceName) ||
      !isNullableString(block.sourceTwitter) ||
      !(block.members === null || Array.isArray(block.members))
    ) {
      errors[`block.${i}`] = "invalid";
      continue;
    }
    if (block.members === null) continue;
    if (block.members.length > MAX_ROSTER_MEMBERS) {
      errors[`block.${i}`] = "tooMany";
      continue;
    }
    for (const [j, member] of (block.members as unknown[]).entries()) {
      if (
        !isObject(member) ||
        typeof member.role !== "string" ||
        !isNullableId(member.personId) ||
        typeof member.handle !== "string" ||
        !isNullableString(member.twitter) ||
        !isNullableString(member.riotId) ||
        !isObject(member.accounts) ||
        !isNullableString(member.accounts.live) ||
        !isNullableString(member.accounts.esports)
      ) {
        errors[`block.${i}.member.${j}.person`] = "invalid";
      }
    }
  }
  return errors;
}

async function isAccountHeld(game: GameSlug, member: RosterMemberInput): Promise<boolean> {
  const { live, esports } = member.accounts;
  if (game === "lol") return live !== null && (await accountHolder(live)) !== null;
  const { people } = gameTables(game);
  if (live !== null) {
    const [row] = await db.select({ id: people.id }).from(people).where(eq(people.valId, live)).limit(1);
    if (row) return true;
  }
  if (esports !== null) {
    const [row] = await db
      .select({ id: valPersonEsportsAccounts.personId })
      .from(valPersonEsportsAccounts)
      .where(eq(valPersonEsportsAccounts.puuid, esports))
      .limit(1);
    if (row) return true;
  }
  return false;
}

/**
 * Two new members sharing an account or an X handle are one person, created once. Without
 * either, the same handle in the same team block is one person too.
 */
function newPersonKey(member: RosterMemberInput, blockIndex: number): string {
  const account = member.accounts.live ?? member.accounts.esports;
  if (account) return `account:${account}`;
  if (member.twitter) return `x:${member.twitter.toLowerCase()}`;
  return `name:${blockIndex}:${member.handle.trim().toLowerCase()}`;
}

async function validateBlocks(game: GameSlug, tournamentId: number, blocks: RosterBlockInput[], canCreatePeople: boolean, canCreateTeams: boolean) {
  const { entrants, teams } = gameTables(game);
  const errors: Record<string, RosterError> = {};
  const roles: readonly string[] = entrantRolesFor(game);

  const entrantRows = await db
    .select({ id: entrants.id, teamId: entrants.teamId, displayName: entrants.displayName })
    .from(entrants)
    .where(eq(entrants.tournamentId, tournamentId));
  const entrantById = new Map(entrantRows.map((row) => [row.id, row]));
  const entrantByTeam = new Map(entrantRows.flatMap((row) => (row.teamId === null ? [] : [[row.teamId, row] as const])));

  const teamIds = blocks.flatMap((block) => (block.entrantId === null && block.teamId !== null ? [block.teamId] : []));
  const teamRows = teamIds.length ? await db.select({ id: teams.id, name: teams.name }).from(teams).where(inArray(teams.id, teamIds)) : [];
  const teamById = new Map(teamRows.map((row) => [row.id, row]));

  const personIds = blocks.flatMap((block) => (block.members ?? []).flatMap((member) => (member.personId === null ? [] : [member.personId])));
  const personRows = personIds.length ? await db.select({ id: sharedPeople.id }).from(sharedPeople).where(inArray(sharedPeople.id, personIds)) : [];
  const knownPeople = new Set(personRows.map((row) => row.id));

  // A new team must not take the name of an existing one.
  const createsTeam = blocks.some((block) => block.entrantId === null && block.teamId === null);
  const takenNames = new Set(
    createsTeam ? (await db.select({ name: teams.name }).from(teams).where(eq(teams.isGhost, false))).map((row) => teamNameKey(row.name)) : [],
  );

  const targets = new Set<string>();
  for (const [i, block] of blocks.entries()) {
    let target: string | null = null;
    if (block.entrantId !== null) {
      if (!entrantById.has(block.entrantId)) errors[`block.${i}.team`] = "notFound";
      else target = `entrant:${block.entrantId}`;
    } else if (block.teamId !== null) {
      if (!teamById.has(block.teamId)) errors[`block.${i}.team`] = "notFound";
      else {
        const existing = entrantByTeam.get(block.teamId);
        target = existing ? `entrant:${existing.id}` : `team:${block.teamId}`;
      }
    } else {
      const name = block.newTeamName.trim();
      if (!canCreateTeams) errors[`block.${i}.team`] = "createTeamForbidden";
      else if (!name) errors[`block.${i}.team`] = "required";
      else if (name.length > 255) errors[`block.${i}.team`] = "tooLong";
      else if (teamNameKey(name) && takenNames.has(teamNameKey(name))) errors[`block.${i}.team`] = "teamExists";
      else target = `new:${teamNameKey(name) || name}`;
    }
    if (target) {
      if (targets.has(target)) errors[`block.${i}.team`] = "duplicateTeam";
      targets.add(target);
    }
    if ((block.sourceName?.length ?? 0) > 255 || (block.sourceTwitter !== null && !X_HANDLE_RE.test(block.sourceTwitter))) errors[`block.${i}`] = "invalid";

    if (block.members === null) continue;
    const seen = new Set<string>();
    for (const [j, member] of block.members.entries()) {
      const path = `block.${i}.member.${j}`;
      if (!roles.includes(member.role)) errors[`${path}.role`] = "invalid";

      if (member.personId !== null) {
        if (!knownPeople.has(member.personId)) errors[`${path}.person`] = "notFound";
      } else {
        const handle = member.handle.trim();
        if (!canCreatePeople) errors[`${path}.person`] = "createForbidden";
        else if (!handle) errors[`${path}.handle`] = "required";
        else if (handle.length > 255) errors[`${path}.handle`] = "tooLong";
        if (member.twitter !== null && !X_HANDLE_RE.test(member.twitter)) errors[`${path}.twitter`] = "invalid";
        const puuids = [member.accounts.live, member.accounts.esports].filter((puuid) => puuid !== null);
        if (puuids.some((puuid) => !PUUID_RE.test(puuid)) || (member.riotId !== null && !parseRiotId(member.riotId))) errors[`${path}.person`] = "invalid";
        else if (puuids.length && (await isAccountHeld(game, member))) errors[`${path}.person`] = "accountHeld";
      }

      const identity = member.personId !== null ? `id:${member.personId}` : newPersonKey(member, i);
      if (seen.has(`${identity}:${member.role}`)) errors[`${path}.person`] = "duplicate";
      seen.add(`${identity}:${member.role}`);
    }
  }
  return { errors, entrantById, entrantByTeam, teamById };
}

export async function saveTournamentRosters(game: GameSlug, tournamentId: number, blocks: RosterBlockInput[]): Promise<SaveRostersResult> {
  const access = await requireActorPermission(PERMISSIONS.tournamentsManage, game);
  const actorUserId = access.userId;
  const { entrants, entrantMembers, teams, teamExternalLinks } = gameTables(game);

  if (!(await findTournament(game, tournamentId))) return { ok: false, errors: { form: "tournamentNotFound" } };
  if (!Array.isArray(blocks) || blocks.length === 0) return { ok: false, errors: { form: "required" } };
  if (blocks.length > MAX_ROSTER_TEAMS) return { ok: false, errors: { form: "tooMany" } };

  const shapeErrors = validateShape(blocks);
  if (Object.keys(shapeErrors).length > 0) return { ok: false, errors: shapeErrors };

  const canCreatePeople = hasAccess(access, PERMISSIONS.playersCreate);
  const canCreateTeams = hasAccess(access, PERMISSIONS.teamsCreate);
  const { errors, entrantById, entrantByTeam, teamById } = await validateBlocks(game, tournamentId, blocks, canCreatePeople, canCreateTeams);
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  let players = 0;
  await db.transaction(async (tx) => {
    const created = new Map<string, number>();

    async function createMember(member: RosterMemberInput, blockIndex: number): Promise<number> {
      const key = newPersonKey(member, blockIndex);
      const already = created.get(key);
      if (already !== undefined) return already;

      const handle = member.handle.trim();
      const personId = await createPerson(
        tx,
        game,
        { handle, socials: member.twitter ? { twitter: `https://x.com/${member.twitter}` } : {} },
        { isActive: true, valId: member.accounts.live },
      );
      const gameName = member.riotId ? (parseRiotId(member.riotId)?.gameName ?? null) : null;
      if (game === "lol" && member.accounts.live) {
        await insertAccount(tx, { puuid: member.accounts.live, personId, cluster: "europe", riotId: member.riotId, source: "admin" });
      }
      if (game === "valorant" && member.accounts.esports) {
        await tx.insert(valPersonEsportsAccounts).values({ puuid: member.accounts.esports, personId, gameName });
      }
      await logActivity(
        {
          game,
          subject: "player",
          subjectId: personId,
          event: "created",
          description: `Created player #${personId} (${handle})`,
          actorUserId,
          properties: { tournamentId },
        },
        tx,
      );
      created.set(key, personId);
      return personId;
    }

    for (const [blockIndex, block] of blocks.entries()) {
      let entrant = block.entrantId !== null ? entrantById.get(block.entrantId) : block.teamId !== null ? entrantByTeam.get(block.teamId) : undefined;

      if (!entrant) {
        let team = block.teamId !== null ? teamById.get(block.teamId) : undefined;
        if (!team) {
          const name = block.newTeamName.trim();
          const socials: Record<string, string> = block.sourceTwitter ? { twitter: `https://x.com/${block.sourceTwitter}` } : {};
          const [row] = await tx.insert(teams).values({ name, socials, isActive: true }).returning({ id: teams.id });
          if (!row) throw new Error("Insert returned no row");
          team = { id: row.id, name };
          await logActivity(
            {
              game,
              subject: "team",
              subjectId: row.id,
              event: "created",
              description: `Created team #${row.id} (${name})`,
              actorUserId,
              properties: { tournamentId },
            },
            tx,
          );
        }
        const [row] = await tx
          .insert(entrants)
          .values({ tournamentId, kind: "team", teamId: team.id, displayName: team.name, seed: null })
          .returning({ id: entrants.id });
        if (!row) throw new Error("Insert returned no row");
        entrant = { id: row.id, teamId: team.id, displayName: team.name };
      }

      if (entrant.teamId !== null) {
        const links = [
          ...(block.sourceName && teamNameKey(block.sourceName) ? [{ externalKey: teamNameKey(block.sourceName), label: block.sourceName }] : []),
          ...(block.sourceTwitter ? [{ externalKey: teamHandleKey(block.sourceTwitter), label: `@${block.sourceTwitter}` }] : []),
        ];
        for (const link of links) {
          await tx
            .insert(teamExternalLinks)
            .values({ source: "text", teamId: entrant.teamId, ...link })
            .onConflictDoUpdate({ target: [teamExternalLinks.source, teamExternalLinks.externalKey], set: { teamId: entrant.teamId, label: link.label } });
        }
      }

      if (block.members !== null) {
        const rows = [];
        for (const member of block.members) {
          rows.push({
            entrantId: entrant.id,
            personId: member.personId ?? (await createMember(member, blockIndex)),
            role: member.role,
            isStarter: isStarterRole(member.role),
          });
        }
        await ensureGameProfiles(
          tx,
          game,
          rows.map((row) => row.personId),
        );
        await tx.delete(entrantMembers).where(eq(entrantMembers.entrantId, entrant.id));
        if (rows.length) await tx.insert(entrantMembers).values(rows).onConflictDoNothing();
        players += rows.length;
      }

      await logActivity(
        {
          game,
          subject: "tournament",
          subjectId: tournamentId,
          event: "updated",
          description: `Saved the roster of "${entrant.displayName}" for tournament #${tournamentId}`,
          actorUserId,
          properties: { section: "entrants", entrantId: entrant.id, members: block.members?.length ?? null },
        },
        tx,
      );
    }
  });

  return { ok: true, teams: blocks.length, players };
}
