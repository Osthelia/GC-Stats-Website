/**
 * GC-Stats - admin-open-coverage
 *
 * Admin server actions of the Open Coverage platform: tournament sites, followed
 * tournaments and applying their data. Every value is validated here.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use server";

import { eq } from "drizzle-orm";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { adminDb as db } from "@gc-stats/db/client";
import { openCoverageLinks as links, openCoverageSites as sites, PERMISSIONS } from "@gc-stats/db";
import { logActivity } from "@/lib/activity-log";
import { HOME_TOURNAMENTS_TAG, matchTag, TOURNAMENT_FACETS_TAG } from "@/lib/cache-tags";
import { fetchMapData } from "@/lib/map-fetch/fetch-map-data";
import { applyLink, type ApplyInput, type ApplyResult } from "@/lib/open-coverage/apply";
import { isOrigin } from "@osthelia/open-coverage";
import { ALLOW_LOCALHOST } from "@/lib/open-coverage/config";
import { addSite, followTournament, markSiteStale, refreshLink, type SyncError } from "@/lib/open-coverage/sync";
import { hasAccess, requireActorPermission } from "@/lib/rbac";

const GAME = "valorant" as const;

type Failure = { ok: false; error: SyncError };
type FieldFailure<F extends string> = { ok: false; fieldErrors: Partial<Record<F, SyncError | "required" | "invalid" | "tooLong">> };

const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

async function requireManager() {
  return requireActorPermission(PERMISSIONS.coverageManage, GAME);
}

function logSite(actorUserId: string, event: "created" | "updated" | "deleted", description: string, siteId: number) {
  return logActivity({ game: GAME, subject: "siteConfig", subjectId: siteId, event, description, actorUserId, properties: { section: "coverage" } });
}

export async function addCoverageSite(input: { origin: string }): Promise<{ ok: true } | FieldFailure<"origin">> {
  const access = await requireManager();
  const origin = typeof input?.origin === "string" ? input.origin.trim() : "";
  if (!origin) return { ok: false, fieldErrors: { origin: "required" } };
  const result = await addSite(origin);
  if (!result.ok) return { ok: false, fieldErrors: { origin: result.error } };
  await logSite(access.userId, "created", `Added tournament site ${result.name}`, result.id);
  return { ok: true };
}

export async function setCoverageSiteEnabled(siteId: number, enabled: boolean): Promise<{ ok: true } | Failure> {
  const access = await requireManager();
  if (!isId(siteId)) return { ok: false, error: "notFound" };
  const [row] = await db
    .update(sites)
    .set({ enabled: enabled === true })
    .where(eq(sites.id, siteId))
    .returning({ name: sites.name });
  if (!row) return { ok: false, error: "notFound" };
  if (enabled === true) await markSiteStale(siteId);
  await logSite(access.userId, "updated", `${enabled ? "Enabled" : "Disabled"} tournament site ${row.name}`, siteId);
  return { ok: true };
}

/** Removes the site with its links and matchings, the imported data stays. */
export async function deleteCoverageSite(siteId: number): Promise<{ ok: true } | Failure> {
  const access = await requireManager();
  if (!isId(siteId)) return { ok: false, error: "notFound" };
  const [row] = await db.delete(sites).where(eq(sites.id, siteId)).returning({ name: sites.name });
  if (!row) return { ok: false, error: "notFound" };
  await logSite(access.userId, "deleted", `Removed tournament site ${row.name}`, siteId);
  return { ok: true };
}

export async function followCoverageTournament(input: {
  siteId: number;
  tournamentUrl: string;
}): Promise<{ ok: true; linkId: number } | FieldFailure<"siteId" | "tournamentUrl">> {
  const access = await requireManager();
  const fieldErrors: FieldFailure<"siteId" | "tournamentUrl">["fieldErrors"] = {};
  const url = typeof input?.tournamentUrl === "string" ? input.tournamentUrl.trim() : "";
  if (!isId(input?.siteId)) fieldErrors.siteId = "required";
  if (!url) fieldErrors.tournamentUrl = "required";
  else if (url.length > 500) fieldErrors.tournamentUrl = "tooLong";
  else if (!URL.canParse(url) || !isOrigin(new URL(url).origin, ALLOW_LOCALHOST)) fieldErrors.tournamentUrl = "invalid";
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const result = await followTournament(input.siteId, url);
  if (!result.ok) return { ok: false, fieldErrors: { tournamentUrl: result.error } };
  await logSite(access.userId, "updated", `Followed tournament ${url}`, input.siteId);
  return { ok: true, linkId: result.linkId };
}

export async function refreshCoverageLink(linkId: number): Promise<{ ok: true } | Failure> {
  await requireManager();
  if (!isId(linkId)) return { ok: false, error: "notFound" };
  return refreshLink(linkId);
}

/** Forgets the link here, the imported data stays. */
export async function deleteCoverageLink(linkId: number): Promise<{ ok: true } | Failure> {
  const access = await requireManager();
  if (!isId(linkId)) return { ok: false, error: "notFound" };
  const [row] = await db.delete(links).where(eq(links.id, linkId)).returning({ name: links.name, siteId: links.siteId });
  if (!row) return { ok: false, error: "notFound" };
  await logSite(access.userId, "updated", `Stopped following tournament ${row.name}`, row.siteId);
  return { ok: true };
}

export async function applyCoverageLink(linkId: number, input: ApplyInput): Promise<ApplyResult> {
  const access = await requireManager();
  await requireActorPermission(PERMISSIONS.tournamentsManage, GAME);
  if (!isId(linkId) || typeof input?.hash !== "string" || typeof input.teams !== "object" || !input.teams)
    return { ok: false, errors: { form: "notFound", teams: {} } };

  const result = await applyLink(
    linkId,
    { ...input, importBracket: input.importBracket === true, removeMissingPlayers: input.removeMissingPlayers === true },
    { createTeams: hasAccess(access, PERMISSIONS.teamsCreate) },
    access.userId,
  );
  if (!result.ok) return result;

  for (const matchId of result.matchIds) updateTag(matchTag(GAME, matchId));
  updateTag(HOME_TOURNAMENTS_TAG);
  updateTag(TOURNAMENT_FACETS_TAG);
  if (result.newMapIds.length > 0) after(() => fetchStatistics(result.newMapIds));
  return result;
}

/** One map at a time, the Riot quota is shared. A map needing an admin choice stays for its match page. */
async function fetchStatistics(mapIds: number[]): Promise<void> {
  for (const mapId of mapIds) {
    try {
      const result = await fetchMapData(GAME, mapId);
      if (!result.ok) console.warn("[open-coverage] statistics of map #%s need a step: %s", mapId, result.error.kind);
    } catch (error) {
      console.warn("[open-coverage] statistics of map #%s failed: %s", mapId, error instanceof Error ? error.message : String(error));
    }
  }
}
