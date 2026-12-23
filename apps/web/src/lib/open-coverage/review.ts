/**
 * GC-Stats - open-coverage review
 *
 * What the admin reviews before applying a link: who each team of the site is
 * here (saved mapping or suggestion) and what would change.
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
import { snapshotTeams } from "./convert";
import { loadMappings } from "./mappings";
import { goneMembers } from "./removals";

const { teams, people, tournaments, entrants, entrantMembers } = valorantTables;

export interface ReviewTeam {
  externalId: string;
  name: string;
  shortName: string | null;
  match: { id: number; name: string } | null;
  source: "mapped" | "suggested" | null;
}

export interface LinkReview {
  id: number;
  name: string;
  tournamentUrl: string;
  status: "active" | "revoked";
  siteName: string;
  siteOrigin: string;
  dataLicense: { name: string; url: string };
  syncedAt: string | null;
  appliedAt: string | null;
  lastError: string | null;
  /** Hash of the reviewed snapshot, null before the first read. */
  hash: string | null;
  hasChanges: boolean;
  tournament: { id: number; name: string } | null;
  source: { startsAt: string | null; endsAt: string | null; region: string | null } | null;
  teams: ReviewTeam[];
  counts: { stages: number; matches: number; completed: number; games: number };
  /** People of a tournament roster here that the site no longer lists. */
  removals: { team: string; handle: string }[];
  corrections: { match: string; code: string; message: string; at: string }[];
}

const unique = <T>(rows: T[]) => (rows.length === 1 ? rows[0]! : null);

export async function loadReview(linkId: number): Promise<LinkReview | null> {
  const [row] = await db.select({ link: links, site: sites }).from(links).innerJoin(sites, eq(sites.id, links.siteId)).where(eq(links.id, linkId)).limit(1);
  if (!row) return null;
  const { link, site } = row;
  const snapshot = link.snapshot as Snapshot | null;
  const mappings = await loadMappings(site.id);

  const [tournament] = link.tournamentId
    ? await db.select({ id: tournaments.id, name: tournaments.name }).from(tournaments).where(eq(tournaments.id, link.tournamentId)).limit(1)
    : [];

  const review: LinkReview = {
    id: link.id,
    name: link.name,
    tournamentUrl: link.tournamentUrl,
    status: link.status,
    siteName: site.name,
    siteOrigin: site.origin,
    dataLicense: { name: site.dataLicenseName, url: site.dataLicenseUrl },
    syncedAt: link.syncedAt?.toISOString() ?? null,
    appliedAt: link.appliedAt?.toISOString() ?? null,
    lastError: link.lastError,
    hash: link.snapshotHash,
    hasChanges: link.snapshotHash !== null && link.snapshotHash !== link.appliedHash,
    tournament: tournament ?? null,
    source: null,
    teams: [],
    counts: { stages: 0, matches: 0, completed: 0, games: 0 },
    removals: [],
    corrections: [],
  };
  if (!snapshot) return review;

  review.source = { startsAt: snapshot.tournament.startsAt, endsAt: snapshot.tournament.endsAt, region: snapshot.tournament.region };
  review.counts = {
    stages: snapshot.bracket.stages.length,
    matches: snapshot.bracket.matches.length,
    completed: snapshot.bracket.matches.filter((m) => m.status === "completed").length,
    games: snapshot.results.reduce((sum, r) => sum + r.games.length, 0),
  };
  const labels = new Map(snapshot.bracket.matches.map((m) => [m.id, m.label]));
  review.corrections = snapshot.results.flatMap((r) => r.corrections.map((c) => ({ match: labels.get(r.match.id) ?? r.match.label, ...c })));

  // Teams: the saved mapping, else the only team with the same name
  for (const { team } of snapshotTeams(snapshot)) {
    const mapped = mappings.team.get(team.id);
    const found = unique(
      await db
        .select({ id: teams.id, name: teams.name })
        .from(teams)
        .where(mapped ? eq(teams.id, mapped) : and(eq(sql`lower(${teams.name})`, team.name.trim().toLowerCase()), eq(teams.isGhost, false)))
        .limit(2),
    );
    review.teams.push({
      externalId: team.id,
      name: team.name,
      shortName: team.shortName,
      match: found,
      source: found ? (mapped ? "mapped" : "suggested") : null,
    });
  }

  if (tournament) {
    for (const { team } of snapshot.teams) {
      const teamId = mappings.team.get(team.id);
      if (!teamId) continue;
      const members = await db
        .select({ personId: entrantMembers.personId, entrant: entrants.displayName })
        .from(entrantMembers)
        .innerJoin(entrants, eq(entrants.id, entrantMembers.entrantId))
        .where(and(eq(entrants.tournamentId, tournament.id), eq(entrants.teamId, teamId)));
      const gone = goneMembers(snapshot, team.id, mappings, members);
      if (gone.length === 0) continue;
      const handles = await db
        .select({ handle: people.handle })
        .from(people)
        .where(
          inArray(
            people.id,
            gone.map((m) => m.personId),
          ),
        );
      review.removals.push(...handles.map(({ handle }) => ({ team: gone[0]!.entrant, handle })));
    }
  }
  return review;
}

export interface LinkRowView {
  id: number;
  name: string;
  siteName: string;
  status: "active" | "revoked";
  hasChanges: boolean;
  syncedAt: string | null;
  lastError: string | null;
  tournamentName: string | null;
}

export async function listSitesAndLinks() {
  const [siteRows, linkRows] = await Promise.all([
    db.select().from(sites).orderBy(sites.name),
    db
      .select({
        id: links.id,
        name: links.name,
        siteName: sites.name,
        status: links.status,
        snapshotHash: links.snapshotHash,
        appliedHash: links.appliedHash,
        syncedAt: links.syncedAt,
        lastError: links.lastError,
        tournamentName: tournaments.name,
      })
      .from(links)
      .innerJoin(sites, eq(sites.id, links.siteId))
      .leftJoin(tournaments, eq(tournaments.id, links.tournamentId))
      .orderBy(sql`${links.createdAt} desc`),
  ]);
  return {
    sites: siteRows.map((s) => ({
      id: s.id,
      origin: s.origin,
      name: s.name,
      dataLicenseName: s.dataLicenseName,
      dataLicenseUrl: s.dataLicenseUrl,
      enabled: s.enabled,
    })),
    links: linkRows.map(({ snapshotHash, appliedHash, syncedAt, ...rest }): LinkRowView => ({
      ...rest,
      hasChanges: snapshotHash !== null && snapshotHash !== appliedHash,
      syncedAt: syncedAt?.toISOString() ?? null,
    })),
  };
}
