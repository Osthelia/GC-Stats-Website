/**
 * GC-Stats - run
 *
 * Searches the Riot game of every map of a match being played, imports the sure ones and keeps the doubtful ones
 * for an admin.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import type { RiotMatchDto } from "@gc-stats/map-stats-engine";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { gameTables, valMapFetchCandidates as candidates, valorantTables } from "@gc-stats/db";
import { getMatch, type RiotRelayRegion } from "@/lib/riot-relay-client";
import { readAccountGames } from "@/lib/matchlist-store";
import { getRiotContent, resolveMapName } from "@/lib/riot-content-client";
import { resolveRiotRegion } from "@/lib/map-fetch/riot-region";
import { findSetOfContainer } from "@/lib/map-fetch/set-riot-client";
import { findPersonIdsByPuuids } from "@/lib/map-fetch/identity-resolution";
import { fetchMapData } from "@/lib/map-fetch/fetch-map-data";
import { searchTargets, type SearchTarget } from "@/lib/game-search/clients";
import { listEsportsPuuids } from "@/lib/val-esports-accounts";
import { MAP_UNKNOWN } from "@/lib/valorant-maps";
import { matchTag } from "@/lib/cache-tags";
import { logActivity } from "@/lib/activity-log";
import { areRoundsLogical, decideOutcome, isCoherentScore, isOnTime, isStandardGame, matchPlayers, type CheckId, type CheckResult } from "./checks";
import { loadTeamContext, previousEnds, type LiveMap, type TeamContext } from "./context";
import { RequestBudget } from "./budget";

const GAME = "valorant" as const;
const HOUR = 60 * 60 * 1000;
/** A match counts as live from 5 minutes before its scheduled time, for this long, whatever its status. */
const LIVE_HOURS = 12;
const EARLY_MINUTES = 5;
/** How far around the expected time a game is still looked at, to offer it to an admin. */
const SEARCH_BEFORE = 30 * 60 * 1000;
const SEARCH_AFTER = 90 * 60 * 1000;
/** Failures belonging to the game itself, it is never evaluated again. */
const GAME_DEFECTS: CheckId[] = ["gameType", "score", "rounds"];
// Without the game itself, a map is held to last this long.
const ASSUMED_MAP_LENGTH = 45 * 60 * 1000;

/** The first map without a game of each live match, when its map is defined. */
async function findLiveMaps(now: Date): Promise<LiveMap[]> {
  const { matches, stageContainers, stages, tournaments } = gameTables(GAME);
  const { maps } = valorantTables;
  const rows = await db
    .select({
      mapId: maps.id,
      mapName: maps.mapName,
      order: maps.order,
      matchId: matches.id,
      containerId: stageContainers.id,
      containerType: stageContainers.containerType,
      containerConfig: stageContainers.config,
      stageId: stages.id,
      tournamentId: tournaments.id,
      region: tournaments.region,
      round: matches.round,
      scheduledAt: matches.scheduledAt,
      entrantAId: matches.entrantAId,
      entrantBId: matches.entrantBId,
    })
    .from(maps)
    .innerJoin(matches, eq(matches.id, maps.matchId))
    .innerJoin(stageContainers, eq(stageContainers.id, matches.containerId))
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
    .where(
      and(
        isNull(maps.apiMatchId),
        eq(maps.isForfeit, false),
        eq(matches.isForfeit, false),
        isNotNull(matches.entrantAId),
        isNotNull(matches.entrantBId),
        gte(matches.scheduledAt, new Date(now.getTime() - LIVE_HOURS * HOUR)),
        lte(matches.scheduledAt, new Date(now.getTime() + EARLY_MINUTES * 60 * 1000)),
      ),
    )
    .orderBy(desc(matches.scheduledAt), asc(maps.order));

  const seen = new Set<number>();
  return rows.flatMap((row) => {
    if (seen.has(row.matchId)) return [];
    seen.add(row.matchId);
    if (!row.mapName || row.mapName === MAP_UNKNOWN) return [];
    return [{ ...row, mapName: row.mapName, scheduledAt: row.scheduledAt!, entrantAId: row.entrantAId!, entrantBId: row.entrantBId! }];
  });
}

type Fetched = { match: RiotMatchDto; client: "esports" | "live" };

