/**
 * GC-Stats - standings
 *
 * Computes ranked group standings (swiss, round robin) with game/round
 * records read at request time from the series maps, not trusted from `group_entries`.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { gameTables } from "@gc-stats/db";
import {
  createSwissStandings,
  createRoundRobinStandings,
  type HeadToHeadRecord,
  type RankedStandingsEntry,
  type StandingsEntry,
} from "@osthelia/bracket-engine";
import { listMatchMapResults, type MatchMapResult, type Tx } from "./repository";
import { countsForStageScope, parseGroupConfig, type GroupContainerConfig } from "./config-types";
import { computeContainerPoints } from "./points";
import { disqualifiedEntrantIds, recordsFromMatches } from "./group-progression";
import { matchResults } from "./match-outcome";
import { buchholzMedianOf, buchholzOf } from "./median-buchholz";
import type { GameSlug } from "@gc-stats/db/game";

export type GroupStandingsEntry = RankedStandingsEntry & { position: number; mapWins: number; mapLosses: number; roundWins: number; roundLosses: number };

type MapRecord = { mapWins: number; mapLosses: number; roundWins: number; roundLosses: number };
export type StandingsMatch = { id: number; entrantAId: number | null; entrantBId: number | null; winnerId: number | null; status: string; isForfeit: boolean };
export type StandingsMap = Pick<MatchMapResult, "matchId" | "winner" | "isCompleted" | "isForfeit" | "roundsA" | "roundsB">;

const emptyMapRecord = (): MapRecord => ({ mapWins: 0, mapLosses: 0, roundWins: 0, roundLosses: 0 });

/** One map (or game) seen from each side, null when it has no result. A forfeited map counts as a map,
 *  but its score is not a round count. Only Valorant maps have rounds. */
function mapResult(map: StandingsMap): { a: MapRecord; b: MapRecord } | null {
  if (!map.isCompleted) return null;
  const aWon = map.winner === "a" ? 1 : 0;
  const bWon = map.winner === "b" ? 1 : 0;
  const hasRounds = !map.isForfeit && map.roundsA !== null && map.roundsB !== null;
  const roundsA = hasRounds ? map.roundsA! : 0;
  const roundsB = hasRounds ? map.roundsB! : 0;
  return {
    a: { mapWins: aWon, mapLosses: bWon, roundWins: roundsA, roundLosses: roundsB },
    b: { mapWins: bWon, mapLosses: aWon, roundWins: roundsB, roundLosses: roundsA },
  };
}

/**
 * Map and round totals per entrant, plus the head to head record of every pair over their
 * completed matches. Read at request time from the series maps, `group_entries` only
 * keeps match level counters.
 */
export function groupRecords(containerMatches: StandingsMatch[], containerMaps: StandingsMap[]) {
  const totals = new Map<number, MapRecord>();
  const meetings = new Map<number, Map<string, HeadToHeadRecord>>();

  const addTotals = (entrantId: number | null, delta: MapRecord) => {
    if (entrantId === null) return;
    const cur = totals.get(entrantId) ?? emptyMapRecord();
    totals.set(entrantId, {
      mapWins: cur.mapWins + delta.mapWins,
      mapLosses: cur.mapLosses + delta.mapLosses,
      roundWins: cur.roundWins + delta.roundWins,
      roundLosses: cur.roundLosses + delta.roundLosses,
    });
  };
  const addMeeting = (entrantId: number, opponentId: number, delta: Partial<HeadToHeadRecord>) => {
    const own = meetings.get(entrantId) ?? new Map<string, HeadToHeadRecord>();
    const cur = own.get(String(opponentId)) ?? { wins: 0, losses: 0, mapDiff: 0, roundDiff: 0 };
    own.set(String(opponentId), {
      wins: cur.wins + (delta.wins ?? 0),
      losses: cur.losses + (delta.losses ?? 0),
      mapDiff: cur.mapDiff + (delta.mapDiff ?? 0),
      roundDiff: cur.roundDiff + (delta.roundDiff ?? 0),
    });
    meetings.set(entrantId, own);
  };

  const matchById = new Map(containerMatches.map((m) => [m.id, m]));
  for (const m of containerMatches) {
    // A double forfeit is a loss for both, also between them.
    for (const r of matchResults(m)) addMeeting(r.entrantId, r.opponentId, r.won ? { wins: 1 } : { losses: 1 });
  }

  for (const map of containerMaps) {
    const match = matchById.get(map.matchId);
    const result = mapResult(map);
    if (!match || !result) continue;
    addTotals(match.entrantAId, result.a);
    addTotals(match.entrantBId, result.b);
    if (match.status !== "completed" || match.entrantAId === null || match.entrantBId === null) continue;
    const diff = (r: MapRecord) => ({ mapDiff: r.mapWins - r.mapLosses, roundDiff: r.roundWins - r.roundLosses });
    addMeeting(match.entrantAId, match.entrantBId, diff(result.a));
    addMeeting(match.entrantBId, match.entrantAId, diff(result.b));
  }

  return { totals, meetings };
}

