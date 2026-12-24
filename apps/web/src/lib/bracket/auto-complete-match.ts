/**
 * GC-Stats - auto-complete-match
 *
 * After a map changes (fetch or manual edit), recomputes the series score
 * from its maps and, once decided, reports the result through the shared
 * match resolution service, propagating the win through the bracket. Must
 * run after the map data transaction commits.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq, inArray } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, valorantTablesOf } from "@gc-stats/db";
import { resolveMatch } from "./match-resolution-service";
import { listMatchMapResults } from "./repository";
import { reopenMatchResult } from "./reopen-match-result";
import { gameHasMaps, type GameSlug } from "@gc-stats/db/game";

export type MatchSyncWarning = "resultLocked" | "resultKept";

/**
 * Recomputes the series score from its completed maps. An undecided match
 * gets the running score; once decided, the result goes through the same
 * `resolveMatch` entry point a manual "report result" action uses — this is
 * what actually propagates the win through the bracket (bracketEdges, group
 * standings, qualifications). Mirrors V1's GameMapController::recomputeMatchScore.
 *
 * An already completed match follows its corrected maps too. A new winner, or
 * a series no longer decided, first takes back the old propagation, which is
 * only possible while nothing fed by the result has started: otherwise the
 * match is left as is and "resultLocked" is returned. "resultKept" means the
 * remaining maps are too few to contradict the recorded result, which the
 * caller reports after a map removal. Forfeits are never touched.
 *
 * Always called AFTER the map data transaction has committed, never nested
 * inside it — `resolveMatch` opens its own transaction on a separate
 * connection, which would not see uncommitted writes from an outer one.
 */
export async function maybeAutoCompleteMatchFromMaps(game: GameSlug, matchId: number): Promise<MatchSyncWarning | undefined> {
  const { matches } = gameTables(game);
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) return;
  if (match.entrantAId === null || match.entrantBId === null) return;

  const mapResults = await listMatchMapResults(game, db, [matchId]);
  // Completed with a result: a Valorant map with both scores (a draw included), a LoL game with a winner.
  const playedMaps = mapResults.filter((map) => map.winner !== null || (map.isCompleted && map.roundsA !== null && map.roundsB !== null));

  const winsA = mapResults.filter((map) => map.winner === "a").length;
  const winsB = mapResults.filter((map) => map.winner === "b").length;

  const majority = Math.ceil(match.bestOf / 2);
  // BO1: the match score IS the map's round score, not a 1-0 map-win tally. LoL has no rounds, so its BO1 stays 1-0.
  const decidingMap = playedMaps[0];
  const [scoreA, scoreB] =
    match.bestOf === 1 && decidingMap && decidingMap.roundsA !== null && decidingMap.roundsB !== null
      ? [decidingMap.roundsA, decidingMap.roundsB]
      : [winsA, winsB];
  const winnerId = winsA >= majority ? match.entrantAId : winsB >= majority ? match.entrantBId : null;

  // Valorant only: a closed unplayed map is completed without any score; it reopens if the series is no longer decided.
  // Only applied once the match is known to be resolved or reopened, never to one left as is.
  const syncUnscoredMaps = async () => {
    if (!gameHasMaps(game)) return;
    const { maps } = valorantTablesOf(game);
    const isUnscored = (map: (typeof mapResults)[number]) => map.roundsA === null && map.roundsB === null;
    const toToggle = mapResults.filter((map) => isUnscored(map) && map.isCompleted === (winnerId === null));
    if (toToggle.length > 0) {
      await db
        .update(maps)
        .set({ isCompleted: winnerId !== null })
        .where(
          inArray(
            maps.id,
            toToggle.map((map) => map.id),
          ),
        );
    }
  };

  if (match.status === "completed") {
    if (match.isForfeit || match.winnerId === null || mapResults.length === 0) return;
    if (winnerId === match.winnerId) {
      await syncUnscoredMaps();
      if (match.scoreA !== scoreA || match.scoreB !== scoreB) await db.update(matches).set({ scoreA, scoreB }).where(eq(matches.id, matchId));
      return;
    }
    if (winnerId === null) {
      // Maps of older matches may be partly filled in: only a full series can contradict the recorded result.
      const recordedMaps = match.bestOf === 1 ? 1 : (match.scoreA ?? Infinity) + (match.scoreB ?? Infinity);
      if (playedMaps.length < recordedMaps) return "resultKept";
    } else if (winnerId === match.entrantAId ? winsA <= winsB : winsB <= winsA) {
      return;
    }
    if (!(await reopenMatchResult(game, matchId))) return "resultLocked";
  }

  await syncUnscoredMaps();

  if (winnerId !== null) {
    await resolveMatch(game, { matchId, winnerId, scoreA, scoreB });
    return;
  }

  // No maps at all: leave whatever score an admin typed by hand.
  if (mapResults.length === 0) return;
  const runningA = playedMaps.length > 0 ? scoreA : null;
  const runningB = playedMaps.length > 0 ? scoreB : null;
  // A reopened match has just lost its stored score.
  if (match.status === "completed" || match.scoreA !== runningA || match.scoreB !== runningB) {
    await db.update(matches).set({ scoreA: runningA, scoreB: runningB }).where(eq(matches.id, matchId));
  }
}