/** Looks the games of both teams' players up and evaluates the ones played around the expected time. */
async function processMap(map: LiveMap, budget: RequestBudget, now: Date): Promise<"auto" | "review" | "none"> {
  const { people } = gameTables(GAME);
  const { maps } = valorantTables;
  const region: RiotRelayRegion | null = resolveRiotRegion(map.region);
  if (!region) return "none";
  const set = await findSetOfContainer(GAME, map.containerId);
  const esportsFirst = set?.riotClient === "esports";

  const games = new Map<string, Fetched | null>();
  async function readGame(matchId: string): Promise<Fetched | null> {
    if (games.has(matchId)) return games.get(matchId)!;
    if (!budget.take()) return null;
    const result = await getMatch(region!, matchId, { esportsFirst, allowRetry: () => budget.take() });
    const valid =
      result.ok && result.data.matchInfo && Array.isArray(result.data.players) && Array.isArray(result.data.teams) && Array.isArray(result.data.roundResults);
    const fetched: Fetched | null = valid && result.ok ? { match: result.data, client: result.servedByRegion === "esports" ? "esports" : "live" } : null;
    if (!result.ok && result.error.kind === "rateLimited") budget.exhaust();
    games.set(matchId, fetched);
    return fetched;
  }

  const ends = await previousEnds(map, async (apiMatchId, startedAt) => {
    const game = await readGame(apiMatchId);
    if (game?.match.matchInfo.gameLengthMillis) return game.match.matchInfo.gameStartMillis + game.match.matchInfo.gameLengthMillis;
    return startedAt ? startedAt.getTime() + ASSUMED_MAP_LENGTH : null;
  });
  const references = ends.length > 0 ? ends : [map.scheduledAt.getTime()];
  const from = Math.min(...references) - SEARCH_BEFORE;
  const to = Math.max(...references) + SEARCH_AFTER;

  const [teamA, teamB] = await Promise.all([loadTeamContext(map, map.entrantAId, now), loadTeamContext(map, map.entrantBId, now)]);
  const known = await db.select({ apiMatchId: candidates.apiMatchId, status: candidates.status }).from(candidates).where(eq(candidates.mapId, map.mapId));
  const settled = new Set(known.filter((c) => c.status !== "review").map((c) => c.apiMatchId));

  // Match id -> the players it was found through
  const found = new Map<string, { startedAt: number; via: Set<number> }>();
  const searchIds = [...new Set([...teamA.searchPlayers, ...teamB.searchPlayers])];
  const accounts = searchIds.length ? await db.select({ id: people.id, valId: people.valId }).from(people).where(inArray(people.id, searchIds)) : [];
  for (const personId of searchIds) {
    const esports = await listEsportsPuuids(personId);
    const live = accounts.find((a) => a.id === personId)?.valId;
    const targets: { target: SearchTarget; puuid: string }[] = searchTargets(region, set?.riotClient ?? null).flatMap((target) =>
      (target.client === "esports" ? esports.slice(-1) : live ? [live] : []).map((puuid) => ({ target, puuid })),
    );
    for (const { target, puuid } of targets) {
      if (!budget.take()) break;
      const { games: listed, error } = await readAccountGames(target.matchRegion, puuid);
      if (error?.kind === "rateLimited") budget.exhaust();
      for (const entry of listed) {
        if (entry.startedAt < from || entry.startedAt > to || settled.has(entry.matchId)) continue;
        const game = found.get(entry.matchId) ?? { startedAt: entry.startedAt, via: new Set<number>() };
        game.via.add(personId);
        found.set(entry.matchId, game);
      }
    }
  }
  if (found.size === 0) return "none";

  const used = await db
    .select({ apiMatchId: maps.apiMatchId })
    .from(maps)
    .where(and(inArray(maps.apiMatchId, [...found.keys()]), ne(maps.id, map.mapId)));
  for (const row of used) found.delete(row.apiMatchId!);

  const content = await getRiotContent(region === "esports" ? "eu" : region);
  let outcome: "review" | "none" = "none";
  // Oldest first: the earliest game fitting the map is the one that follows the previous
  for (const [apiMatchId, entry] of [...found].sort(([, x], [, y]) => x.startedAt - y.startedAt)) {
    const game = await readGame(apiMatchId);
    if (!game) continue;
    const { match } = game;
    const participants = match.players.filter((p) => !p.isObserver && (p.teamId === "Red" || p.teamId === "Blue"));
    const personByPuuid = await findPersonIdsByPuuids(
      GAME,
      participants.map((p) => p.puuid),
      game.client,
    );
    const players = matchPlayers([...personByPuuid.values()], teamA, teamB);
    const score = (color: "Red" | "Blue") => match.teams.find((t) => t.teamId === color)?.roundsWon ?? 0;
    const eligible = (team: TeamContext) => [...entry.via].some((id) => team.eligible.has(id));
    const playedOn = resolveMapName(content, match.matchInfo.mapId);

    const checks: CheckResult[] = [
      { id: "searchPlayer", passed: eligible(teamA) || eligible(teamB) },
      { id: "mapName", passed: playedOn === map.mapName, detail: { map: playedOn } },
      { id: "gameType", passed: isStandardGame(match) },
      { id: "score", passed: isCoherentScore(score("Red"), score("Blue")), detail: { score: `${score("Red")} - ${score("Blue")}` } },
      { id: "rounds", passed: areRoundsLogical(match) },
      {
        id: "knownPlayers",
        passed: participants.length > 0 && personByPuuid.size === participants.length,
        detail: { known: personByPuuid.size, total: participants.length },
      },
      {
        id: "timing",
        passed: isOnTime(match.matchInfo.gameStartMillis, map.scheduledAt.getTime(), ends),
        detail: { time: new Date(match.matchInfo.gameStartMillis).toISOString() },
      },
      { id: "players", passed: players.passed, detail: { a: players.a, b: players.b } },
    ];

    let decision = decideOutcome(checks, players);
    if (decision === "auto") {
      // The import fetches the match again, it counts against the budget.
      budget.take();
      const imported = await importGame(map, apiMatchId);
      if (imported) return "auto";
      checks.push({ id: "fetch", passed: false });
      decision = "review";
    }

    const broken = checks.some((check) => !check.passed && GAME_DEFECTS.includes(check.id));
    // Anything else can change with the match or the team pages, so the game is looked at again next time.
    if (decision === "ignore" && !broken) {
      await db.delete(candidates).where(and(eq(candidates.mapId, map.mapId), eq(candidates.apiMatchId, apiMatchId), eq(candidates.status, "review")));
      continue;
    }
    const status = decision === "review" ? "review" : "ignored";
    await db
      .insert(candidates)
      .values({ mapId: map.mapId, apiMatchId, status, checks })
      .onConflictDoUpdate({
        target: [candidates.mapId, candidates.apiMatchId],
        set: { status, checks, updatedAt: sql`now()` },
        setWhere: ne(candidates.status, "dismissed"),
      });
    if (status === "review") outcome = "review";
  }
  return outcome;
}