async function loadGroupRecords(game: GameSlug, tx: Tx, containerIds: number[]) {
  const { matches } = gameTables(game);
  const containerMatches = await tx.select().from(matches).where(inArray(matches.containerId, containerIds));
  return groupRecords(
    containerMatches,
    await listMatchMapResults(
      game,
      tx,
      containerMatches.map((m) => m.id),
    ),
  );
}

type StageContainerRef = { id: number; containerType: string; config: unknown };

/** Which containers a group's matches are read from, and whether its table is limited to the pinned teams.
 *  `stageContainers` (every container of the group's stage) saves the lookup for callers that already hold them. */
async function resolveMatchScope(
  game: GameSlug,
  tx: Tx,
  containerId: number,
  config: GroupContainerConfig,
  stageContainers?: StageContainerRef[],
): Promise<{ containerIds: number[]; pinnedOnly: boolean }> {
  if (config.matchScope === "container") return { containerIds: [containerId], pinnedOnly: false };
  let siblings = stageContainers;
  if (!siblings) {
    const { stageContainers: containersTable } = gameTables(game);
    const sibling = alias(containersTable, "sibling");
    // One round trip: the group's stage and every container in it.
    siblings = await tx
      .select({ id: sibling.id, containerType: sibling.containerType, config: sibling.config })
      .from(containersTable)
      .innerJoin(sibling, eq(sibling.stageId, containersTable.stageId))
      .where(eq(containersTable.id, containerId));
  }
  return { containerIds: siblings.filter(countsForStageScope).map((c) => c.id), pinnedOnly: true };
}

/** Wins against the given teams, from a team's head to head records. */
export function winsAgainst(meetings: ReadonlyMap<string, HeadToHeadRecord> | undefined, opponents: ReadonlySet<number>): number {
  let wins = 0;
  for (const [opponentId, meeting] of meetings ?? []) if (opponents.has(Number(opponentId))) wins += meeting.wins;
  return wins;
}

/** Ranked standings for a group container, using the calculator that
 *  matches its configured format (swiss vs round robin). Wins/losses are
 *  derived from the matches, and an entrant playing in the group without a
 *  `group_entries` row is still listed. Pass the stage's containers when
 *  the caller already has them, a stage-scoped group then needs no lookup. */
