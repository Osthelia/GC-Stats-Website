/**
 * GC-Stats - deactivate-inactive-entities
 *
 * Scheduled job: flags players and teams as inactive once their last
 * completed match is older than a year. A person must also have no staff
 * role on a team, no organization entry and no production credit within that
 * year. A player roster entry only protects someone who never played a match.
 * Reactivation happens in the database when a match completes (migration 0112).
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, sql } from "drizzle-orm";
import { forEachGame } from "../for-each-game";
import type { GameSlug } from "@gc-stats/db/game";
import { db } from "@gc-stats/db/client";
import { gameTables, seriesMapTableOf } from "@gc-stats/db";

const INACTIVITY_MONTHS = 12;

/** A never active entity (no completed match) has a NULL last match, so the `<` comparison leaves it untouched. */
async function deactivateInactiveEntitiesForGame(game: GameSlug): Promise<string> {
  const { personProfiles, teams } = gameTables(game);
  const cutoff = new Date();
  cutoff.setUTCMonth(cutoff.getUTCMonth() - INACTIVITY_MONTHS);
  const cutoffIso = cutoff.toISOString();
  const cutoffDate = cutoffIso.slice(0, 10);

  const deactivatedTeams = await db
    .update(teams)
    .set({ isActive: false })
    .where(
      and(
        eq(teams.isActive, true),
        sql`(
          select max(m.scheduled_at) from ${gameTables(game).matches} m
          join ${gameTables(game).entrants} e on e.id in (m.entrant_a_id, m.entrant_b_id)
          where e.team_id = ${teams.id} and m.status = 'completed'
        ) < ${cutoffIso}`,
      ),
    )
    .returning({ id: teams.id });

  // Date of a production credit: the end of its tournament, resolved from whichever scope the credit targets (a credit's map is a Valorant map or a League game)
  const creditTournamentJoins = sql`
    left join ${seriesMapTableOf(game)} mp on mp.id = pc.map_id
    left join ${gameTables(game).matches} mt on mt.id = coalesce(pc.match_id, mp.match_id)
    left join ${gameTables(game).stageContainers} sc on sc.id = coalesce(pc.container_id, mt.container_id)
    left join ${gameTables(game).stages} st on st.id = coalesce(pc.stage_id, sc.stage_id)
    join ${gameTables(game).tournaments} t on t.id = coalesce(pc.tournament_id, st.tournament_id)`;
  const personMatches = sql`
    select 1 from ${gameTables(game).entrantMembers} em
    join ${gameTables(game).matches} m on em.entrant_id in (m.entrant_a_id, m.entrant_b_id)
    where em.person_id = ${personProfiles.personId} and m.status = 'completed'`;

  const deactivatedPeople = await db
    .update(personProfiles)
    .set({ isActive: false })
    .where(
      and(
        eq(personProfiles.isActive, true),
        // Already had some activity ever
        sql`(
          exists (${personMatches})
          or exists (select 1 from ${gameTables(game).rosterMemberships} where person_id = ${personProfiles.personId})
          or exists (select 1 from ${gameTables(game).organizationMemberships} where person_id = ${personProfiles.personId})
          or exists (select 1 from ${gameTables(game).productionCredits} where person_id = ${personProfiles.personId})
        )`,
        // No match within the year
        sql`not exists (${personMatches} and m.scheduled_at >= ${cutoffIso})`,
        // No team or organization entry within the year (period && [cutoff, ∞) : still open or ended since)
        sql`not exists (
          select 1 from ${gameTables(game).rosterMemberships} rm
          where rm.person_id = ${personProfiles.personId} and rm.period && daterange(${cutoffDate}::date, null)
            and (rm.role not in ('player', 'player-igl', 'sub') or not exists (${personMatches}))
        )`,
        sql`not exists (
          select 1 from ${gameTables(game).organizationMemberships} om
          where om.person_id = ${personProfiles.personId} and om.period && daterange(${cutoffDate}::date, null)
        )`,
        // No production within the year
        sql`not exists (
          select 1 from ${gameTables(game).productionCredits} pc ${creditTournamentJoins}
          where pc.person_id = ${personProfiles.personId} and t.end_date >= ${cutoffDate}::date
        )`,
      ),
    )
    .returning({ id: personProfiles.personId });

  return `deactivated ${deactivatedTeams.length} team(s) and ${deactivatedPeople.length} player(s) with no activity in ${INACTIVITY_MONTHS} months`;
}

export function deactivateInactiveEntities(): Promise<string> {
  return forEachGame(deactivateInactiveEntitiesForGame);
}