/** Stores the match id and its data. The map is left untouched when the data can't be read in full. */
async function importGame(map: LiveMap, apiMatchId: string): Promise<boolean> {
  const { maps } = valorantTables;
  const claimed = await db
    .update(maps)
    .set({ apiMatchId })
    .where(and(eq(maps.id, map.mapId), isNull(maps.apiMatchId)))
    .returning({ id: maps.id });
  if (claimed.length === 0) return false;
  let imported = false;
  try {
    imported = (await fetchMapData(GAME, map.mapId)).ok;
  } finally {
    if (!imported)
      await db
        .update(maps)
        .set({ apiMatchId: null })
        .where(and(eq(maps.id, map.mapId), eq(maps.apiMatchId, apiMatchId)));
  }
  if (!imported) return false;

  await db.delete(candidates).where(and(eq(candidates.mapId, map.mapId), eq(candidates.status, "review")));
  await logActivity({
    subject: "map",
    subjectId: map.mapId,
    event: "updated",
    description: `Auto fetched data of map #${map.mapId}`,
    actorUserId: null,
    properties: { matchId: map.matchId, section: "fetch", apiMatchId },
  });
  try {
    revalidateTag(matchTag(GAME, map.matchId), { expire: 0 });
  } catch {
    // The in-process scheduler runs outside a request, the cache then expires on its own.
  }
  return true;
}

let running = false;

export async function runAutoFetch(now = new Date()): Promise<string> {
  // A slow run must not double the request rate.
  if (running) return "no run, the previous one is still going";
  running = true;
  try {
    const live = await findLiveMaps(now);
    const budget = new RequestBudget();
    let imported = 0;
    let review = 0;
    for (const map of live) {
      if (budget.empty) break;
      try {
        const outcome = await processMap(map, budget, now);
        if (outcome === "auto") imported++;
        else if (outcome === "review") review++;
      } catch (err) {
        console.warn("[auto-fetch] map #%s failed: %s", map.mapId, err instanceof Error ? err.message : String(err));
      }
    }
    if (imported === 0 && review === 0) return `no game imported for ${live.length} live map(s)`;
    return `imported ${imported} map(s), ${review} waiting for validation`;
  } finally {
    running = false;
  }
}
