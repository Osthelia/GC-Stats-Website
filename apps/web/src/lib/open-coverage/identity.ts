/**
 * GC-Stats - open-coverage identity
 *
 * Players of a followed site are not matched by hand: when a map is fetched,
 * each Riot player is found in the site data by Riot ID, then linked to the
 * person holding the PUUID, or to a new person named as on the site, and added
 * to the tournament roster.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, inArray, sql } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { openCoverageLinks as links, openCoverageSites as sites, valorantTables } from "@gc-stats/db";
import type { Snapshot } from "@osthelia/open-coverage";
import { logActivity } from "@/lib/activity-log";
import { findPersonIdsByPuuids, persistPuuidMapping, type RiotIdClient, type RiotPlayerRef } from "@/lib/map-fetch/identity-resolution";
import { createPerson, ensureGameProfile } from "@/lib/person-service";
import { isStarterRole } from "@/lib/roster-roles";
import { entrantRole, participantsByRiotId } from "./convert";
import { loadMappings, saveMapping } from "./mappings";

const GAME = "valorant" as const;
const { maps, matches, stageContainers, stages, entrants, entrantMembers, personProfiles } = valorantTables;

/** Does nothing for a map of a tournament that follows no site. A player the site data does not name is left to the admin. */
export async function linkCoveragePlayers(mapId: number, players: RiotPlayerRef[], riotClient: RiotIdClient): Promise<void> {
  // Several sites may follow the same tournament, one row per link
  const rows = await db
    .select({ matchId: matches.id, entrantAId: matches.entrantAId, entrantBId: matches.entrantBId, link: links })
    .from(maps)
    .innerJoin(matches, eq(matches.id, maps.matchId))
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .innerJoin(links, eq(links.tournamentId, stages.tournamentId))
    .innerJoin(sites, eq(sites.id, links.siteId))
    .where(and(eq(maps.id, mapId), eq(links.status, "active"), eq(sites.enabled, true)))
    .orderBy(links.id);

  // The link whose site knows this match
  let found;
  for (const row of rows) {
    const mappings = await loadMappings(row.link.siteId);
    const externalMatchId = [...mappings.match].find(([, id]) => id === row.matchId)?.[0];
    if (externalMatchId && row.link.snapshot) {
      found = { row, mappings, externalMatchId };
      break;
    }
  }
  if (!found) return;
  const { row, mappings, externalMatchId } = found;
  if (row.entrantAId === null || row.entrantBId === null) return;
  const snapshot = row.link.snapshot as Snapshot;
  const { siteId } = row.link;
  const participants = participantsByRiotId(snapshot, externalMatchId);
  if (participants.size === 0) return;

  const sides = await db
    .select({ id: entrants.id, teamId: entrants.teamId })
    .from(entrants)
    .where(inArray(entrants.id, [row.entrantAId, row.entrantBId]));
  const known = await findPersonIdsByPuuids(
    GAME,
    players.map((p) => p.puuid),
    riotClient,
  );
  const members = new Map(snapshot.teams.flatMap((t) => t.roster.map((m) => [m.playerId, m] as const)));

  for (const player of players) {
    const participant = participants.get(`${player.gameName}#${player.tagLine}`.toLowerCase());
    if (!participant) continue;
    const saved = mappings.player.get(participant.playerId);
    const personId = known.get(player.puuid) ?? saved;
    const member = members.get(participant.playerId);

    // A saved person who already has another live PUUID is a conflict for the admin to solve
    if (!known.has(player.puuid) && personId !== undefined && riotClient === "live") {
      const [current] = await db.select({ valId: personProfiles.valId }).from(personProfiles).where(eq(personProfiles.personId, personId)).limit(1);
      if (current?.valId) continue;
    }

    const teamId = mappings.team.get(participant.teamId);
    const entrantId = sides.find((s) => s.teamId !== null && s.teamId === teamId)?.id;

    const linked = await db.transaction(async (tx) => {
      // Two maps fetched at once may name the same new player: the second one waits, then reads who the first created
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`open-coverage:${siteId}:${participant.playerId}`}))`);
      let id = personId ?? (await loadMappings(siteId, tx)).player.get(participant.playerId);
      if (id === undefined) {
        // A site without a name for the person gives their id as handle
        const handle = participant.handle === participant.playerId ? player.gameName : participant.handle;
        id = await createPerson(tx, GAME, { handle: handle.slice(0, 255) });
        await logActivity(
          {
            game: GAME,
            subject: "player",
            subjectId: id,
            event: "created",
            description: `Created player #${id} (${handle}) from a followed tournament`,
            actorUserId: null,
          },
          tx,
        );
      } else await ensureGameProfile(tx, GAME, id);
      await saveMapping(tx, siteId, "player", participant.playerId, id);

      if (entrantId !== undefined) {
        const [already] = await tx
          .select({ id: entrantMembers.id })
          .from(entrantMembers)
          .where(and(eq(entrantMembers.entrantId, entrantId), eq(entrantMembers.personId, id)))
          .limit(1);
        const role = member ? entrantRole(member) : "player";
        if (!already)
          await tx
            .insert(entrantMembers)
            .values({ entrantId, personId: id, role, isStarter: isStarterRole(role) })
            .onConflictDoNothing();
      }
      return id;
    });
    mappings.player.set(participant.playerId, linked);

    if (!known.has(player.puuid)) await persistPuuidMapping(GAME, new Map([[player.puuid, linked]]), riotClient);
  }
}