export async function computeContainerStandings(
  game: GameSlug,
  tx: Tx,
  containerId: number,
  rawConfig: unknown,
  stageContainers?: StageContainerRef[],
): Promise<GroupStandingsEntry[]> {
  const { groupEntries } = gameTables(game);
  const config = parseGroupConfig(rawConfig);
  const { containerIds, pinnedOnly } = await resolveMatchScope(game, tx, containerId, config, stageContainers);
  const [storedEntries, matchRecord, points, records] = await Promise.all([
    tx.select().from(groupEntries).where(eq(groupEntries.containerId, containerId)),
    recordsFromMatches(game, tx, containerIds),
    config.pointsConfig ? computeContainerPoints(game, tx, containerIds, config.pointsConfig) : null,
    loadGroupRecords(game, tx, containerIds),
  ]);
  const storedById = new Map(storedEntries.map((e) => [e.entrantId, e]));
  // A disqualified team is left out of the table. Its matches still count for its opponents.
  const disqualified = await disqualifiedEntrantIds(game, tx, [...storedById.keys(), ...matchRecord.keys()]);
  // Cross-group play: the table is its pinned teams only, whoever else played the counted matches.
  const entrantIds = (pinnedOnly ? [...storedById.keys()] : [...new Set([...storedById.keys(), ...matchRecord.keys()])]).filter((id) => !disqualified.has(id));

  // A team's current wins as an opponent's score in Buchholz. A bye, and a win against a disqualified team, is a full
  // win on the table but worth the group's bye weight here.
  const byeWeight = config.type === "swiss" ? config.byeWeight : 1;
  const winsOf = (entrantId: number) =>
    (matchRecord.get(entrantId)?.wins ?? 0) +
    (storedById.get(entrantId)?.hadBye ? byeWeight : 0) -
    (1 - byeWeight) * winsAgainst(records.meetings.get(entrantId), disqualified);
  const isOpponent = (entrantId: number) => !disqualified.has(entrantId);

  const dtos: StandingsEntry[] = entrantIds.map((entrantId) => {
    const stored = storedById.get(entrantId);
    const record = matchRecord.get(entrantId) ?? { wins: 0, losses: 0 };
    const maps = records.totals.get(entrantId) ?? emptyMapRecord();
    return {
      id: String(entrantId),
      seed: stored?.seed ?? 0,
      wins: record.wins + (stored?.hadBye ? 1 : 0),
      losses: record.losses,
      // A Swiss group's Buchholz and Median-Buchholz come from the counted matches each time (median-buchholz.ts), not from the stored value.
      buchholz: config.type === "swiss" ? buchholzOf(records.meetings.get(entrantId), winsOf, isOpponent) : (stored?.buchholz ?? 0),
      ...(config.type === "swiss" ? { buchholzMedian: buchholzMedianOf(records.meetings.get(entrantId), winsOf, isOpponent) } : {}),
      roundDiff: maps.roundWins - maps.roundLosses,
      mapDiff: maps.mapWins - maps.mapLosses,
      meetings: records.meetings.get(entrantId),
      points: points?.get(entrantId) ?? 0,
    };
  });
  const withMapRecord = (ranked: (RankedStandingsEntry & { position: number })[]): GroupStandingsEntry[] =>
    ranked.map((r) => ({ ...r, ...(records.totals.get(Number(r.id)) ?? emptyMapRecord()) }));

  const { tiebreakerReset } = config;
  const calculator =
    config.type === "swiss"
      ? createSwissStandings({ tiebreakers: config.tiebreakers, tiebreakerReset })
      : createRoundRobinStandings({ tiebreakers: config.tiebreakers, tiebreakerReset });
  const ranked = calculator.recompute(dtos);
  // Points, when enabled, come before the match record and the tiebreakers.
  if (points) ranked.sort((a, b) => (b.points ?? 0) - (a.points ?? 0));
  // Those the chain leaves level are listed in seed order, and share their rank when the group says so.
  return withMapRecord(assignRanks(ranked, { shared: config.sharedRanks, byPoints: points !== null }));
}

/**
 * Final ranks of a table already in order. `position` is each team's place in the list (1, 2, 3, 4): qualification
 * rules and pick'em go by it. `rank` is what the table shows: the position, or with `shared` the rank of the first
 * team of a tie the tiebreakers could not break (1, 2, 2, 4). The engine already gives such a tie one rank; when
 * points rank the table first, the points must be equal too.
 */
export function assignRanks<T extends RankedStandingsEntry>(
  ordered: readonly T[],
  options: { shared: boolean; byPoints: boolean },
): (T & { position: number })[] {
  const out: (T & { position: number })[] = [];
  ordered.forEach((entry, i) => {
    const before = ordered[i - 1];
    const tied = options.shared && before !== undefined && before.rank === entry.rank && (!options.byPoints || (before.points ?? 0) === (entry.points ?? 0));
    out.push({ ...entry, position: i + 1, rank: tied ? out[i - 1]!.rank : i + 1 });
  });
  return out;
}
