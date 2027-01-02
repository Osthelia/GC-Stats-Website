/**
 * GC-Stats - tournament-bracket-data
 *
 * Public tournament page data: header info, stage links, and the bracket
 * graph/standings/final placements per stage, built by reusing the admin
 * bracket editor's own data hydration rather than duplicating the query.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { cache } from "react";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@gc-stats/db/client";
import { organizations, gameTables } from "@gc-stats/db";
import { visibleTournament } from "@/lib/ghost-visibility";
import { listTournamentStages, type AdminContainerRow } from "@/lib/admin-tournament-detail";
import { getStageEditorData, type EditorMatch, type EditorEdge } from "@/lib/admin-bracket-editor-data";
import { computeContainerStandings, type GroupStandingsEntry } from "@/lib/bracket/standings";
import { getContainerAdvancementRules, getMatchAdvancementRules } from "@/lib/bracket/container-qualifications";
import type { QualificationColor } from "@/lib/qualification-color";
import { getStageFinalStandings } from "@/lib/bracket/final-standings";
import { parseGroupConfig } from "@/lib/bracket/config-types";
import { getCurrentLogoUrlsThemed } from "@/lib/admin-logos";
import { buildTeamDisplayResolver, entrantDisplayAt, tournamentDisplayDate } from "@/lib/historical-team-display";
import { slugify } from "@/lib/entity-id";
import type { GameSlug } from "@gc-stats/db/game";

export type TournamentHeaderInfo = {
  id: number;
  name: string;
  logoUrl: string | null;
  logoUrlLight: string | null;
  region: string | null;
  category: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  location: string | null;
  prizePool: string | null;
  description: string | null;
  liquipediaLink: string | null;
  socials: Record<string, string>;
  playerPovPhrase: string | null;
  organizer: { id: number; name: string; slug: string; logoUrl: string | null; logoUrlLight: string | null } | null;
  pointType: { id: number; name: string } | null;
};

/** Deduplicated per request (page, header and metadata can all ask for it). */
export const getPublicTournamentHeader = cache(async (game: GameSlug, id: number): Promise<TournamentHeaderInfo | null> => {
  const { tournaments, pointTypes } = gameTables(game);
  const [[row], logosByTournamentId] = await Promise.all([
    db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        region: tournaments.region,
        category: tournaments.category,
        startDate: tournaments.startDate,
        endDate: tournaments.endDate,
        status: tournaments.status,
        location: tournaments.location,
        prizePool: tournaments.prizePool,
        description: tournaments.description,
        liquipediaLink: tournaments.liquipediaLink,
        socials: tournaments.socials,
        playerPovPhrase: tournaments.playerPovPhrase,
        organizerOrganizationId: tournaments.organizerOrganizationId,
        pointTypeId: pointTypes.id,
        pointTypeName: pointTypes.name,
      })
      .from(tournaments)
      .leftJoin(pointTypes, eq(pointTypes.id, tournaments.pointTypeId))
      .where(and(eq(tournaments.id, id), visibleTournament(game))),
    getCurrentLogoUrlsThemed("tournament", [id], game),
  ]);
  if (!row) return null;
  const { organizerOrganizationId, pointTypeId, pointTypeName, ...tournamentRow } = row;
  let organizer: TournamentHeaderInfo["organizer"] = null;
  if (organizerOrganizationId != null) {
    const [[org], orgLogos] = await Promise.all([
      db
        .select({ id: organizations.id, name: organizations.name, slug: organizations.slug })
        .from(organizations)
        .where(eq(organizations.id, organizerOrganizationId)),
      getCurrentLogoUrlsThemed("organization", [organizerOrganizationId]),
    ]);
    if (org) organizer = { ...org, logoUrl: orgLogos.get(org.id)?.dark ?? null, logoUrlLight: orgLogos.get(org.id)?.light ?? null };
  }
  return {
    ...tournamentRow,
    organizer,
    pointType: pointTypeId !== null && pointTypeName !== null ? { id: pointTypeId, name: pointTypeName } : null,
    socials: (row.socials as Record<string, string>) ?? {},
    logoUrl: logosByTournamentId.get(id)?.dark ?? null,
    logoUrlLight: logosByTournamentId.get(id)?.light ?? null,
  };
});

export type PublicStageLink = { name: string; liquipediaLink: string };

/** Every active stage's Liquipedia link, for the header pills — shown on every tournament tab at all times, not just the currently viewed stage. */
export async function getPublicTournamentStageLinks(game: GameSlug, tournamentId: number): Promise<PublicStageLink[]> {
  const { stages } = gameTables(game);
  const rows = await db
    .select({ name: stages.name, liquipediaLink: stages.liquipediaLink })
    .from(stages)
    .where(and(eq(stages.tournamentId, tournamentId), eq(stages.active, true)))
    .orderBy(asc(stages.sequenceOrder), asc(stages.id));
  return rows.filter((r): r is { name: string; liquipediaLink: string } => Boolean(r.liquipediaLink));
}

