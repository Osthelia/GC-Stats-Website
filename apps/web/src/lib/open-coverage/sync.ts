/**
 * GC-Stats - open-coverage sync
 *
 * Calls to the tournament sites: connect one, follow a tournament and read its
 * snapshot. An event of a site only marks the link as stale, the whole state is
 * then read again, so the order and the duplicates of events do not matter.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, asc, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { Documents, isOrigin, OpenCoverageError, PlatformClient } from "@osthelia/open-coverage";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { openCoverageLinks as links, openCoverageSites as sites } from "@gc-stats/db";
import { ALLOW_LOCALHOST, openCoverageConfig, siteDocuments } from "./config";
import { snapshotHash } from "./convert";

export type SyncError =
  | "notConfigured"
  | "invalidOrigin"
  | "duplicate"
  | "unreachable"
  | "notASite"
  | "notFound"
  | "siteDisabled"
  | "platform_not_approved"
  | "link_revoked"
  | "tournament_not_found"
  | "link_not_found"
  | "invalid_signature"
  | "rate_limited"
  | "maintenance"
  | "wrongGame"
  | "failed";

const REMOTE_ERRORS: SyncError[] = [
  "platform_not_approved",
  "link_revoked",
  "tournament_not_found",
  "link_not_found",
  "invalid_signature",
  "rate_limited",
  "maintenance",
];
const RETRY_DELAY_MS = 5 * 60 * 1000;
const STALE_BATCH = 10;
// An event can be lost for good (long outage, refused call): every link is read again from time to time
const REREAD_MS = 60 * 60 * 1000;

function syncError(error: unknown): SyncError {
  if (error instanceof OpenCoverageError) return REMOTE_ERRORS.includes(error.code as SyncError) ? (error.code as SyncError) : "failed";
  console.warn("[open-coverage] call to a site failed: %s", error instanceof Error ? error.message : String(error));
  return "unreachable";
}

function client(): PlatformClient | null {
  const config = openCoverageConfig();
  return config && new PlatformClient({ origin: config.origin, key: config.key, documents: siteDocuments, allowLocalhost: ALLOW_LOCALHOST });
}

export type AddSiteResult = { ok: true; id: number; name: string } | { ok: false; error: SyncError };

/** Reads the discovery document of an origin entered by an admin and saves the site. */
export async function addSite(rawOrigin: string): Promise<AddSiteResult> {
  const origin = rawOrigin.trim().replace(/\/+$/, "").toLowerCase();
  if (origin.length > 200 || !isOrigin(origin, ALLOW_LOCALHOST)) return { ok: false, error: "invalidOrigin" };
  const [existing] = await db.select({ id: sites.id }).from(sites).where(eq(sites.origin, origin)).limit(1);
  if (existing) return { ok: false, error: "duplicate" };

  let document;
  try {
    // Not the shared cache: a failed read is kept there for a few minutes
    document = await new Documents(undefined, { allowLocalhost: ALLOW_LOCALHOST }).get(origin);
  } catch (error) {
    return { ok: false, error: syncError(error) };
  }
  if (!document.site) return { ok: false, error: "notASite" };

  const [row] = await db
    .insert(sites)
    .values({
      origin,
      name: document.site.name.slice(0, 200),
      dataLicenseName: document.site.dataLicense.name.slice(0, 200),
      dataLicenseUrl: document.site.dataLicense.url.slice(0, 500),
    })
    .onConflictDoNothing()
    .returning({ id: sites.id });
  return row ? { ok: true, id: row.id, name: document.site.name } : { ok: false, error: "duplicate" };
}

export type FollowResult = { ok: true; linkId: number } | { ok: false; error: SyncError };

export async function followTournament(siteId: number, tournamentUrl: string): Promise<FollowResult> {
  const platform = client();
  if (!platform) return { ok: false, error: "notConfigured" };
  const [site] = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
  if (!site) return { ok: false, error: "notFound" };
  if (!site.enabled) return { ok: false, error: "siteDisabled" };

  let link;
  try {
    link = await platform.follow(site.origin, tournamentUrl);
  } catch (error) {
    return { ok: false, error: syncError(error) };
  }
  if (link.tournament.game !== "valorant") return { ok: false, error: "wrongGame" };

  const values = { externalLinkId: link.linkId, tournamentUrl, name: link.tournament.name, status: "active" as const, staleAt: new Date() };
  const [row] = await db
    .insert(links)
    .values({ siteId, externalTournamentId: link.tournament.id, ...values })
    .onConflictDoUpdate({ target: [links.siteId, links.externalTournamentId], set: values })
    .returning({ id: links.id });
  // The link exists on the site, a failed first read is retried by the job
  await refreshLink(row!.id);
  return { ok: true, linkId: row!.id };
}

