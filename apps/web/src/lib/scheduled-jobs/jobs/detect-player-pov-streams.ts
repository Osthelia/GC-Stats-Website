/**
 * GC-Stats - detect-player-pov-streams
 *
 * Scheduled job: for matches approaching or live, checks Twitch for
 * entrants' channels and records a player POV stream whenever one is live
 * with the tournament's configured player_pov_phrase in its title.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, eq, gte, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { forEachGame } from "../for-each-game";
import type { GameSlug } from "@gc-stats/db/game";
import { db } from "@gc-stats/db/client";
import { gameTables } from "@gc-stats/db";
import { getLiveStreams, type LiveStream } from "@/lib/twitch-client";
import { ENTRANT_PLAYER_ROLES } from "@/lib/roster-roles";
import { buildPovCandidates, type PovCandidate } from "@/lib/player-pov-candidates";
import { twitchLoginFrom } from "@/lib/twitch-login";

/** Start checking this long before the scheduled kickoff. */
const PRE_MATCH_WINDOW_MINUTES = 20;
/** Safety net: stop checking a still-`pending` match this stale — covers stuck/bad data, not a real delay. */
const MAX_PENDING_AGE_HOURS = 6;

/**
 * For every match approaching or currently live, checks Twitch for the
 * relevant entrants' channels and records a match_player_povs row for any
 * channel found live with a title containing the tournament's
 * player_pov_phrase (case-insensitive).
 *
 * Simplified from V1's matches:detect-player-povs: candidates are the
 * roster locked for the tournament (entrant_members), or the team's current
 * roster when none is locked. Whoever played its last matches is not mixed in.
 */
async function detectPlayerPovStreamsForGame(game: GameSlug): Promise<string> {
  const { matches } = gameTables(game);
  const now = new Date();
  const preMatchCutoff = new Date(now.getTime() + PRE_MATCH_WINDOW_MINUTES * 60 * 1000);
  const stalePendingCutoff = new Date(now.getTime() - MAX_PENDING_AGE_HOURS * 60 * 60 * 1000);

  const eligibleMatches = await db
    .select({
      id: matches.id,
      containerId: matches.containerId,
      entrantAId: matches.entrantAId,
      entrantBId: matches.entrantBId,
    })
    .from(matches)
    .where(
      or(
        eq(matches.status, "live"),
        and(
          eq(matches.status, "pending"),
          isNotNull(matches.entrantAId),
          isNotNull(matches.entrantBId),
          isNotNull(matches.scheduledAt),
          lte(matches.scheduledAt, preMatchCutoff),
          gte(matches.scheduledAt, stalePendingCutoff),
        ),
      ),
    );

  if (eligibleMatches.length === 0) return "no match to check";

  const containerIds = [...new Set(eligibleMatches.map((m) => m.containerId))];
  const tournamentByContainer = await getTournamentsByContainer(game, containerIds);

  const checkableMatches = eligibleMatches
    .map((match) => ({ match, tournament: tournamentByContainer.get(match.containerId) }))
    .filter(
      (m): m is { match: (typeof eligibleMatches)[number]; tournament: NonNullable<ReturnType<typeof tournamentByContainer.get>> } =>
        !!m.tournament?.active && !!m.tournament.playerPovPhrase,
    );

  if (checkableMatches.length === 0) return "checked 0 match(es), recorded/updated 0 POV stream(s)";

  const entrantIds = [...new Set(checkableMatches.flatMap((m) => [m.match.entrantAId, m.match.entrantBId]).filter((id): id is number => id !== null))];
  const candidatesByEntrant = await candidatesForEntrants(game, entrantIds);
  const allLogins = [...new Set([...candidatesByEntrant.values()].flat().map((c) => c.login))];
  const liveStreams = allLogins.length ? await getLiveStreams(allLogins) : new Map<string, LiveStream>();

  const streamLoginsByMatch = await getStreamLoginsByMatch(
    game,
    checkableMatches.map((m) => m.match.id),
  );

  let recorded = 0;

  for (const { match, tournament } of checkableMatches) {
    const streamLogins = streamLoginsByMatch.get(match.id);
    // A channel already listed as a stream of the match is not a POV.
    const candidates = [match.entrantAId, match.entrantBId]
      .filter((id): id is number => id !== null)
      .flatMap((id) => candidatesByEntrant.get(id) ?? [])
      .filter((c) => !streamLogins?.has(c.login));
    recorded += await recordLiveCandidates(game, match.id, candidates, liveStreams, tournament.playerPovPhrase as string);
  }

  return `checked ${checkableMatches.length} match(es), recorded/updated ${recorded} POV stream(s)`;
}