export type PublicBracketMatch = EditorMatch & {
  entrantAName: string | null;
  entrantBName: string | null;
  entrantALogoUrl: string | null;
  entrantALogoUrlLight: string | null;
  entrantBLogoUrl: string | null;
  entrantBLogoUrlLight: string | null;
};

export type PublicStandingsRow = GroupStandingsEntry & {
  displayName: string;
  teamHref: string | null;
  logoUrl: string | null;
  logoUrlLight: string | null;
};

export type PublicQualificationRule = { rankFrom: number; rankTo: number; color: QualificationColor; label: string; url: string };

/** A bracket match's winner/loser advancing to another container — rendered as a V1-style "Qualified" slot after the match. `entrantName` is null until the match is decided. */
export type PublicMatchQualifier = {
  sourceMatchId: number;
  outcome: "winner" | "loser";
  entrantName: string | null;
  label: string;
  url: string;
};

export type PublicFinalStandingRow = {
  qualificationId: number;
  placement: number;
  placementTo: number;
  points: number | null;
  cashPrizeAmount: string | null;
  cashPrizeCurrency: string | null;
  /** Null while the placement has no resolved team (displayName is then null too). */
  entrantId: number | null;
  displayName: string | null;
  shortName: string | null;
  teamHref: string | null;
  logoUrl: string | null;
  logoUrlLight: string | null;
};

export type PublicStageContainer = AdminContainerRow & {
  /** Present for bracket-shaped containers (bracket, or a group in round-robin format — both render as a graph). */
  graph?: { matches: PublicBracketMatch[]; edges: EditorEdge[]; qualifiers: PublicMatchQualifier[] };
  /** Present for group containers — ranked standings regardless of shape. */
  standings?: PublicStandingsRow[];
  /** Present for group containers (Swiss and round-robin alike) — resolved matches for the admin bracket viewer's match-list-only display (never a graph, never standings, on that page specifically). */
  matches?: PublicBracketMatch[];
  /** Whether this container has an active points tiebreaker configured — the standings table only shows the Points column when true. */
  showPoints?: boolean;
  /** Rank-based advancement rules for this container (empty when none configured) — drives the standings table's qualification indicator + legend, mirrors V1. */
  qualificationRules?: PublicQualificationRule[];
};

export type PublicStage = {
  id: number;
  name: string;
  sequenceOrder: number;
  status: "pending" | "active" | "completed";
  /** Explicit admin-set scheduling window (mirrors V1's phase dates), not derived from matches — see AdminStageRow. */
  startDate: string | null;
  endDate: string | null;
  liquipediaLink: string | null;
  containers: PublicStageContainer[];
  /** Final placements this stage's qualification rules resolved to (empty until a match/group carrying a placement rule actually finishes) — see getStageFinalStandings. */
  finalStandings: PublicFinalStandingRow[];
};

/**
 * Reuses the admin bracket editor's own data hydration (`getStageEditorData`)
 * for the graph shape — the public page needs exactly the same
 * matches+edges, just enriched with entrant display names and (for group
 * containers) ranked standings, rather than duplicating the query.
 */
/** A stage as listed in the stage pills, without its bracket. */
export type PublicStageSummary = Omit<PublicStage, "containers" | "finalStandings">;

/** Stage to show when none is requested: the one whose dates contain today, else the one that ended last among those already started, else the first. */
export function pickDefaultStage<T extends { startDate: string | null; endDate: string | null }>(stages: T[]): T | undefined {
  const today = new Date().toISOString().slice(0, 10);
  const day = (iso: string | null) => iso?.slice(0, 10) ?? null;
  const current = stages.find((s) => {
    const start = day(s.startDate);
    const end = day(s.endDate);
    return (start || end) && (!start || start <= today) && (!end || end >= today);
  });
  if (current) return current;
  const started = stages.filter((s) => {
    const start = day(s.startDate) ?? day(s.endDate);
    return start != null && start <= today;
  });
  // Stage order is not always chronological. On a tie the later stage in the order wins.
  const lastDay = (s: T) => day(s.endDate) ?? day(s.startDate) ?? "";
  return started.reduce<T | undefined>((latest, s) => (!latest || lastDay(s) >= lastDay(latest) ? s : latest), undefined) ?? stages[0];
}