/** Reads the snapshot of a link again. A failure is kept on the link and retried later. */
export async function refreshLink(linkId: number): Promise<{ ok: true } | { ok: false; error: SyncError }> {
  const platform = client();
  if (!platform) return { ok: false, error: "notConfigured" };
  const [row] = await db
    .select({ link: links, origin: sites.origin, enabled: sites.enabled })
    .from(links)
    .innerJoin(sites, eq(sites.id, links.siteId))
    .where(eq(links.id, linkId))
    .limit(1);
  if (!row) return { ok: false, error: "notFound" };
  if (!row.enabled) return { ok: false, error: "siteDisabled" };

  // An event received during the read marks the link again and must not be cleared
  const readFrom = new Date();
  try {
    const snapshot = await platform.snapshot(row.origin, row.link.externalLinkId);
    // An event received during the read keeps the link to be read again
    const nextStaleAt = sql`case when ${links.staleAt} > ${readFrom.toISOString()}::timestamptz then ${links.staleAt} else null end`;
    if (snapshot.tournament.game !== "valorant") {
      // Kept on the link and only read again on the next event, it must not hold back the other links
      await db.update(links).set({ lastError: "wrongGame", staleAt: nextStaleAt }).where(eq(links.id, linkId));
      return { ok: false, error: "wrongGame" };
    }
    await db
      .update(links)
      .set({
        snapshot,
        snapshotHash: snapshotHash(snapshot),
        name: snapshot.tournament.name,
        status: "active",
        syncedAt: new Date(),
        lastError: null,
        staleAt: nextStaleAt,
      })
      .where(eq(links.id, linkId));
    return { ok: true };
  } catch (error) {
    const code = syncError(error);
    const revoked = code === "link_revoked";
    await db
      .update(links)
      .set({ lastError: code, status: revoked ? "revoked" : row.link.status, staleAt: revoked ? null : new Date(Date.now() + RETRY_DELAY_MS) })
      .where(eq(links.id, linkId));
    return { ok: false, error: code };
  }
}

/** Marks the links of a tournament as changed, called for every verified event. */
export async function markStale(siteOrigin: string, externalTournamentId: string): Promise<void> {
  const [site] = await db.select({ id: sites.id }).from(sites).where(eq(sites.origin, siteOrigin)).limit(1);
  if (!site) return;
  await db
    .update(links)
    .set({ staleAt: new Date() })
    .where(and(eq(links.siteId, site.id), eq(links.externalTournamentId, externalTournamentId), eq(links.status, "active")));
}

export async function isFollowedSite(origin: string): Promise<boolean> {
  const [site] = await db.select({ enabled: sites.enabled }).from(sites).where(eq(sites.origin, origin)).limit(1);
  return site?.enabled === true;
}

/** Marks the links of a site to be read again, after it was off: its events were refused meanwhile. */
export async function markSiteStale(siteId: number): Promise<void> {
  await db
    .update(links)
    .set({ staleAt: new Date() })
    .where(and(eq(links.siteId, siteId), eq(links.status, "active")));
}

/** Scheduled: reads the snapshots the events asked for, then the ones not read for a while. */
export async function refreshStaleLinks(): Promise<string> {
  if (!openCoverageConfig()) return "0 link(s) refreshed";
  const due = await db
    .select({ id: links.id })
    .from(links)
    .innerJoin(sites, eq(sites.id, links.siteId))
    .where(
      and(
        or(and(isNotNull(links.staleAt), lte(links.staleAt, new Date())), and(isNull(links.staleAt), lte(links.syncedAt, new Date(Date.now() - REREAD_MS)))),
        eq(links.status, "active"),
        eq(sites.enabled, true),
      ),
    )
    .orderBy(asc(links.staleAt))
    .limit(STALE_BATCH);
  let failed = 0;
  for (const { id } of due) {
    if (!(await refreshLink(id)).ok) failed++;
  }
  return `${due.length - failed} link(s) refreshed${failed > 0 ? `, ${failed} failed` : ""}`;
}
