/**
 * GC-Stats - open-coverage convert
 *
 * Pure conversions from the Open Coverage model to the GC Stats one.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { createHash } from "node:crypto";
import type { Bracket, Match, RosterMember, Snapshot, Tournament } from "@osthelia/open-coverage";
import { EMPTY_POINTS, ROUND_ROBIN_TIEBREAKERS, SWISS_TIEBREAKERS, type GroupContainerConfig } from "@/lib/bracket/config-types";
import { isValidCountryCode } from "@/lib/countries";
import { MAP_OPTIONS, MAP_UNKNOWN } from "@/lib/valorant-maps";
import { ENTRANT_ROLES, type EntrantRole } from "@/lib/roster-roles";

type Group = Bracket["stages"][number]["groups"][number];
type Veto = Snapshot["results"][number]["veto"];
type Game = Snapshot["results"][number]["games"][number];
export type Side = "a" | "b";

/** Changes only when the data does, the generation time is left out. */
export function snapshotHash(snapshot: Snapshot): string {
  return createHash("sha256")
    .update(JSON.stringify({ ...snapshot, generatedAt: null }))
    .digest("hex");
}

export function entrantRole({ role, plays }: Pick<RosterMember, "role" | "plays">): EntrantRole {
  const key = role.trim().toLowerCase();
  if (key === "sub" || key === "substitute") return "sub";
  if ((ENTRANT_ROLES as readonly string[]).includes(key)) return key as EntrantRole;
  return plays ? "player" : "coach";
}

export function countryCodes(codes: string[]): { countryCode: string | null; secondaryCountryCode: string | null } {
  const [first = null, second = null] = codes.filter(isValidCountryCode);
  return { countryCode: first, secondaryCountryCode: second };
}

// GC Stats keys by network name of the site
const SOCIAL_NAMES: Record<string, string> = {
  x: "twitter",
  twitter: "twitter",
  twitch: "twitch",
  instagram: "instagram",
  youtube: "youtube",
  tiktok: "tiktok",
  website: "website",
};

/** Only http links of networks GC Stats knows. A person has no website field. */
export function socialLinks(socials: Record<string, string>, kind: "team" | "person"): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [network, url] of Object.entries(socials)) {
    const key = SOCIAL_NAMES[network];
    if (!key || (kind === "person" && key === "website")) continue;
    if (url.length <= 300 && /^https?:\/\//i.test(url) && URL.canParse(url)) result[key] = url;
  }
  return result;
}

export function mapName(name: string | null): string {
  return MAP_OPTIONS.find((option) => option.toLowerCase() === name?.trim().toLowerCase()) ?? MAP_UNKNOWN;
}

/** What to write on a map. A value the site does not have keeps the one entered here, unless the site corrected the result. */
export function mapValues(
  game: Game,
  current: { mapName: string | null; teamAScore: number | null; teamBScore: number | null; isCompleted: boolean; startedAt: Date | null } | undefined,
  corrected: boolean,
) {
  const local = corrected ? undefined : current;
  const name = mapName(game.map);
  return {
    mapName: name === MAP_UNKNOWN ? (current?.mapName ?? name) : name,
    teamAScore: game.scoreA ?? local?.teamAScore ?? null,
    teamBScore: game.scoreB ?? local?.teamBScore ?? null,
    isCompleted: game.status === "completed" || (local?.isCompleted ?? false),
    startedAt: game.startedAt ? new Date(game.startedAt) : (local?.startedAt ?? null),
  };
}

export interface Outcome {
  scoreA: number | null;
  scoreB: number | null;
  winner: Side | null;
  isForfeit: boolean;
}

/**
 * Score as GC Stats stores it: a lone -1 is the forfeit of that side, and a
 * completed BO1 takes the score of its game instead of 1 - 0.
 */
export function matchOutcome(match: Match, games: Game[]): Outcome {
  const winner: Side | null =
    match.winnerEntrantId === null
      ? null
      : match.winnerEntrantId === match.teamA?.entrantId
        ? "a"
        : match.winnerEntrantId === match.teamB?.entrantId
          ? "b"
          : null;
  let scoreA = match.teamA?.score ?? null;
  let scoreB = match.teamB?.score ?? null;
  if (match.status !== "completed") return { scoreA, scoreB, winner: null, isForfeit: false };

  if (match.forfeit !== null) {
    if (winner === null) return { scoreA: -1, scoreB: -1, winner: null, isForfeit: true };
    const won = Math.max((winner === "a" ? scoreA : scoreB) ?? 0, Math.ceil(match.bestOf / 2));
    return { scoreA: winner === "a" ? won : -1, scoreB: winner === "b" ? won : -1, winner, isForfeit: true };
  }

  const [game] = games;
  if (match.bestOf === 1 && games.length === 1 && game && game.scoreA !== null && game.scoreB !== null) {
    scoreA = game.scoreA;
    scoreB = game.scoreB;
  }
  return { scoreA, scoreB, winner, isForfeit: false };
}