/** Every public stage for the pills, but only the displayed one (`activeStageId`, else the one running today) gets its bracket built. */
export async function getPublicTournamentStages(
  game: GameSlug,
  tournamentId: number,
  activeStageId: number | null,
): Promise<{ stages: PublicStageSummary[]; activeStage: PublicStage | null }> {
  // The active toggle is a public-visibility switch only — the admin
  // bracket viewer (getAdminTournamentStages) shows every stage regardless.
  const stages = (await listTournamentStages(game, tournamentId)).filter((s) => s.active);
  const active = stages.find((s) => s.id === activeStageId) ?? pickDefaultStage(stages);
  return {
    stages: stages.map((s) => ({
      id: s.id,
      name: s.name,
      sequenceOrder: s.sequenceOrder,
      status: s.status,
      startDate: s.startDate,
      endDate: s.endDate,
      liquipediaLink: s.liquipediaLink,
    })),
    activeStage: active ? await buildStageView(game, active) : null,
  };
}

/**
 * Same shape as `getPublicTournamentStages`, but for the admin bracket
 * viewer (`/admin/tournaments/{id}/bracket`) — every stage regardless of its
 * public "active" toggle, mirroring how the rest of admin (stage list,
 * editor) never hides inactive stages (SUIVI.md: "ne bloque jamais l'admin").
 */
export async function getAdminTournamentStages(game: GameSlug, tournamentId: number): Promise<PublicStage[]> {
  const stages = await listTournamentStages(game, tournamentId);
  return buildStagesView(game, stages);
}

