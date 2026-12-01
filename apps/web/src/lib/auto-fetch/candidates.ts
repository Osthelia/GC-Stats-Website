/**
 * GC-Stats - candidates
 *
 * The games of a map waiting for an admin to validate them.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import { and, desc, eq } from "drizzle-orm";
// adminDb: these reads must see writes made moments earlier.
import { adminDb as db } from "@gc-stats/db/client";
import { valMapFetchCandidates as candidates } from "@gc-stats/db";
import type { CheckResult } from "./checks";

export type FetchCandidate = { apiMatchId: string; checks: CheckResult[] };

/** Best first: the fewest failed checks, then the latest found. */
export async function listFetchCandidates(mapId: number): Promise<FetchCandidate[]> {
  const rows = await db
    .select({ apiMatchId: candidates.apiMatchId, checks: candidates.checks })
    .from(candidates)
    .where(and(eq(candidates.mapId, mapId), eq(candidates.status, "review")))
    .orderBy(desc(candidates.updatedAt));
  const failures = (candidate: FetchCandidate) => candidate.checks.filter((check) => !check.passed).length;
  return rows.map((row) => ({ apiMatchId: row.apiMatchId, checks: row.checks as CheckResult[] })).sort((a, b) => failures(a) - failures(b));
}

export async function dismissFetchCandidate(mapId: number, apiMatchId: string): Promise<boolean> {
  const rows = await db
    .update(candidates)
    .set({ status: "dismissed", updatedAt: new Date() })
    .where(and(eq(candidates.mapId, mapId), eq(candidates.apiMatchId, apiMatchId)))
    .returning({ mapId: candidates.mapId });
  return rows.length > 0;
}