async function getTournamentsByContainer(game: GameSlug, containerIds: number[]) {
  const { stageContainers, stages, tournaments } = gameTables(game);
  const rows = await db
    .select({ containerId: stageContainers.id, active: tournaments.active, playerPovPhrase: tournaments.playerPovPhrase })
    .from(stageContainers)
    .innerJoin(stages, eq(stages.id, stageContainers.stageId))
    .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
    .where(inArray(stageContainers.id, containerIds));

  return new Map(rows.map((r) => [r.containerId, r]));
}

/** Twitch logins of the stream channels linked to each match. */
async function getStreamLoginsByMatch(game: GameSlug, matchIds: number[]): Promise<Map<number, Set<string>>> {
  const { matchStreams, streamChannels } = gameTables(game);
  const byMatch = new Map<number, Set<string>>();
  if (matchIds.length === 0) return byMatch;

  const rows = await db
    .select({ matchId: matchStreams.matchId, url: streamChannels.url })
    .from(matchStreams)
    .innerJoin(streamChannels, eq(streamChannels.id, matchStreams.streamChannelId))
    .where(and(inArray(matchStreams.matchId, matchIds), eq(streamChannels.platform, "twitch")));

  for (const row of rows) {
    const login = twitchLoginFrom(row.url);
    if (!login) continue;
    const logins = byMatch.get(row.matchId) ?? new Set<string>();
    logins.add(login);
    byMatch.set(row.matchId, logins);
  }

  return byMatch;
}

async function recordLiveCandidates(
  game: GameSlug,
  matchId: number,
  candidates: PovCandidate[],
  liveStreams: Map<string, LiveStream>,
  phrase: string,
): Promise<number> {
  const { matchPlayerPovs } = gameTables(game);
  if (candidates.length === 0 || liveStreams.size === 0) return 0;

  const lowerPhrase = phrase.toLowerCase();
  let recorded = 0;

  for (const candidate of candidates) {
    const stream = liveStreams.get(candidate.login);
    if (!stream || !stream.title.toLowerCase().includes(lowerPhrase)) continue;

    await db
      .insert(matchPlayerPovs)
      .values({
        matchId,
        entrantId: candidate.entrantId,
        personId: candidate.personId,
        twitchLogin: candidate.login,
        title: stream.title,
        url: stream.url,
        lastSeenLiveAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [matchPlayerPovs.matchId, matchPlayerPovs.twitchLogin],
        set: { title: stream.title, url: stream.url, lastSeenLiveAt: new Date() },
      });

    recorded++;
  }

  return recorded;
}

/** Loads the rosters and socials of every checkable entrant of this tick, see buildPovCandidates. */
async function candidatesForEntrants(game: GameSlug, entrantIds: number[]): Promise<Map<number, PovCandidate[]>> {
  const { entrants, entrantMembers, rosterMemberships, teams, people } = gameTables(game);
  if (entrantIds.length === 0) return new Map();

  const entrantRows = await db.select({ id: entrants.id, teamId: entrants.teamId }).from(entrants).where(inArray(entrants.id, entrantIds));
  const teamIds = [...new Set(entrantRows.map((e) => e.teamId).filter((id): id is number => id !== null))];

  const [teamRows, lockedMembers, currentMembers] = await Promise.all([
    teamIds.length ? db.select({ id: teams.id, socials: teams.socials }).from(teams).where(inArray(teams.id, teamIds)) : [],
    db
      .select({ entrantId: entrantMembers.entrantId, personId: entrantMembers.personId })
      .from(entrantMembers)
      .where(and(inArray(entrantMembers.entrantId, entrantIds), inArray(entrantMembers.role, ENTRANT_PLAYER_ROLES))),
    teamIds.length
      ? db
          .select({ teamId: rosterMemberships.teamId, personId: rosterMemberships.personId })
          .from(rosterMemberships)
          .where(
            and(
              inArray(rosterMemberships.teamId, teamIds),
              inArray(rosterMemberships.role, ENTRANT_PLAYER_ROLES),
              eq(rosterMemberships.hasLeft, false),
              isNull(rosterMemberships.inactiveSince),
              sql`${rosterMemberships.period} @> CURRENT_DATE`,
            ),
          )
      : [],
  ]);

  const personIds = [...new Set([...lockedMembers, ...currentMembers].map((m) => m.personId))];
  const personRows = personIds.length
    ? await db.select({ id: people.id, socials: people.socials }).from(people).where(inArray(people.id, personIds))
    : [];
  const twitchOf = (socials: unknown) => (socials as Record<string, unknown> | null)?.twitch;

  return buildPovCandidates({
    entrants: entrantRows,
    lockedMembers,
    currentMembers,
    teamTwitch: new Map(teamRows.map((t) => [t.id, twitchOf(t.socials)])),
    personTwitch: new Map(personRows.map((p) => [p.id, twitchOf(p.socials)])),
  });
}

export function detectPlayerPovStreams(): Promise<string> {
  return forEachGame(detectPlayerPovStreamsForGame);
}