async function buildStageView(game: GameSlug, stage: Awaited<ReturnType<typeof listTournamentStages>>[number]): Promise<PublicStage> {
  const { stages, teams, tournaments } = gameTables(game);
  const editorData = await getStageEditorData(game, stage.id);
  const registeredNameById = new Map(editorData?.entrants.map((e) => [e.id, e.displayName]) ?? []);
  const entrantTeamIdById = new Map(editorData?.entrants.map((e) => [e.id, e.teamId]) ?? []);
  const stageTeamIds = [...new Set([...entrantTeamIdById.values()].filter((id): id is number => id !== null))];

  const teamRows = stageTeamIds.length
    ? await db.select({ id: teams.id, shortName: teams.shortName, isGhost: teams.isGhost }).from(teams).where(inArray(teams.id, stageTeamIds))
    : [];
  const teamById = new Map(teamRows.map((t) => [t.id, t]));
  // A ghost team has no public page.
  const teamHref = (teamId: number | null, displayName: string | null) =>
    teamId !== null && displayName !== null && !teamById.get(teamId)?.isGhost ? `/team/${teamId}/${slugify(displayName)}` : null;

  const finalStandingsPromise = getStageFinalStandings(game, db, stage.id);
  const [resolver, [tournament]] = await Promise.all([
    buildTeamDisplayResolver(game, stageTeamIds),
    db
      .select({ startDate: tournaments.startDate, endDate: tournaments.endDate })
      .from(stages)
      .innerJoin(tournaments, eq(tournaments.id, stages.tournamentId))
      .where(eq(stages.id, stage.id)),
  ]);
  // Standings cover the whole tournament, a bracket match has its own date.
  const tournamentDate = tournament ? tournamentDisplayDate(tournament.startDate, tournament.endDate) : null;
  const entrantDisplay = (entrantId: number | null, at: Date | null) => {
    const registeredName = entrantId !== null ? registeredNameById.get(entrantId) : undefined;
    if (entrantId === null || registeredName === undefined) return null;
    return entrantDisplayAt(resolver, entrantTeamIdById.get(entrantId) ?? null, registeredName, at);
  };
  const containers: PublicStageContainer[] = await Promise.all(
    // A set only groups containers, it has nothing to show by itself
    stage.containers
      .filter((c) => c.containerType !== "set")
      .map(async (container) => {
        const isGroup = container.containerType === "group";

        const containerMatches = (editorData?.matches ?? []).filter((m) => m.containerId === container.id);
        const resolvedMatches: PublicBracketMatch[] = containerMatches.map((m) => {
          const at = m.scheduledAt ? new Date(m.scheduledAt) : tournamentDate;
          const a = entrantDisplay(m.entrantAId, at);
          const b = entrantDisplay(m.entrantBId, at);
          return {
            ...m,
            entrantAName: a?.name ?? null,
            entrantBName: b?.name ?? null,
            entrantALogoUrl: a?.logoUrl ?? null,
            entrantALogoUrlLight: a?.logoUrlLight ?? null,
            entrantBLogoUrl: b?.logoUrl ?? null,
            entrantBLogoUrlLight: b?.logoUrlLight ?? null,
          };
        });

        // Group containers (Swiss and round-robin alike) never render in the
        // bracket-canvas graph — round-robin used to (as a grid of match
        // nodes), but that read poorly as a "bracket". They only ever show
        // via `matches` (admin bracket viewer's match-list-only display) and
        // `standings` (public tournament page) below.
        let graph: PublicStageContainer["graph"];
        if (!isGroup) {
          const containerEdges = (editorData?.edges ?? []).filter((e) => containerMatches.some((m) => m.id === e.fromMatchId));
          const matchRules = await getMatchAdvancementRules(
            game,
            db,
            containerMatches.map((m) => m.id),
          );
          const matchById = new Map(resolvedMatches.map((m) => [m.id, m]));
          const qualifiers = matchRules.map((r): PublicMatchQualifier => {
            const m = matchById.get(r.sourceMatchId)!;
            const winnerIsA = m.winnerId !== null && m.winnerId === m.entrantAId;
            const winnerIsB = m.winnerId !== null && m.winnerId === m.entrantBId;
            const qualifiedIsA = r.outcome === "winner" ? winnerIsA : winnerIsB;
            const qualifiedIsB = r.outcome === "winner" ? winnerIsB : winnerIsA;
            return {
              sourceMatchId: r.sourceMatchId,
              outcome: r.outcome,
              entrantName: qualifiedIsA ? m.entrantAName : qualifiedIsB ? m.entrantBName : null,
              label: r.destinationContainerName ? `${r.destinationTournamentName} · ${r.destinationContainerName}` : r.destinationTournamentName,
              url: `/tournaments/${r.destinationTournamentId}/${slugify(r.destinationTournamentName)}${r.destinationStageId !== null ? `?stage=${r.destinationStageId}` : ""}`,
            };
          });
          graph = { matches: resolvedMatches, edges: containerEdges, qualifiers };
        }
        const matches: PublicStageContainer["matches"] = isGroup ? resolvedMatches : undefined;

        let standings: PublicStageContainer["standings"];
        let showPoints = false;
        let qualificationRules: PublicStageContainer["qualificationRules"];
        if (isGroup) {
          const [ranked, advancementRules] = await Promise.all([
            computeContainerStandings(game, db, container.id, container.config, stage.containers),
            getContainerAdvancementRules(game, db, container.id),
          ]);
          standings = ranked.map((r) => {
            const display = entrantDisplay(Number(r.id), tournamentDate);
            const displayName = display?.name ?? `#${r.id}`;
            const teamId = entrantTeamIdById.get(Number(r.id)) ?? null;
            return {
              ...r,
              displayName,
              teamHref: teamHref(teamId, displayName),
              logoUrl: display?.logoUrl ?? null,
              logoUrlLight: display?.logoUrlLight ?? null,
            };
          });
          const groupConfig = parseGroupConfig(container.config);
          showPoints = groupConfig.type === "swiss" && groupConfig.pointsConfig !== null;
          qualificationRules = advancementRules.map((r) => ({
            rankFrom: r.rankFrom,
            rankTo: r.rankTo,
            color: r.color,
            label: r.destinationContainerName ? `${r.destinationTournamentName} · ${r.destinationContainerName}` : r.destinationTournamentName,
            url: `/tournaments/${r.destinationTournamentId}/${slugify(r.destinationTournamentName)}${r.destinationStageId !== null ? `?stage=${r.destinationStageId}` : ""}`,
          }));
        }

        return { ...container, graph, matches, standings, showPoints, qualificationRules };
      }),
  );

  const finalStandingsRaw = await finalStandingsPromise;
  const finalStandings: PublicFinalStandingRow[] = finalStandingsRaw.map((r) => {
    const display = entrantDisplay(r.entrantId, tournamentDate);
    const displayName = r.entrantId !== null ? (display?.name ?? `#${r.entrantId}`) : null;
    const teamId = r.entrantId !== null ? (entrantTeamIdById.get(r.entrantId) ?? null) : null;
    return {
      qualificationId: r.qualificationId,
      placement: r.placement!,
      placementTo: r.placementTo ?? r.placement!,
      points: r.points,
      cashPrizeAmount: r.cashPrizeAmount,
      cashPrizeCurrency: r.cashPrizeCurrency,
      entrantId: r.entrantId,
      displayName,
      shortName: teamId !== null ? (teamById.get(teamId)?.shortName ?? null) : null,
      teamHref: teamHref(teamId, displayName),
      logoUrl: display?.logoUrl ?? null,
      logoUrlLight: display?.logoUrlLight ?? null,
    };
  });

  return {
    id: stage.id,
    name: stage.name,
    sequenceOrder: stage.sequenceOrder,
    status: stage.status,
    startDate: stage.startDate,
    endDate: stage.endDate,
    liquipediaLink: stage.liquipediaLink,
    containers,
    finalStandings,
  };
}

async function buildStagesView(game: GameSlug, stages: Awaited<ReturnType<typeof listTournamentStages>>): Promise<PublicStage[]> {
  if (stages.length === 0) return [];
  return Promise.all(stages.map((s) => buildStageView(game, s)));
}