export interface VetoRow {
  team: Side;
  mapName: string;
  type: "pick" | "ban" | "decider";
  side: "atk" | "def" | null;
  sidePickedBy: Side | null;
}

/** GC Stats keeps the side on the picked map, and credits the decider to the team choosing its side. */
export function vetoRows(veto: Veto): VetoRow[] {
  if (!veto) return [];
  const history = [...veto.history].sort((a, b) => a.seq - b.seq);
  return history.flatMap((step): VetoRow[] => {
    if (step.kind === "side" || step.map === null) return [];
    const choice = history.find((s) => s.kind === "side" && s.map === step.map);
    const side = choice?.side === "attack" ? "atk" : choice?.side === "defense" ? "def" : null;
    const sidePickedBy = step.kind === "ban" ? null : (choice?.team ?? null);
    const team = step.kind === "decider" ? (choice?.team ?? "a") : (step.team ?? "a");
    return [{ team, mapName: mapName(step.map), type: step.kind, side: step.kind === "ban" ? null : side, sidePickedBy }];
  });
}

/** Settings of a ranked group. What GC Stats has and the site does not send is kept from `current`. */
export function groupConfig(group: Group, current: Record<string, unknown> = {}): GroupContainerConfig {
  const swiss = group.format === "swiss";
  const settings = group.settings;
  const allowed: readonly string[] = swiss ? SWISS_TIEBREAKERS : ROUND_ROBIN_TIEBREAKERS;
  const tiebreakers = settings?.tiebreakers.filter((code) => allowed.includes(code));
  const shared = {
    matchScope: "container" as const,
    ...(tiebreakers ? { tiebreakers } : {}),
    pointsConfig: settings?.points ? { ...EMPTY_POINTS, ...settings.points } : null,
    tiebreakerReset: settings?.tiebreakerReset ?? true,
  };
  const config = swiss
    ? {
        ...current,
        ...shared,
        type: "swiss" as const,
        qualifyAtWins: settings?.winsToQualify ?? null,
        eliminateAtLosses: settings?.lossesToEliminate ?? null,
        ...(settings?.rounds ? { maxRounds: settings.rounds } : {}),
      }
    : { ...current, ...shared, type: "round_robin" as const };
  return config as GroupContainerConfig;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}/;

/** Calendar day of an instant in the timezone of the tournament. */
export function tournamentDay(instant: string | null, timezone: string): string | null {
  if (!instant) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));
  } catch {
    return DAY_RE.exec(instant)?.[0] ?? null;
  }
}

export function tournamentDates(tournament: Tournament): { startDate: string | null; endDate: string | null } {
  const startDate = tournamentDay(tournament.startsAt, tournament.timezone);
  const endDate = tournamentDay(tournament.endsAt, tournament.timezone);
  // An end date alone is not allowed, nor one before the start
  return { startDate, endDate: startDate && endDate && endDate >= startDate ? endDate : null };
}

export function prizePoolText({ prizePool, prizeCurrency }: Tournament): string | null {
  if (prizePool === null) return null;
  return [prizePool.toLocaleString("en-US"), prizeCurrency].filter(Boolean).join(" ");
}

type TeamRoster = Snapshot["teams"][number];
export type Participant = { playerId: string; teamId: string; handle: string };

/** Teams of the site, completed with those its matches name but its team list lacks (no registration there). */
export function snapshotTeams(snapshot: Snapshot): TeamRoster[] {
  const teams = new Map(snapshot.teams.map((t) => [t.team.id, t]));
  for (const side of snapshot.bracket.matches.flatMap((m) => [m.teamA, m.teamB])) {
    if (!side?.teamId || teams.has(side.teamId)) continue;
    teams.set(side.teamId, {
      team: { id: side.teamId, name: side.name, shortName: null, game: snapshot.tournament.game, logoUrl: null, countries: [], socials: {} },
      roster: [],
    });
  }
  return [...teams.values()];
}

/** Who may have played a match, by lowercased Riot ID (`name#tag`): both rosters, then who the result lists. */
export function participantsByRiotId(snapshot: Snapshot, externalMatchId: string): Map<string, Participant> {
  const match = snapshot.bracket.matches.find((m) => m.id === externalMatchId);
  const result = snapshot.results.find((r) => r.match.id === externalMatchId);
  const sides = new Set([match?.teamA?.teamId, match?.teamB?.teamId]);
  const listed = [
    ...snapshot.teams
      .filter((t) => sides.has(t.team.id))
      .flatMap((t) => t.roster.map((m) => ({ playerId: m.playerId, teamId: t.team.id, handle: m.handle, inGameName: m.inGameName }))),
    ...(result?.players ?? []),
    ...(result?.games.flatMap((g) => g.players) ?? []),
  ];
  const found = new Map<string, Participant>();
  for (const { playerId, teamId, handle, inGameName } of listed) {
    if (inGameName) found.set(inGameName.trim().toLowerCase(), { playerId, teamId, handle });
  }
  return found;
}
